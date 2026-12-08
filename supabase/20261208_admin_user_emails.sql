create or replace function public.admin_user_emails()
returns json language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'غير مصرح'; end if;
  return (
    select coalesce(json_agg(row_to_json(x) order by x.created_at desc), '[]'::json)
    from (
      select u.id, u.email, coalesce(p.name,'') as name, u.created_at
      from auth.users u
      left join public.profiles p on p.id = u.id
      order by u.created_at desc
      limit 200
    ) x
  );
end $$;
revoke all on function public.admin_user_emails() from public;
grant execute on function public.admin_user_emails() to authenticated;
