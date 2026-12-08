-- admin_dashboard(p_include_admin): by default the numbers leave out activity created by admin accounts
-- (rides they drive, bookings they make, transactions/topups on their accounts), so test data does not inflate the figures.
create or replace function public.admin_dashboard(p_include_admin boolean default false)
returns json language plpgsql stable security definer set search_path to 'public' as $function$
declare
  tz text := 'Africa/Cairo';
  d date := (now() at time zone 'Africa/Cairo')::date;
  rt numeric := public.commission_rate();
  adm uuid[];
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  adm := case when coalesce(p_include_admin,false) then array[]::uuid[]
              else coalesce((select array_agg(user_id) from public.admins), array[]::uuid[]) end;
  return json_build_object(
    'include_admin', coalesce(p_include_admin,false),
    'users', (select count(*) from public.profiles),
    'users_today', (select count(*) from public.profiles where (created_at at time zone tz)::date = d),
    'rides', (select count(*) from public.rides r where not (r.driver_id = any(adm))),
    'rides_open', (select count(*) from public.rides r where r.status in ('open','active') and not (r.driver_id = any(adm))),
    'bookings', (select count(*) from public.bookings b where not (b.passenger_id = any(adm)) and not exists (select 1 from public.rides r where r.id = b.ride_id and r.driver_id = any(adm))),
    'bookings_active', (select count(*) from public.bookings b where b.status in ('pending','countered','accepted','onboard') and not (b.passenger_id = any(adm)) and not exists (select 1 from public.rides r where r.id = b.ride_id and r.driver_id = any(adm))),
    'bookings_done', (select count(*) from public.bookings b where b.status = 'done' and not (b.passenger_id = any(adm)) and not exists (select 1 from public.rides r where r.id = b.ride_id and r.driver_id = any(adm))),
    'pending_verifications', (select count(*) from public.driver_verifications where status = 'pending' and not (driver_id = any(adm))),
    'verified_drivers', (select count(*) from public.driver_verifications where status = 'approved' and not (driver_id = any(adm))),
    'gross_total', (select coalesce(sum(b.price),0) from public.bookings b where b.status in ('onboard','done') and not (b.passenger_id = any(adm)) and not exists (select 1 from public.rides r where r.id = b.ride_id and r.driver_id = any(adm))),
    'revenue_total', (select coalesce(sum(round(b.price*rt)),0) from public.bookings b where b.status in ('onboard','done') and not (b.passenger_id = any(adm)) and not exists (select 1 from public.rides r where r.id = b.ride_id and r.driver_id = any(adm))),
    'revenue_today', (select coalesce(sum(round(b.price*rt)),0) from public.bookings b where b.status in ('onboard','done') and (b.created_at at time zone tz)::date = d and not (b.passenger_id = any(adm)) and not exists (select 1 from public.rides r where r.id = b.ride_id and r.driver_id = any(adm))),
    'revenue_week', (select coalesce(sum(round(b.price*rt)),0) from public.bookings b where b.status in ('onboard','done') and b.created_at >= now() - interval '7 days' and not (b.passenger_id = any(adm)) and not exists (select 1 from public.rides r where r.id = b.ride_id and r.driver_id = any(adm))),
    'topups', (select coalesce(sum(amount),0) from public.transactions where kind = 'in' and not (user_id = any(adm))),
    'commission_collected', (select coalesce(sum(amount),0) from public.transactions where kind = 'out' and not (user_id = any(adm))),
    'ratings_count', (select count(*) from public.bookings b where b.stars is not null and not (b.passenger_id = any(adm)) and not exists (select 1 from public.rides r where r.id = b.ride_id and r.driver_id = any(adm))),
    'ratings_avg', (select coalesce(round(avg(b.stars)::numeric,1),0) from public.bookings b where b.stars is not null and not (b.passenger_id = any(adm)) and not exists (select 1 from public.rides r where r.id = b.ride_id and r.driver_id = any(adm))),
    'commission_rate', rt,
    'pending_topups', (select count(*) from public.topup_requests where status = 'pending' and not (user_id = any(adm))),
    'pending_topup_amount', (select coalesce(sum(amount),0) from public.topup_requests where status = 'pending' and not (user_id = any(adm)))
  );
end; $function$;
