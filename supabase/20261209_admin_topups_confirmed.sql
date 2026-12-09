-- لوحة الإدارة: "أرصدة مشحونة" تحسب الشحن الحقيقي المؤكد بس
-- (شحن رصيد الكباتن الموافق عليه من الأدمن + شحن محافظ الركاب الموافق عليه من الأدمن)
-- من غير الرصيد الترحيبي، ومن غير نشاط حسابات الأدمن حسب الخيار.

create or replace function public.admin_dashboard(p_include_admin boolean default false)
returns json
language plpgsql
stable security definer
set search_path to 'public'
as $function$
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
    'topups', (
      (select coalesce(sum(t.amount),0) from public.topup_requests t
        where t.status = 'approved' and not (t.user_id = any(adm)))
      + (select coalesce(sum(w.amount),0) from public.wallet_topups w
        where w.status = 'approved' and not (w.user_id = any(adm)))
    ),
    'commission_collected', (select coalesce(sum(amount),0) from public.transactions where kind = 'out' and not (user_id = any(adm))),
    'ratings_count', (select count(*) from public.bookings b where b.stars is not null and not (b.passenger_id = any(adm)) and not exists (select 1 from public.rides r where r.id = b.ride_id and r.driver_id = any(adm))),
    'ratings_avg', (select coalesce(round(avg(b.stars)::numeric,1),0) from public.bookings b where b.stars is not null and not (b.passenger_id = any(adm)) and not exists (select 1 from public.rides r where r.id = b.ride_id and r.driver_id = any(adm))),
    'commission_rate', rt,
    'pending_topups', (select count(*) from public.topup_requests where status = 'pending' and not (user_id = any(adm))),
    'pending_topup_amount', (select coalesce(sum(amount),0) from public.topup_requests where status = 'pending' and not (user_id = any(adm)))
  );
end; $function$;

-- نفس الحساب في النسخة القديمة اللي من غير باراميتر، عشان يبقى فيه رقم واحد صح في أي مكان.
create or replace function public.admin_dashboard()
returns json
language plpgsql
stable security definer
set search_path to 'public'
as $function$
declare
  tz text := 'Africa/Cairo';
  d date := (now() at time zone 'Africa/Cairo')::date;
  rt numeric := public.commission_rate();
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  return json_build_object(
    'users', (select count(*) from public.profiles),
    'users_today', (select count(*) from public.profiles where (created_at at time zone tz)::date = d),
    'rides', (select count(*) from public.rides),
    'rides_open', (select count(*) from public.rides where status in ('open','active')),
    'bookings', (select count(*) from public.bookings),
    'bookings_active', (select count(*) from public.bookings where status in ('pending','countered','accepted','onboard')),
    'bookings_done', (select count(*) from public.bookings where status = 'done'),
    'pending_verifications', (select count(*) from public.driver_verifications where status = 'pending'),
    'verified_drivers', (select count(*) from public.driver_verifications where status = 'approved'),
    'gross_total', (select coalesce(sum(price),0) from public.bookings where status in ('onboard','done')),
    'revenue_total', (select coalesce(sum(round(price*rt)),0) from public.bookings where status in ('onboard','done')),
    'revenue_today', (select coalesce(sum(round(price*rt)),0) from public.bookings where status in ('onboard','done') and (created_at at time zone tz)::date = d),
    'revenue_week', (select coalesce(sum(round(price*rt)),0) from public.bookings where status in ('onboard','done') and created_at >= now() - interval '7 days'),
    'topups', (
      (select coalesce(sum(amount),0) from public.topup_requests where status = 'approved')
      + (select coalesce(sum(amount),0) from public.wallet_topups where status = 'approved')
    ),
    'commission_collected', (select coalesce(sum(amount),0) from public.transactions where kind = 'out'),
    'ratings_count', (select count(*) from public.bookings where stars is not null),
    'ratings_avg', (select coalesce(round(avg(stars)::numeric,1),0) from public.bookings where stars is not null),
    'commission_rate', rt,
    'pending_topups', (select count(*) from public.topup_requests where status = 'pending'),
    'pending_topup_amount', (select coalesce(sum(amount),0) from public.topup_requests where status = 'pending')
  );
end;
$function$;
