-- Rider pays the captain directly by Vodafone Cash or InstaPay at the end of a ride.
-- The captain's receiving number is only ever returned for a booking the caller is part of.

alter table public.profiles add column if not exists payout_vodafone text;
alter table public.profiles add column if not exists payout_instapay text;

create table if not exists public.ride_payments (
  id bigserial primary key,
  booking_id bigint not null unique,
  rider_id uuid not null,
  driver_id uuid,
  amount numeric not null,
  method text not null check (method in ('vodafone','instapay')),
  status text not null default 'sent' check (status in ('sent','confirmed','disputed')),
  sent_at timestamptz default now(),
  confirmed_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.ride_payments enable row level security;

create or replace function public.set_payout(p_vodafone text, p_instapay text)
returns json language plpgsql security definer set search_path = public as $fn$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'auth required'; end if;
  update public.profiles set payout_vodafone = nullif(btrim(coalesce(p_vodafone,'')),''),
    payout_instapay = nullif(btrim(coalesce(p_instapay,'')),'') where id = v_uid;
  return json_build_object('ok', true);
end $fn$;

-- what the rider needs to pay one booking: fare, captain name and that captain's numbers
create or replace function public.pay_target(p_booking bigint)
returns json language plpgsql security definer set search_path = public as $fn$
declare v_uid uuid := auth.uid(); b public.bookings; r public.rides; p public.profiles; pay public.ride_payments;
begin
  if v_uid is null then raise exception 'auth required'; end if;
  select * into b from public.bookings where id = p_booking;
  if not found then raise exception 'الحجز مش موجود'; end if;
  if b.passenger_id <> v_uid then raise exception 'الحجز مش بتاعك'; end if;
  select * into r from public.rides where id = b.ride_id;
  select * into p from public.profiles where id = r.driver_id;
  select * into pay from public.ride_payments where booking_id = p_booking;
  return json_build_object(
    'booking_id', p_booking, 'amount', b.price, 'status', b.status,
    'captain', coalesce(nullif(p.em_name,''), p.name, 'الكابتن'),
    'vodafone', p.payout_vodafone, 'instapay', p.payout_instapay,
    'payment_status', pay.status, 'payment_method', pay.method, 'payment_amount', pay.amount);
end $fn$;

create or replace function public.pay_sent(p_booking bigint, p_method text)
returns json language plpgsql security definer set search_path = public as $fn$
declare v_uid uuid := auth.uid(); b public.bookings; r public.rides; pay public.ride_payments;
begin
  if v_uid is null then raise exception 'auth required'; end if;
  if p_method not in ('vodafone','instapay') then raise exception 'اختار طريقة التحويل'; end if;
  select * into b from public.bookings where id = p_booking;
  if not found then raise exception 'الحجز مش موجود'; end if;
  if b.passenger_id <> v_uid then raise exception 'الحجز مش بتاعك'; end if;
  select * into r from public.rides where id = b.ride_id;
  select * into pay from public.ride_payments where booking_id = p_booking;
  if found and pay.status = 'confirmed' then raise exception 'الكابتن أكد استلام المبلغ خلاص'; end if;
  insert into public.ride_payments(booking_id, rider_id, driver_id, amount, method, status, sent_at)
  values (p_booking, v_uid, r.driver_id, b.price, p_method, 'sent', now())
  on conflict (booking_id) do update set method = excluded.method, status = 'sent',
    amount = excluded.amount, sent_at = now();
  return json_build_object('ok', true);
end $fn$;

-- captain side: transfers waiting for him to confirm
create or replace function public.captain_transfers()
returns setof json language plpgsql security definer set search_path = public as $fn$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'auth required'; end if;
  return query
    select json_build_object('booking_id', x.booking_id, 'amount', x.amount, 'method', x.method,
      'status', x.status, 'sent_at', x.sent_at, 'rider', coalesce(nullif(p.em_name,''), p.name, 'راكب'),
      'rider_phone', coalesce(p.em_phone,''))
    from public.ride_payments x
    join public.bookings b on b.id = x.booking_id
    join public.rides r on r.id = b.ride_id
    left join public.profiles p on p.id = x.rider_id
    where r.driver_id = v_uid
    order by (x.status = 'sent') desc, x.sent_at desc
    limit 40;
end $fn$;

create or replace function public.captain_confirm_payment(p_booking bigint)
returns json language plpgsql security definer set search_path = public as $fn$
declare v_uid uuid := auth.uid(); b public.bookings; r public.rides;
begin
  if v_uid is null then raise exception 'auth required'; end if;
  select * into b from public.bookings where id = p_booking;
  if not found then raise exception 'الحجز مش موجود'; end if;
  select * into r from public.rides where id = b.ride_id;
  if r.driver_id <> v_uid then raise exception 'الحجز مش على مشوارك'; end if;
  update public.ride_payments set status = 'confirmed', confirmed_at = now() where booking_id = p_booking and status = 'sent';
  if not found then raise exception 'مفيش تحويل مستني تأكيد للحجز ده'; end if;
  return json_build_object('ok', true);
end $fn$;

-- admin: every transfer the captain has not confirmed yet
create or replace function public.admin_transfers()
returns setof json language plpgsql security definer set search_path = public as $fn$
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  return query
    select json_build_object('booking_id', x.booking_id, 'amount', x.amount, 'method', x.method,
      'status', x.status, 'sent_at', x.sent_at, 'confirmed_at', x.confirmed_at,
      'rider', coalesce(nullif(pr.em_name,''), pr.name, 'راكب'), 'rider_phone', coalesce(pr.em_phone,''),
      'captain', coalesce(nullif(pd.em_name,''), pd.name, 'كابتن'), 'captain_phone', coalesce(pd.em_phone,''))
    from public.ride_payments x
    left join public.profiles pr on pr.id = x.rider_id
    left join public.profiles pd on pd.id = x.driver_id
    where x.status = 'sent' or x.confirmed_at > now() - interval '7 days'
    order by (x.status = 'sent') desc, x.sent_at desc
    limit 60;
end $fn$;

grant execute on function public.set_payout(text, text) to authenticated;
grant execute on function public.pay_target(bigint) to authenticated;
grant execute on function public.pay_sent(bigint, text) to authenticated;
grant execute on function public.captain_transfers() to authenticated;
grant execute on function public.captain_confirm_payment(bigint) to authenticated;
grant execute on function public.admin_transfers() to authenticated;
notify pgrst, 'reload schema';
