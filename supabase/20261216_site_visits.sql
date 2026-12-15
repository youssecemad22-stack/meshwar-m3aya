-- 2026-12-16: first-party visit tracking, shown in the admin dashboard.
-- Owner asked: who came to the site and what they did (visits per day, pages,
-- device, referrer, and which visitors went on to sign up or request a ride).
-- Anonymous by design: no IP address, no cookies from third parties, no query
-- strings, no names, no emails. The browser sends a random visitor id it keeps
-- for itself; nothing in a row can be traced back to a person.

create table if not exists public.site_visits (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  kind text not null default 'page',       -- page | view | signup | ride_request
  visitor uuid,                            -- random id kept in the browser
  session uuid,                            -- random id kept for one tab session
  path text,                               -- path only, never the query string
  view text,                               -- app screen: rides, trips, account...
  referrer text,                           -- host only (facebook.com) or direct
  device text,                             -- mobile | tablet | desktop
  lang text,                               -- ar | en
  standalone boolean not null default false, -- opened as the installed app
  user_id uuid                             -- only after the visitor signs in
);

create index if not exists site_visits_created_idx on public.site_visits (created_at desc);
create index if not exists site_visits_visitor_idx on public.site_visits (visitor, created_at desc);

alter table public.site_visits enable row level security;
-- No policies on purpose: the table is written only through track_visit() and
-- read only through admin_visits(), so the public key can never read it.
revoke all on public.site_visits from anon, authenticated;

-- Called by track.js from the browser. Sanitises everything it stores and
-- refuses bursts, so a stuck client cannot flood the table.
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

  -- Burst guard: at most 8 rows per visitor per 20 seconds.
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

  -- A visitor id may claim a user id; accept it only if that user exists.
  if u is not null and not exists (select 1 from auth.users a where a.id = u) then
    u := null;
  end if;

  insert into public.site_visits (kind, visitor, session, path, view, referrer, device, lang, standalone, user_id)
  values (
    k, p_visitor, p_session, p,
    left(nullif(p_view, ''), 24),
    left(coalesce(nullif(p_referrer, ''), 'direct'), 60),
    case when p_device in ('mobile', 'tablet', 'desktop') then p_device else 'unknown' end,
    case when p_lang in ('ar', 'en') then p_lang else 'ar' end,
    coalesce(p_standalone, false), u
  );
end;
$function$;

revoke all on function public.track_visit(text, uuid, uuid, text, text, text, text, text, boolean, uuid) from public;
grant execute on function public.track_visit(text, uuid, uuid, text, text, text, text, text, boolean, uuid) to anon, authenticated;

-- Admin only: the visitor numbers for the dashboard. Same rules as
-- admin_dashboard(): admin accounts are left out unless p_include_admin.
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
