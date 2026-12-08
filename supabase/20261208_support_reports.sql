-- Support reports: a saved record of what a user reported, visible to the admin.
create table if not exists public.support_reports (
  id bigserial primary key,
  user_id uuid references auth.users(id) on delete set null,
  name text,
  phone text,
  email text,
  ride_id bigint,
  kind text not null,
  body text not null,
  status text not null default 'new',
  created_at timestamptz not null default now()
);
alter table public.support_reports enable row level security;
create index if not exists support_reports_created_idx on public.support_reports (created_at desc);

create or replace function public.create_support_report(p_kind text, p_body text, p_name text default null, p_phone text default null, p_ride bigint default null)
returns json language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if coalesce(length(btrim(p_body)), 0) < 3 then raise exception 'empty report'; end if;
  insert into public.support_reports (user_id, name, phone, email, ride_id, kind, body)
  values (auth.uid(), nullif(btrim(coalesce(p_name,'')),''), nullif(btrim(coalesce(p_phone,'')),''), auth.jwt()->>'email', p_ride, coalesce(nullif(btrim(p_kind),''),'other'), btrim(p_body))
  returning id into v_id;
  return json_build_object('id', v_id);
end $$;

create or replace function public.admin_reports()
returns json language plpgsql security definer set search_path = public as $$
declare v_new int;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  select count(*) into v_new from public.support_reports where status = 'new';
  return json_build_object(
    'new_count', v_new,
    'reports', coalesce((select json_agg(t) from (
       select id, name, phone, email, ride_id, kind, body, status, created_at
       from public.support_reports order by created_at desc limit 100) t), '[]'::json)
  );
end $$;

create or replace function public.admin_report_status(p_id bigint, p_status text)
returns json language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if p_status not in ('new','handled') then raise exception 'bad status'; end if;
  update public.support_reports set status = p_status where id = p_id;
  return json_build_object('ok', true);
end $$;
