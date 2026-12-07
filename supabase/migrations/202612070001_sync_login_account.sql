begin;

-- Keep the displayed work ID and its uniqueness constraint in the same
-- transaction as Supabase Auth's email update.
create function public.calibration_sync_login_account()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 update public.calibration_members m set account=case
  when new.email ~ '^[a-z0-9][a-z0-9_-]{0,39}@accounts\.calibration\.invalid$'
  then split_part(new.email,'@',1)
  else null
 end
 from public.calibration_workspaces w
 where w.id=m.workspace_id and w.slug='calibration-management' and m.user_id=new.id;
 return new;
end $$;

revoke all on function public.calibration_sync_login_account() from public,anon,authenticated;
create trigger calibration_sync_login_account
 after update of email on auth.users for each row
 when (old.email is distinct from new.email)
 execute function public.calibration_sync_login_account();

commit;
