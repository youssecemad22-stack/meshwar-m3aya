-- 2026-12-08: cancellation policy, captain side (rules 3 and 4).
-- Rule 5 (commission returns when a ride is cancelled) already lives in driver_respond 'refund'.
alter table public.bookings add column if not exists no_show boolean not null default false;

-- Rule 3: the captain cancels. He is charged the commission for that ride out of
-- his prepaid balance, the rider is refunded in full and gets priority next time.
create or replace function public.captain_cancel(p_booking bigint) returns json
language plpgsql security definer set search_path = public as $fn$
declare b public.bookings; r public.rides; c integer; v_bal integer; v_amt numeric; v_rider uuid;
begin
  if auth.uid() is null then raise exception 'auth required'; end if;
  select * into b from public.bookings where id = p_booking for update;
  if not found then raise exception 'الحجز مش موجود'; end if;
  select * into r from public.rides where id = b.ride_id;
  if r.driver_id is distinct from auth.uid() then raise exception 'مش مشوارك'; end if;
  if b.status not in ('pending', 'countered', 'accepted') then
    raise exception 'الحالة دي مش بتقبل الإلغاء من الكابتن';
  end if;
  v_rider := b.passenger_id;
  c := round(b.price * public.commission_rate())::integer;
  if not coalesce(r.is_demo, false) then
    update public.profiles set balance = coalesce(balance, 0) - c where id = auth.uid() returning balance into v_bal;
    insert into public.transactions (user_id, kind, amount, label)
    values (auth.uid(), 'out', c, 'غرامة إلغاء مشوار من الكابتن');
  end if;
  update public.bookings set status = 'cancelled' where id = b.id returning * into b;
  update public.rides set "left" = "left" + 1 where id = r.id;
  -- the rider gets his money back and priority on his next ride
  if v_rider is not null then
    if not exists (select 1 from public.wallet_tx where booking_id = p_booking and kind = 'refund') then
      select -amount into v_amt from public.wallet_tx where booking_id = p_booking and kind = 'ride';
      if v_amt is not null then
        update public.profiles set wallet = coalesce(wallet, 0) + v_amt where id = v_rider;
        insert into public.wallet_tx(user_id, amount, kind, label, booking_id)
        values (v_rider, v_amt, 'refund', 'استرجاع مشوار (الكابتن لغى)', p_booking);
      end if;
    end if;
    update public.profiles set priority_until = now() + interval '30 days' where id = v_rider;
    insert into public.policy_events(user_id, booking_id, kind, note)
    values (v_rider, p_booking, 'captain_cancel', 'الكابتن لغى المشوار · أولوية في المشوار اللي بعده');
  end if;
  insert into public.policy_events(user_id, booking_id, kind, note)
  values (auth.uid(), p_booking, 'captain_penalty', 'اتخصم ' || c || ' جنيه من رصيد الكابتن');
  return json_build_object('ok', true, 'penalty', c, 'balance', v_bal, 'rider_refunded', v_amt);
end $fn$;
grant execute on function public.captain_cancel(bigint) to authenticated;

-- Rule 4: the rider did not show. No refund, the captain keeps what is his,
-- and the rider takes a warning like a late cancellation.
create or replace function public.rider_no_show(p_booking bigint) returns json
language plpgsql security definer set search_path = public as $fn$
declare b public.bookings; r public.rides; v_w int; v_susp timestamptz; v_uid uuid;
begin
  if auth.uid() is null then raise exception 'auth required'; end if;
  select * into b from public.bookings where id = p_booking for update;
  if not found then raise exception 'الحجز مش موجود'; end if;
  select * into r from public.rides where id = b.ride_id;
  if r.driver_id is distinct from auth.uid() then raise exception 'مش مشوارك'; end if;
  if b.status <> 'accepted' then raise exception 'الإجراء ده للراكب اللي أكد ومجاش بس'; end if;
  update public.bookings set status = 'cancelled', no_show = true where id = b.id returning * into b;
  update public.rides set "left" = "left" + 1 where id = r.id;
  v_uid := b.passenger_id;
  update public.profiles set warnings = coalesce(warnings, 0) + 1 where id = v_uid returning warnings into v_w;
  insert into public.policy_events(user_id, booking_id, kind, note)
  values (v_uid, p_booking, 'no_show', 'الراكب مجاش للمشوار');
  if v_w >= 3 then
    update public.profiles set suspended_until = now() + interval '7 days', warnings = 0
    where id = v_uid returning suspended_until into v_susp;
    insert into public.policy_events(user_id, booking_id, kind, note)
    values (v_uid, p_booking, 'suspended', 'وقف الحساب أسبوع بعد 3 إنذارات');
    v_w := 0;
  end if;
  return json_build_object('ok', true, 'warnings', v_w, 'suspended_until', v_susp);
end $fn$;
grant execute on function public.rider_no_show(bigint) to authenticated;

notify pgrst, 'reload schema';
