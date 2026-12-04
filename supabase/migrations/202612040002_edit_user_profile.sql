begin;

create function public.calibration_edit_user(
 p_slug text,p_user uuid,p_display_name text,p_permissions text[]
)
returns void language plpgsql security definer set search_path='' as $$
declare workspace uuid:=public.calibration_admin_workspace(p_slug);
 target_role text;
 display_name_value text:=btrim(p_display_name);
begin
 if display_name_value is null or char_length(display_name_value) not between 1 and 80 then
  raise exception 'INVALID_DISPLAY_NAME';
 end if;
 perform 1 from public.calibration_workspaces where id=workspace for update;
 select m.role into target_role from public.calibration_members m
 where m.workspace_id=workspace and m.user_id=p_user for update;
 if not found then raise exception 'USER_NOT_EDITABLE'; end if;
 if target_role='admin' then
  if p_permissions is not null then raise exception 'USER_NOT_EDITABLE'; end if;
 else
  perform public.calibration_user_permissions(p_slug,p_user,p_permissions);
 end if;
 update public.calibration_members set display_name=display_name_value
 where workspace_id=workspace and user_id=p_user;
end $$;

revoke all on function public.calibration_edit_user(text,uuid,text,text[]) from public,anon;
grant execute on function public.calibration_edit_user(text,uuid,text,text[]) to authenticated;

commit;
