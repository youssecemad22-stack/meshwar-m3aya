-- 2026-12-10: publishing a ride requires an approved captain verification.
-- Owner decision (Dec 10): unverified captains may not publish, and verification
-- stays optional for riders. Enforced in the database so it holds for the app,
-- for direct PostgREST calls with a user token, and for any RPC that inserts.
-- Rows created by service_role, the SQL editor or server-side jobs (no end-user
-- JWT) and demo fixtures are left alone.

create or replace function public.require_verified_captain()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if coalesce(new.is_demo, false) then
    return new;
  end if;
  if exists (
    select 1 from public.driver_verifications v
    where v.driver_id = new.driver_id
      and v.status = 'approved'
  ) then
    return new;
  end if;
  raise exception 'CAPTAIN_NOT_VERIFIED' using errcode = 'P0001';
end;
$$;

drop trigger if exists require_verified_captain on public.rides;
create trigger require_verified_captain
before insert on public.rides
for each row execute function public.require_verified_captain();

-- If an approved captain's verification is later revoked, their already published
-- rides stop being bookable.
create or replace function public.block_unverified_captain_booking()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (
    select 1 from public.rides r
    where r.id = new.ride_id
      and coalesce(r.is_demo, false) = false
      and not exists (
        select 1 from public.driver_verifications v
        where v.driver_id = r.driver_id
          and v.status = 'approved'
      )
  ) then
    raise exception 'CAPTAIN_NOT_VERIFIED' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists block_unverified_captain_booking on public.bookings;
create trigger block_unverified_captain_booking
before insert on public.bookings
for each row execute function public.block_unverified_captain_booking();
