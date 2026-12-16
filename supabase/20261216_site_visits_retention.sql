-- 2026-12-16 (second pass): retention, long-term rollup, and internal/test visits.
-- Individual rows are kept for 90 days, then folded into a daily rollup so the
-- long-term history survives without keeping anything per-visitor.
-- Internal/test visits (my own verification traffic) are flagged and left out of
-- the dashboard numbers.

alter table public.site_visits add column if not exists internal boolean not null default false;

-- Visitors flagged here are recorded as internal forever, so a test device can
-- never inflate his numbers again. Adding a row is an admin decision (SQL editor).
create table if not exists public.site_visit_internal (
  visitor uuid primary key,
  note text,
  created_at timestamptz not null default now()
);

-- Daily totals kept forever. No visitor ids, no paths: just the numbers.
create table if not exists public.site_visits_daily (
  day date primary key,
  visits integer not null default 0,
  visitors integer not null default 0,
  sessions integer not null default 0,
  signups integer not null default 0,
  ride_requests integer not null default 0,
  updated_at timestamptz not null default now()
);

revoke all on public.site_visit_internal from anon, authenticated;
revoke all on public.site_visits_daily from anon, authenticated;

-- track_visit(): same as before, plus the internal flag.
create or replace function public.track_visit(
  p_kind text,
  p_visitor uuid,
  p_session uuid default null,
  p_path text default null,
  p_view text default null,
  p_referrer text default null,
  p_device text default null,
  p_lang text default null,
  p_standalone boolean default false,
  p_user uuid default null
) returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  k text := lower(coalesce(nullif(p_kind, ''), 'page'));
  p text := nullif(p_path, '');
  u uuid := p_user;
begin
  if k not in ('page', 'view', 'signup', 'ride_request') then return; end if;
  if p_visitor is null then return; end if;

  if (select count(*) from public.site_visits s
       where s.visitor = p_visitor and s.created_at > now() - interval '20 seconds') >= 8 then
    return;
  end if;

  if p is not null then
    p := split_part(p, '?', 1);
    p := split_part(p, '#', 1);
    p := left(p, 80);
    if left(p, 1) <> '/' then p := null; end if;
  end if;

  if u is not null and not exists (select 1 from auth.users a where a.id = u) then
    u := null;
  end if;

  insert into public.site_visits (kind, visitor, session, path, view, referrer, device, lang, standalone, user_id, internal)
  values (
    k, p_visitor, p_session, p,
    left(nullif(p_view, ''), 24),
    left(coalesce(nullif(p_referrer, ''), 'direct'), 60),
    case when p_device in ('mobile', 'tablet', 'desktop') then p_device else 'unknown' end,
    case when p_lang in ('ar', 'en') then p_lang else 'ar' end,
    coalesce(p_standalone, false), u,
    exists (select 1 from public.site_visit_internal i where i.visitor = p_visitor)
  );
end;
$function$;

-- Folds every day older than p_keep_days into site_visits_daily, then deletes
-- those individual rows. Safe to run any number of times.
create or replace function public.site_visits_prune(p_keep_days integer default 90)
returns json
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  tz text := 'Africa/Cairo';
  cut date := (now() at time zone tz)::date - greatest(coalesce(p_keep_days, 90), 7);
  moved integer := 0;
  removed integer := 0;
begin
  with old as (
    select (created_at at time zone tz)::date as day,
           count(*) filter (where kind = 'page') as visits,
           count(distinct visitor) filter (where kind = 'page') as visitors,
           count(distinct session) filter (where kind = 'page') as sessions,
           count(*) filter (where kind = 'signup') as signups,
           count(*) filter (where kind = 'ride_request') as ride_requests
    from public.site_visits
    where (created_at at time zone tz)::date < cut and not internal
    group by 1
  ), up as (
    insert into public.site_visits_daily (day, visits, visitors, sessions, signups, ride_requests, updated_at)
    select day, visits, visitors, sessions, signups, ride_requests, now() from old
    on conflict (day) do update set
      visits = excluded.visits,
      visitors = excluded.visitors,
      sessions = excluded.sessions,
      signups = excluded.signups,
      ride_requests = excluded.ride_requests,
      updated_at = now()
    returning 1
  )
  select count(*) into moved from up;

  delete from public.site_visits where (created_at at time zone tz)::date < cut;
  get diagnostics removed = row_count;
  return json_build_object('cut', cut, 'days_rolled_up', moved, 'rows_deleted', removed);
end;
$function$;

revoke all on function public.site_visits_prune(integer) from public, anon, authenticated;

-- admin_visits(): same shape, now with internal visits filtered out.
create or replace function public.admin_visits(p_days integer default 14, p_include_admin boolean default false)
returns json
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  tz text := 'Africa/Cairo';
  d integer := least(greatest(coalesce(p_days, 14), 1), 90);
  today date := (now() at time zone tz)::date;
  since timestamptz := ((now() at time zone tz)::date - (d - 1))::timestamp at time zone tz;
  adm uuid[];
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  adm := case when coalesce(p_include_admin, false) then array[]::uuid[]
              else coalesce((select array_agg(user_id) from public.admins), array[]::uuid[]) end;
  return (
    with v as (
      select s.* from public.site_visits s
      where s.created_at >= since
        and not (s.user_id is not null and s.user_id = any(adm))
        and (coalesce(p_include_admin, false) or not s.internal)
    ), dv as (
      select (created_at at time zone tz)::date as day,
             count(*) filter (where kind = 'page') as visits,
             count(distinct visitor) filter (where kind = 'page') as visitors
      from v group by 1
    )
    select json_build_object(
      'days', d,
      'include_admin', coalesce(p_include_admin, false),
      'visits', (select count(*) from v where kind = 'page'),
      'visitors', (select count(distinct visitor) from v where kind = 'page'),
      'sessions', (select count(distinct session) from v where kind = 'page'),
      'visits_today', (select count(*) from v where kind = 'page' and (created_at at time zone tz)::date = today),
      'visitors_today', (select count(distinct visitor) from v where kind = 'page' and (created_at at time zone tz)::date = today),
      'signups', (select count(*) from v where kind = 'signup'),
      'ride_requests', (select count(*) from v where kind = 'ride_request'),
      'converted', (select count(distinct visitor) from v where kind in ('signup', 'ride_request')),
      'daily', (
        select coalesce(json_agg(json_build_object('day', to_char(g.day, 'YYYY-MM-DD'), 'visits', coalesce(dv.visits, 0), 'visitors', coalesce(dv.visitors, 0)) order by g.day), '[]'::json)
        from generate_series(today - (d - 1), today, interval '1 day') g(day)
        left join dv on dv.day = g.day::date
      ),
      'pages', (
        select coalesce(json_agg(x), '[]'::json) from (
          select path, count(*) as n from v
          where kind = 'page' and path is not null
          group by 1 order by 2 desc limit 8
        ) x
      ),
      'views', (
        select coalesce(json_agg(x), '[]'::json) from (
          select view, count(*) as n from v
          where kind = 'view' and view is not null
          group by 1 order by 2 desc limit 8
        ) x
      ),
      'devices', (
        select coalesce(json_agg(x), '[]'::json) from (
          select device, count(*) as n from v where kind = 'page' group by 1 order by 2 desc
        ) x
      ),
      'referrers', (
        select coalesce(json_agg(x), '[]'::json) from (
          select referrer, count(*) as n from v where kind = 'page' group by 1 order by 2 desc limit 8
        ) x
      ),
      'recent', (
        select coalesce(json_agg(x), '[]'::json) from (
          select created_at, kind, path, view, device, referrer from v
          where kind in ('page', 'view') order by created_at desc limit 12
        ) x
      )
    )
  );
end;
$function$;

revoke all on function public.admin_visits(integer, boolean) from public, anon;
grant execute on function public.admin_visits(integer, boolean) to authenticated;

-- Nightly at 03:15 Cairo. pg_cron is a Supabase extension; when it is not
-- enabled the function is still safe to call by hand from the SQL editor.
create extension if not exists pg_cron;
select cron.schedule('site-visits-prune', '15 3 * * *', $$select public.site_visits_prune(90)$$);
