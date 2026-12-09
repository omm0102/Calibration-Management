begin;

create or replace function public.calibration_my_display_name(p_slug text)
returns text language sql stable security definer set search_path='' as $$
 select nullif(btrim(m.display_name),'')
 from public.calibration_members m
 join public.calibration_workspaces w on w.id=m.workspace_id
 where w.slug=p_slug and m.user_id=auth.uid()
$$;

revoke all on function public.calibration_my_display_name(text) from public,anon;
grant execute on function public.calibration_my_display_name(text) to authenticated;
notify pgrst, 'reload schema';
commit;
