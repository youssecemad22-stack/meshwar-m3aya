-- Rider wallet: prepaid balance, top-up requests, ride payment and refunds.
-- Additive only: nothing here changes the captain balance or the booking functions.

alter table public.profiles add column if not exists wallet numeric not null default 0;

create table if not exists public.wallet_tx (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  amount numeric not null,
  kind text not null check (kind in ('topup','ride','refund','adjust')),
  label text,
  booking_id bigint,
  created_at timestamptz not null default now()
);
create index if not exists wallet_tx_user_idx on public.wallet_tx(user_id, created_at desc);
create unique index if not exists wallet_tx_one_ride on public.wallet_tx(booking_id) where (kind = 'ride' and booking_id is not null);
create unique index if not exists wallet_tx_one_refund on public.wallet_tx(booking_id) where (kind = 'refund' and booking_id is not null);

create table if not exists public.wallet_topups (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  amount numeric not null check (amount >= 20 and amount <= 5000),
  method text not null,
  ref text,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  note text,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid
);
create index if not exists wallet_topups_status_idx on public.wallet_topups(status, created_at desc);

alter table public.wallet_tx enable row level security;
alter table public.wallet_topups enable row level security;
drop policy if exists wallet_tx_read on public.wallet_tx;
create policy wallet_tx_read on public.wallet_tx for select using (auth.uid() = user_id);
drop policy if exists wallet_topups_read on public.wallet_topups;
create policy wallet_topups_read on public.wallet_topups for select using (auth.uid() = user_id);

-- everything the rider wallet screen needs in one call
create or replace function public.wallet_summary()
returns json language plpgsql security definer set search_path = public as $fn$
declare v_uid uuid := auth.uid(); v_wallet numeric; v_pending json; v_tx json;
begin
  if v_uid is null then raise exception 'auth required'; end if;
  select coalesce(wallet, 0) into v_wallet from public.profiles where id = v_uid;
  select coalesce(json_agg(row_to_json(t)), '[]'::json) into v_pending from (
    select id, amount, method, status, created_at from public.wallet_topups
    where user_id = v_uid and status = 'pending' order by created_at desc limit 5) t;
  select coalesce(json_agg(row_to_json(t)), '[]'::json) into v_tx from (
    select id, amount, kind, label, booking_id, created_at from public.wallet_tx
    where user_id = v_uid order by created_at desc limit 20) t;
  return json_build_object('wallet', coalesce(v_wallet, 0), 'pending', v_pending, 'tx', v_tx);
end $fn$;

create or replace function public.wallet_topup_request(p_amount numeric, p_method text, p_ref text default null)
returns json language plpgsql security definer set search_path = public as $fn$
declare v_uid uuid := auth.uid(); v_id bigint; v_name text; v_phone text;
begin
  if v_uid is null then raise exception 'auth required'; end if;
  if p_amount is null or p_amount < 20 or p_amount > 5000 then raise exception 'المبلغ لازم يكون من ٢٠ لـ ٥٠٠٠ جنيه'; end if;
  if coalesce(btrim(p_method), '') = '' then raise exception 'اختار طريقة الشحن'; end if;
  if (select count(*) from public.wallet_topups where user_id = v_uid and status = 'pending') >= 3 then
    raise exception 'عندك ٣ طلبات شحن مستنية التأكيد. استنى لحد ما تتأكد.';
  end if;
  insert into public.wallet_topups(user_id, amount, method, ref)
  values (v_uid, p_amount, btrim(p_method), nullif(btrim(coalesce(p_ref, '')), ''))
  returning id into v_id;
  select coalesce(nullif(em_name, ''), name, ''), coalesce(em_phone, '')
    into v_name, v_phone from public.profiles where id = v_uid;
  update public.wallet_topups set note = concat_ws(' · ', v_name, v_phone) where id = v_id;
  return json_build_object('ok', true, 'id', v_id);
end $fn$;

-- admin side
create or replace function public.admin_wallet_topups()
returns setof json language plpgsql security definer set search_path = public as $fn$
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  return query
    select json_build_object(
      'id', w.id, 'user_id', w.user_id, 'amount', w.amount, 'method', w.method, 'ref', w.ref,
      'status', w.status, 'note', w.note, 'created_at', w.created_at,
      'name', coalesce(nullif(p.em_name, ''), p.name, ''), 'phone', coalesce(p.em_phone, ''),
      'wallet', coalesce(p.wallet, 0))
    from public.wallet_topups w left join public.profiles p on p.id = w.user_id
    where w.status = 'pending' or w.decided_at > now() - interval '14 days'
    order by (w.status = 'pending') desc, w.created_at desc
    limit 60;
end $fn$;

create or replace function public.admin_wallet_topup_review(p_id bigint, p_action text, p_note text default null)
returns json language plpgsql security definer set search_path = public as $fn$
declare v_row public.wallet_topups; v_wallet numeric;
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  select * into v_row from public.wallet_topups where id = p_id for update;
  if not found then raise exception 'الطلب مش موجود'; end if;
  if v_row.status <> 'pending' then raise exception 'الطلب اتراجع قبل كده'; end if;
  if p_action = 'approve' then
    update public.profiles set wallet = coalesce(wallet, 0) + v_row.amount where id = v_row.user_id
      returning wallet into v_wallet;
    insert into public.wallet_tx(user_id, amount, kind, label) values (v_row.user_id, v_row.amount, 'topup', 'شحن رصيد · ' || v_row.method);
    update public.wallet_topups set status = 'approved', decided_at = now(), decided_by = auth.uid(),
      note = concat_ws(' · ', note, nullif(btrim(coalesce(p_note, '')), '')) where id = p_id;
    return json_build_object('ok', true, 'wallet', v_wallet);
  elsif p_action = 'reject' then
    update public.wallet_topups set status = 'rejected', decided_at = now(), decided_by = auth.uid(),
      note = concat_ws(' · ', note, nullif(btrim(coalesce(p_note, '')), '')) where id = p_id;
    return json_build_object('ok', true);
  end if;
  raise exception 'action غير معروف';
end $fn$;

-- rider pays a booking from the wallet (idempotent per booking)
create or replace function public.wallet_charge_booking(p_booking bigint)
returns json language plpgsql security definer set search_path = public as $fn$
declare v_uid uuid := auth.uid(); b public.bookings; v_wallet numeric;
begin
  if v_uid is null then raise exception 'auth required'; end if;
  select * into b from public.bookings where id = p_booking;
  if not found then raise exception 'الحجز مش موجود'; end if;
  if b.passenger_id <> v_uid then raise exception 'الحجز مش بتاعك'; end if;
  if exists (select 1 from public.wallet_tx where booking_id = p_booking and kind = 'ride') then
    return json_build_object('ok', true, 'already', true);
  end if;
  select coalesce(wallet, 0) into v_wallet from public.profiles where id = v_uid for update;
  if v_wallet < b.price then raise exception 'رصيد المحفظة مش كفاية'; end if;
  update public.profiles set wallet = wallet - b.price where id = v_uid returning wallet into v_wallet;
  insert into public.wallet_tx(user_id, amount, kind, label, booking_id)
  values (v_uid, -b.price, 'ride', 'دفع مشوار', p_booking);
  return json_build_object('ok', true, 'wallet', v_wallet);
end $fn$;

create or replace function public.wallet_refund_booking(p_booking bigint)
returns json language plpgsql security definer set search_path = public as $fn$
declare v_uid uuid := auth.uid(); v_amount numeric; v_wallet numeric;
begin
  if v_uid is null then raise exception 'auth required'; end if;
  if not exists (select 1 from public.bookings where id = p_booking and passenger_id = v_uid) then
    raise exception 'الحجز مش بتاعك';
  end if;
  if exists (select 1 from public.wallet_tx where booking_id = p_booking and kind = 'refund') then
    return json_build_object('ok', true, 'already', true);
  end if;
  select -amount into v_amount from public.wallet_tx where booking_id = p_booking and kind = 'ride';
  if v_amount is null then return json_build_object('ok', true, 'nothing', true); end if;
  update public.profiles set wallet = coalesce(wallet, 0) + v_amount where id = v_uid returning wallet into v_wallet;
  insert into public.wallet_tx(user_id, amount, kind, label, booking_id)
  values (v_uid, v_amount, 'refund', 'استرجاع مشوار', p_booking);
  return json_build_object('ok', true, 'wallet', v_wallet);
end $fn$;

grant execute on function public.wallet_summary() to authenticated;
grant execute on function public.wallet_topup_request(numeric, text, text) to authenticated;
grant execute on function public.admin_wallet_topups() to authenticated;
grant execute on function public.admin_wallet_topup_review(bigint, text, text) to authenticated;
grant execute on function public.wallet_charge_booking(bigint) to authenticated;
grant execute on function public.wallet_refund_booking(bigint) to authenticated;
notify pgrst, 'reload schema';
