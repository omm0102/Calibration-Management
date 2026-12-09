begin;

create or replace function public.calibration_convert_schedule(
 p_slug text,p_legacy_id text,p_id text,p_expected_revision bigint,p_fields jsonb
) returns bigint language plpgsql security definer set search_path='' as $$
declare member_workspace uuid; document jsonb; current_revision bigint; legacy jsonb;
begin
 select w.id into member_workspace
 from public.calibration_workspaces w join public.calibration_members m on m.workspace_id=w.id
 where w.slug=p_slug and m.user_id=auth.uid() and m.role='admin' for update of w;
 if member_workspace is null then raise exception 'SCHEDULE_ACCESS_DENIED' using errcode='42501'; end if;
 select s.data,s.revision into document,current_revision
 from public.calibration_state s where s.workspace_id=member_workspace for update;
 if current_revision is distinct from p_expected_revision then
  raise exception 'REVISION_CONFLICT' using errcode='40001';
 end if;
 select item into legacy from jsonb_array_elements(document->'manual') item
 where item->>'id'=p_legacy_id and nullif(item->>'start','') is not null;
 if legacy is null then raise exception 'SCHEDULE_NOT_FOUND'; end if;

 insert into public.calibration_schedules(workspace_id,id,owner_id,name,note,start_date,end_date,category,visibility,recurrence)
 values(member_workspace,p_id,auth.uid(),btrim(p_fields->>'name'),coalesce(p_fields->>'note',''),
  (p_fields->>'start_date')::date,(p_fields->>'end_date')::date,p_fields->>'category',p_fields->>'visibility',p_fields->>'recurrence');
 if nullif(legacy->>'done','') is not null
  and legacy->>'start'=p_fields->>'start_date' and legacy->>'end'=p_fields->>'end_date' then
  update public.calibration_schedules set completions=jsonb_build_object(legacy->>'start',legacy->>'done')
  where workspace_id=member_workspace and id=p_id;
 end if;
 document:=jsonb_set(document,'{manual}',(
  select coalesce(jsonb_agg(item order by position),'[]'::jsonb)
  from jsonb_array_elements(document->'manual') with ordinality as m(item,position)
  where item->>'id' is distinct from p_legacy_id
 ));
 update public.calibration_state set data=document,revision=current_revision+1,updated_at=now(),updated_by=auth.uid()
 where workspace_id=member_workspace;
 return current_revision+1;
end $$;

revoke all on function public.calibration_convert_schedule(text,text,text,bigint,jsonb) from public,anon;
grant execute on function public.calibration_convert_schedule(text,text,text,bigint,jsonb) to authenticated;
notify pgrst, 'reload schema';
commit;
