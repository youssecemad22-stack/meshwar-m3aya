-- 2026-12-08: cancellation policy (rider side), approved by the owner on Dec 8.
-- Rules: free cancel until 2h before pickup; late cancel = no money penalty but a
-- warning, 3 warnings = 7 day suspension; captain cancel/no-show and rider no-show
-- are handled by their own functions in the next migration.
alter table public.profiles add column if not exists warnings int not null default 0;
alter table public.profiles add column if not exists suspended_until timestamptz;
alter table public.profiles add column if not exists priority_until timestamptz;

create table if not exists public.policy_events (
  id bigserial primary key,
  user_id uuid references public.profiles(id) on delete cascade,
  booking_id bigint,
  kind text not null,
  note text,
  created_at timestamptz not null default now()
);
alter table public.policy_events enable row level security;
drop policy if exists "policy events own read" on public.policy_events;
create policy "policy events own read" on public.policy_events for select using (user_id = auth.uid());

create or replace function public.ride_next_at(p_ride bigint) returns timestamptz
language plpgsql stable security definer set search_path = public as $fn$
declare r public.rides; d date; i int; v_local timestamp;
begin
  select * into r from public.rides where id = p_ride;
  if not found or r.t is null then return null; end if;
  for i in 0..7 loop
    d := ((now() at time zone 'Africa/Cairo')::date + i);
    if coalesce(array_length(r.days, 1), 0) = 0
       or extract(dow from d)::int::text = any (r.days::text[]) then
      v_local := d + (r.t)::time;
      if v_local > (now() at time zone 'Africa/Cairo') then
        return v_local at time zone 'Africa/Cairo';
      end if;
    end if;
  end loop;
  return null;
end $fn$;
grant execute on function public.ride_next_at(bigint) to authenticated;

create or replace function public.rider_cancel(p_booking bigint) returns json
language plpgsql security definer set search_path = public as $fn$
declare b public.bookings; v_uid uuid := auth.uid(); v_hours numeric; v_w int;
        v_susp timestamptz; v_wallet numeric; v_amt numeric; v_next timestamptz;
begin
  if v_uid is null then raise exception 'auth required'; end if;
  select * into b from public.bookings where id = p_booking for update;
  if not found then raise exception 'الحجز مش موجود'; end if;
  if b.passenger_id <> v_uid then raise exception 'مش حجزك'; end if;
  select suspended_until, coalesce(warnings, 0) into v_susp, v_w from public.profiles where id = v_uid;
  if v_susp is not null and v_susp > now() then
    raise exception 'حسابك موقوف لحد %', to_char(v_susp at time zone 'Africa/Cairo', 'DD/MM/YYYY');
  end if;
  if b.status not in ('pending', 'countered', 'accepted') then
    raise exception 'الحالة دي مش بتقبل الإلغاء';
  end if;
  v_next := public.ride_next_at(b.ride_id);
  v_hours := case when v_next is null then null else extract(epoch from (v_next - now())) / 3600 end;
  perform public.rider_respond(p_booking, 'cancel');
  if not exists (select 1 from public.wallet_tx where booking_id = p_booking and kind = 'refund') then
    select -amount into v_amt from public.wallet_tx where booking_id = p_booking and kind = 'ride';
    if v_amt is not null then
      update public.profiles set wallet = coalesce(wallet, 0) + v_amt where id = v_uid returning wallet into v_wallet;
      insert into public.wallet_tx(user_id, amount, kind, label, booking_id)
      values (v_uid, v_amt, 'refund', 'استرجاع مشوار', p_booking);
    end if;
  end if;
  if v_hours is not null and v_hours < 2 then
    update public.profiles set warnings = coalesce(warnings, 0) + 1 where id = v_uid returning warnings into v_w;
    insert into public.policy_events(user_id, booking_id, kind, note)
    values (v_uid, p_booking, 'late_cancel', 'إلغاء أقل من ساعتين قبل المشوار');
    if v_w >= 3 then
      update public.profiles set suspended_until = now() + interval '7 days', warnings = 0
      where id = v_uid returning suspended_until into v_susp;
      insert into public.policy_events(user_id, booking_id, kind, note)
      values (v_uid, p_booking, 'suspended', 'وقف الحساب أسبوع بعد 3 إنذارات');
      v_w := 0;
    end if;
  end if;
  return json_build_object('ok', true, 'hours', v_hours, 'warnings', v_w,
                           'suspended_until', v_susp, 'refunded', v_amt);
end $fn$;
grant execute on function public.rider_cancel(bigint) to authenticated;

create or replace function public.policy_state() returns json
language sql stable security definer set search_path = public as $fn$
  select json_build_object('warnings', coalesce(warnings, 0),
                           'suspended_until', suspended_until,
                           'priority_until', priority_until)
  from public.profiles where id = auth.uid();
$fn$;
grant execute on function public.policy_state() to authenticated;

notify pgrst, 'reload schema';
