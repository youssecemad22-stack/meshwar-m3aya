-- 2026-12-09: push for every event. Uses the existing push-dispatch edge function ('notify' kind).
create or replace function public.push_notify(p_to uuid[], p_admins boolean, p_title text, p_body text, p_tag text)
returns void language plpgsql security definer set search_path = public as $fn$
declare v_url text; v_secret text; v_actor text;
begin
  select value into v_url from public.app_config where key = 'push_function_url';
  select value into v_secret from public.app_config where key = 'push_hook_secret';
  if v_url is null or v_secret is null then return; end if;
  begin
    v_actor := nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub';
  exception when others then v_actor := null;
  end;
  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-hook-secret', v_secret),
    body := jsonb_build_object('kind', 'notify', 'to', to_jsonb(coalesce(p_to, '{}'::uuid[])), 'admins', coalesce(p_admins, false),
      'title', p_title, 'body', p_body, 'tag', p_tag, 'actor', v_actor));
exception when others then null;
end $fn$;
revoke all on function public.push_notify(uuid[], boolean, text, text, text) from public, anon, authenticated;

create or replace function public.push_events() returns trigger
language plpgsql security definer set search_path = public as $fn$
begin
  begin
    if TG_TABLE_NAME in ('topup_requests', 'wallet_topups') then
      if TG_OP = 'INSERT' then
        perform public.push_notify(null, true, 'طلب شحن جديد', 'طلب شحن رصيد بمبلغ ' || NEW.amount || ' جنيه بانتظار المراجعة', 'adm-topup');
      elsif NEW.status is distinct from OLD.status then
        if NEW.status = 'approved' then
          perform public.push_notify(array[NEW.user_id], false, 'تم تأكيد التحويل', 'تم استلام تحويلك وإضافة ' || NEW.amount || ' جنيه إلى رصيدك', 'topup-' || NEW.id);
        elsif NEW.status = 'rejected' then
          perform public.push_notify(array[NEW.user_id], false, 'تعذّر تأكيد التحويل', 'لم نتمكن من تأكيد تحويلك بمبلغ ' || NEW.amount || ' جنيه. يرجى مراجعة بياناته أو التواصل مع الدعم', 'topup-' || NEW.id);
        end if;
      end if;
    elsif TG_TABLE_NAME = 'ride_payments' then
      if TG_OP = 'INSERT' and NEW.driver_id is not null then
        perform public.push_notify(array[NEW.driver_id], false, 'تحويل من الراكب', 'أرسل الراكب مبلغ ' || NEW.amount || ' جنيه. يرجى تأكيد الاستلام من التطبيق', 'pay-' || NEW.booking_id);
      elsif TG_OP = 'UPDATE' and NEW.status is distinct from OLD.status then
        if NEW.status = 'confirmed' then
          perform public.push_notify(array[NEW.rider_id], false, 'تم تأكيد التحويل', 'أكّد الكابتن استلام مبلغ ' || NEW.amount || ' جنيه', 'pay-' || NEW.booking_id);
        elsif NEW.status = 'disputed' then
          perform public.push_notify(array[NEW.rider_id], true, 'لم يتم تأكيد التحويل', 'أفاد الكابتن بعدم استلام مبلغ ' || NEW.amount || ' جنيه. يرجى مراجعة بيانات التحويل', 'pay-' || NEW.booking_id);
        end if;
      end if;
    elsif TG_TABLE_NAME = 'policy_events' then
      if NEW.user_id is not null then
        perform public.push_notify(array[NEW.user_id], false, 'تنبيه على حسابك',
          case
            when NEW.kind = 'captain_cancel' then 'ألغى الكابتن المشوار. سيُرد إليك مبلغك كاملًا ولك أولوية في مشوارك القادم'
            when NEW.kind = 'captain_penalty' then 'تم خصم غرامة إلغاء من رصيدك. يمكنك الاطلاع على التفاصيل في التطبيق'
            when NEW.kind ilike '%suspend%' then 'تم إيقاف حسابك مؤقتًا. يرجى التواصل مع الدعم عبر «بلّغ عن مشكلة»'
            when NEW.kind ilike '%no_show%' or NEW.kind ilike '%warn%' then 'تم تسجيل إنذار على حسابك بسبب عدم الحضور. يرجى مراجعة سياسة الإلغاء'
            else 'تم تسجيل إجراء على حسابك. افتح التطبيق للاطلاع على التفاصيل'
          end, 'pol-' || NEW.id);
      end if;
    elsif TG_TABLE_NAME = 'driver_verifications' then
      if TG_OP = 'INSERT' and NEW.status = 'pending' then
        perform public.push_notify(null, true, 'طلب توثيق جديد', 'يوجد طلب توثيق كابتن بانتظار المراجعة', 'adm-vf');
      elsif TG_OP = 'UPDATE' and NEW.status is distinct from OLD.status then
        if NEW.status = 'pending' then
          perform public.push_notify(null, true, 'طلب توثيق جديد', 'يوجد طلب توثيق كابتن بانتظار المراجعة', 'adm-vf');
        elsif NEW.status = 'approved' then
          perform public.push_notify(array[NEW.driver_id], false, 'تم توثيق حسابك', 'تمت الموافقة على مستنداتك وستظهر شارة التوثيق للركاب', 'vf-' || NEW.driver_id);
        elsif NEW.status = 'rejected' then
          perform public.push_notify(array[NEW.driver_id], false, 'تعذّر توثيق حسابك', 'لم تتم الموافقة على مستنداتك. افتح التطبيق للاطلاع على السبب وإعادة الإرسال', 'vf-' || NEW.driver_id);
        end if;
      end if;
    elsif TG_TABLE_NAME = 'reports' then
      perform public.push_notify(null, true, 'بلاغ جديد', 'وصل بلاغ جديد من أحد المستخدمين بانتظار المراجعة', 'adm-rep');
    elsif TG_TABLE_NAME = 'trip_reports' then
      perform public.push_notify(null, true, 'بلاغ عن رحلة', 'وصل بلاغ جديد عن رحلة بانتظار المراجعة', 'adm-rep');
    end if;
  exception when others then null;
  end;
  return coalesce(NEW, OLD);
end $fn$;
revoke all on function public.push_events() from public, anon, authenticated;

create or replace trigger push_ev_topup after insert or update on public.topup_requests for each row execute function public.push_events();
create or replace trigger push_ev_wtopup after insert or update on public.wallet_topups for each row execute function public.push_events();
create or replace trigger push_ev_paym after insert or update on public.ride_payments for each row execute function public.push_events();
create or replace trigger push_ev_policy after insert on public.policy_events for each row execute function public.push_events();
create or replace trigger push_ev_vf after insert or update on public.driver_verifications for each row execute function public.push_events();
create or replace trigger push_ev_support after insert on public.reports for each row execute function public.push_events();
create or replace trigger push_ev_tripre after insert on public.trip_reports for each row execute function public.push_events();
