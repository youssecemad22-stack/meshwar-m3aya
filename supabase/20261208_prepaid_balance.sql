-- 2026-12-08: prepaid commission balance.
-- Captains top up by Vodafone Cash / InstaPay, the admin credits the top-up after
-- reviewing the transfer, commission is deducted per boarded seat, and a captain
-- whose balance cannot cover the commission cannot publish a ride.
-- Adds new objects and replaces the commission-calculating functions so the rate
-- lives in one place (app_settings) instead of being hardcoded at 0.15.

-- 1) Settings: single source of truth for the commission rate, the welcome credit
--    and the receiving numbers shown on the top-up screen.
create table if not exists public.app_settings(
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);
alter table public.app_settings enable row level security;
-- No policies on purpose: only the SECURITY DEFINER functions below read/write it.

insert into public.app_settings(key, value) values
  ('commission_rate', '0.15'),
  ('welcome_credit',  '100'),
  ('topup_vodafone',  '01097510595'),
  ('topup_instapay',  '011422257688')
on conflict (key) do nothing;

-- 2) Helpers
create or replace function public.commission_rate()
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce((select nullif(value, '')::numeric
                   from public.app_settings where key = 'commission_rate'), 0.15);
$$;
grant execute on function public.commission_rate() to anon, authenticated;

create or replace function public.app_config()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) from public.app_settings;
$$;
grant execute on function public.app_config() to anon, authenticated;

-- 3) Top-up requests: the captain declares a transfer, the admin approves it.
create table if not exists public.topup_requests(
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  amount integer not null check (amount between 20 and 2000),
  method text not null,
  ref text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  note text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid
);
create index if not exists topup_requests_status_idx on public.topup_requests(status, created_at desc);
create index if not exists topup_requests_user_idx on public.topup_requests(user_id, created_at desc);
alter table public.topup_requests enable row level security;
drop policy if exists topup_requests_own on public.topup_requests;
create policy topup_requests_own on public.topup_requests
  for select to authenticated
  using (user_id = auth.uid() or coalesce(public.is_admin(), false));
revoke all on public.topup_requests from anon, authenticated;
grant select on public.topup_requests to authenticated;

-- 4) request_topup: registers a pending top-up. No balance moves here.
create or replace function public.request_topup(p_amount integer, p_method text, p_ref text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_bal integer;
  v_id bigint;
begin
  if v_me is null then
    raise exception 'سجل دخولك الأول.';
  end if;
  if p_amount is null or p_amount < 20 or p_amount > 2000 then
    raise exception 'المبلغ لازم يكون بين 20 و 2000';
  end if;
  if exists(select 1 from public.topup_requests where user_id = v_me and status = 'pending') then
    raise exception 'عندك طلب شحن لسه بيت راجع. استنى لحد ما يتأكد.';
  end if;
  insert into public.topup_requests(user_id, amount, method, ref)
    values (v_me, p_amount, coalesce(nullif(trim(p_method), ''), 'فودافون كاش'), nullif(trim(p_ref), ''))
    returning id into v_id;
  select balance into v_bal from public.profiles where id = v_me;
  return jsonb_build_object('id', v_id, 'status', 'pending', 'amount', p_amount,
                            'balance', coalesce(v_bal, 0));
end;
$$;
revoke all on function public.request_topup(integer, text, text) from public, anon;
grant execute on function public.request_topup(integer, text, text) to authenticated;

-- Old signature kept so a cached client still works: it now only registers a
-- pending request and returns the unchanged balance instead of self-crediting.
create or replace function public.topup_wallet(p_amount integer, p_method text, p_ref text)
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_bal integer;
begin
  perform public.request_topup(p_amount, p_method, p_ref);
  select balance into v_bal from public.profiles where id = auth.uid();
  return coalesce(v_bal, 0);
end;
$$;
revoke all on function public.topup_wallet(integer, text, text) from public, anon;
grant execute on function public.topup_wallet(integer, text, text) to authenticated;

-- 5) Admin: list and review top-ups, and credit a balance by hand.
create or replace function public.admin_topups(p_limit integer default 50)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'غير مصرح';
  end if;
  return (select coalesce(json_agg(row_to_json(x)), '[]'::json) from (
    select r.id, r.user_id, p.name, p.balance, r.amount, r.method, r.ref,
           r.status, r.note, r.created_at, r.reviewed_at
    from public.topup_requests r
    left join public.profiles p on p.id = r.user_id
    order by (r.status = 'pending') desc, r.created_at desc
    limit greatest(1, least(coalesce(p_limit, 50), 200))) x);
end;
$$;
revoke all on function public.admin_topups(integer) from public, anon;
grant execute on function public.admin_topups(integer) to authenticated;

create or replace function public.admin_topup_review(p_id bigint, p_action text, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  t public.topup_requests;
  v_bal integer;
begin
  if not public.is_admin() then
    raise exception 'غير مصرح';
  end if;
  select * into t from public.topup_requests where id = p_id for update;
  if t.id is null then
    raise exception 'الطلب مش موجود';
  end if;
  if t.status <> 'pending' then
    raise exception 'الطلب ده اتراجع قبل كده';
  end if;
  if p_action = 'approve' then
    update public.profiles set balance = balance + t.amount where id = t.user_id
      returning balance into v_bal;
    insert into public.transactions(user_id, kind, amount, label, ref, status)
      values (t.user_id, 'in', t.amount, 'شحن رصيد - ' || t.method, t.ref, 'ok');
    update public.topup_requests
      set status = 'approved', reviewed_at = now(), reviewed_by = auth.uid(),
          note = nullif(trim(coalesce(p_note, '')), '')
      where id = t.id;
    return jsonb_build_object('ok', true, 'status', 'approved',
                              'amount', t.amount, 'balance', v_bal);
  elsif p_action = 'reject' then
    update public.topup_requests
      set status = 'rejected', reviewed_at = now(), reviewed_by = auth.uid(),
          note = nullif(trim(coalesce(p_note, '')), '')
      where id = t.id;
    return jsonb_build_object('ok', true, 'status', 'rejected', 'amount', t.amount);
  else
    raise exception 'إجراء غير معروف';
  end if;
end;
$$;
revoke all on function public.admin_topup_review(bigint, text, text) from public, anon;
grant execute on function public.admin_topup_review(bigint, text, text) to authenticated;

create or replace function public.admin_credit_balance(p_user uuid, p_amount integer, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_bal integer;
  v_note text := nullif(trim(coalesce(p_note, '')), '');
begin
  if not public.is_admin() then
    raise exception 'غير مصرح';
  end if;
  if p_amount is null or p_amount = 0 or abs(p_amount) > 2000 then
    raise exception 'المبلغ لازم يكون بين -2000 و 2000 ومن غير صفر';
  end if;
  update public.profiles set balance = balance + p_amount where id = p_user
    returning balance into v_bal;
  if v_bal is null then
    raise exception 'المستخدم مش موجود';
  end if;
  insert into public.transactions(user_id, kind, amount, label, status)
    values (p_user,
            case when p_amount > 0 then 'in' else 'out' end,
            abs(p_amount),
            case when p_amount > 0 then 'شحن يدوي من الإدارة' else 'تسوية رصيد من الإدارة' end
              || coalesce(' - ' || v_note, ''),
            'ok');
  return jsonb_build_object('ok', true, 'balance', v_bal);
end;
$$;
revoke all on function public.admin_credit_balance(uuid, integer, text) from public, anon;
grant execute on function public.admin_credit_balance(uuid, integer, text) to authenticated;

-- 6) Admin: edit the settings from the dashboard.
create or replace function public.admin_set_setting(p_key text, p_value text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'غير مصرح';
  end if;
  if p_key not in ('commission_rate', 'welcome_credit', 'topup_vodafone', 'topup_instapay') then
    raise exception 'إعداد غير معروف';
  end if;
  if p_key in ('commission_rate', 'welcome_credit') then
    if p_value is null or p_value !~ '^[0-9]+(\.[0-9]+)?$' then
      raise exception 'القيمة لازم تكون رقم';
    end if;
  end if;
  if p_key = 'commission_rate' and (p_value::numeric < 0 or p_value::numeric > 0.5) then
    raise exception 'نسبة العمولة لازم تكون بين 0 و 0.5';
  end if;
  if p_key = 'welcome_credit' and (p_value::numeric < 0 or p_value::numeric > 1000) then
    raise exception 'الرصيد الترحيبي لازم يكون بين 0 و 1000';
  end if;
  insert into public.app_settings(key, value, updated_at)
    values (p_key, trim(p_value), now())
    on conflict (key) do update set value = excluded.value, updated_at = now();
  return public.app_config();
end;
$$;
revoke all on function public.admin_set_setting(text, text) from public, anon;
grant execute on function public.admin_set_setting(text, text) to authenticated;

-- 7) Welcome credit comes from the setting instead of a hardcoded 200.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_credit integer := coalesce((select nullif(value, '')::integer
                                from public.app_settings where key = 'welcome_credit'), 100);
begin
  insert into public.profiles (id, balance) values (new.id, greatest(v_credit, 0))
    on conflict (id) do nothing;
  if v_credit > 0 then
    insert into public.transactions (user_id, kind, amount, label)
      values (new.id, 'in', v_credit, 'رصيد ترحيبي');
  end if;
  return new;
end;
$$;

-- 8) Commission deduction and refund read the rate from the setting.
create or replace function public.driver_respond(p_booking bigint, p_action text, p_price integer default null)
returns public.bookings language plpgsql security definer set search_path = public as $$
declare
  b public.bookings;
  r public.rides;
  c integer;
begin
  select * into b from public.bookings where id = p_booking for update;
  if b.id is null then
    raise exception 'الحجز مش موجود';
  end if;
  select * into r from public.rides where id = b.ride_id;
  if r.driver_id is distinct from auth.uid() then
    raise exception 'مش مشوارك';
  end if;
  if p_action = 'accept' and b.status in ('pending', 'countered') then
    update public.bookings set status = 'accepted' where id = b.id returning * into b;
  elsif p_action = 'counter' and b.status = 'pending' and p_price is not null and p_price >= 5 then
    update public.bookings set status = 'countered', price = p_price where id = b.id returning * into b;
  elsif p_action in ('reject', 'cancel') and b.status in ('pending', 'countered', 'accepted') then
    update public.bookings set status = 'cancelled' where id = b.id returning * into b;
    update public.rides set "left" = "left" + 1 where id = r.id;
  elsif p_action = 'onboard' and b.status = 'accepted' then
    c := round(b.price * public.commission_rate())::integer;
    if not r.is_demo then
      if (select balance from public.profiles where id = auth.uid()) < c then
        raise exception 'رصيدك مش كفاية للعمولة (% جنيه). اشحن الأول.', c;
      end if;
      update public.profiles set balance = balance - c where id = auth.uid();
      insert into public.transactions (user_id, kind, amount, label)
        values (auth.uid(), 'out', c, 'عمولة راكب (ركب)');
    end if;
    update public.bookings set status = 'onboard' where id = b.id returning * into b;
  elsif p_action = 'refund' and b.status = 'onboard' then
    c := round(b.price * public.commission_rate())::integer;
    if not r.is_demo then
      update public.profiles set balance = balance + c where id = auth.uid();
      insert into public.transactions (user_id, kind, amount, label)
        values (auth.uid(), 'in', c, 'استرجاع عمولة راكب');
    end if;
    update public.bookings set status = 'cancelled' where id = b.id returning * into b;
    update public.rides set "left" = "left" + 1 where id = r.id;
  else
    raise exception 'الحالة دي مش بتقبل الإجراء ده';
  end if;
  return b;
end;
$$;

-- 9) Publishing a ride needs enough balance for its commission, enforced in the
--    database so a stale or tampered client cannot post for free.
create or replace function public.rides_balance_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_need integer;
  v_bal integer;
begin
  if coalesce(new.is_demo, false) then
    return new;
  end if;
  v_need := round(coalesce(new.price, 0) * public.commission_rate())::integer;
  select balance into v_bal from public.profiles where id = new.driver_id;
  if coalesce(v_bal, 0) < v_need then
    raise exception 'رصيدك مش كفاية، اشحن الأول. محتاج % جنيه والرصيد الحالي % جنيه.',
      v_need, coalesce(v_bal, 0);
  end if;
  return new;
end;
$$;
drop trigger if exists rides_balance_guard on public.rides;
create trigger rides_balance_guard before insert on public.rides
  for each row execute function public.rides_balance_guard();

-- 10) Dashboard revenue uses the setting, and it reports pending top-ups.
create or replace function public.admin_dashboard()
returns json language plpgsql stable security definer set search_path = public as $$
declare
  tz text := 'Africa/Cairo';
  d date := (now() at time zone 'Africa/Cairo')::date;
  rt numeric := public.commission_rate();
begin
  if not public.is_admin() then
    raise exception 'غير مصرح';
  end if;
  return json_build_object(
    'users', (select count(*) from public.profiles),
    'users_today', (select count(*) from public.profiles where (created_at at time zone tz)::date = d),
    'rides', (select count(*) from public.rides),
    'rides_open', (select count(*) from public.rides where status in ('open', 'active')),
    'bookings', (select count(*) from public.bookings),
    'bookings_active', (select count(*) from public.bookings where status in ('pending', 'countered', 'accepted', 'onboard')),
    'bookings_done', (select count(*) from public.bookings where status = 'done'),
    'pending_verifications', (select count(*) from public.driver_verifications where status = 'pending'),
    'verified_drivers', (select count(*) from public.driver_verifications where status = 'approved'),
    'gross_total', (select coalesce(sum(price), 0) from public.bookings where status in ('onboard', 'done')),
    'revenue_total', (select coalesce(sum(round(price * rt)), 0) from public.bookings where status in ('onboard', 'done')),
    'revenue_today', (select coalesce(sum(round(price * rt)), 0) from public.bookings
                      where status in ('onboard', 'done') and (created_at at time zone tz)::date = d),
    'revenue_week', (select coalesce(sum(round(price * rt)), 0) from public.bookings
                     where status in ('onboard', 'done') and created_at >= now() - interval '7 days'),
    'topups', (select coalesce(sum(amount), 0) from public.transactions where kind = 'in'),
    'commission_collected', (select coalesce(sum(amount), 0) from public.transactions where kind = 'out'),
    'ratings_count', (select count(*) from public.bookings where stars is not null),
    'ratings_avg', (select coalesce(round(avg(stars)::numeric, 1), 0) from public.bookings where stars is not null),
    'commission_rate', rt,
    'pending_topups', (select count(*) from public.topup_requests where status = 'pending'),
    'pending_topup_amount', (select coalesce(sum(amount), 0) from public.topup_requests where status = 'pending')
  );
end;
$$;
