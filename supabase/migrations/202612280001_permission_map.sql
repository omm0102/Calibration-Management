begin;

-- Every shared data item is mapped to one feature permission. An editor may change an item only
-- with that permission; anything not in the map stays administrator-only.
create or replace function public.calibration_feature_permissions()
returns text[] language sql immutable set search_path='' as $$
 select array['registry','report','external','vendors','reminders','internal','internalPaper','cleanroom']
$$;

create or replace function public.calibration_user_permissions(p_slug text,p_user uuid,p_permissions text[])
returns void language plpgsql security definer set search_path='' as $$
declare workspace uuid:=public.calibration_admin_workspace(p_slug);
begin
 if p_permissions is null or array_position(p_permissions,null) is not null or
  not (p_permissions <@ public.calibration_feature_permissions()) then
  raise exception 'INVALID_PERMISSIONS';
 end if;
 perform 1 from public.calibration_workspaces where id=workspace for update;
 update public.calibration_members m set permissions=p_permissions,
  role=case when cardinality(p_permissions)=0 then 'viewer' else 'editor' end
 where m.workspace_id=workspace and m.user_id=p_user and m.role<>'admin';
end $$;

create or replace function public.calibration_save(p_slug text,p_expected_revision bigint,p_data jsonb)
returns bigint language plpgsql security definer set search_path='' as $$
declare workspace uuid; member public.calibration_members; previous jsonb; current_revision bigint;
 progress_fields text[]:=array['p','date','dateEnd','completed','mode','receiptDate','shippedDate','returnDate','calibrationDate','internalDateInitialized','externalStageVersion','calibrationCompletionVersion'];
 data_features jsonb:='{"reports":"report","externalVendors":"vendors","internalPaperReports":"internalPaper","quotes":"registry","imports":"registry"}';
 setting_features jsonb:='{"internalPaperTemplates":"internalPaper","cleanroomSizes":"cleanroom","cleanroomPoints":"cleanroom","cleanroomAreas":"cleanroom","cleanroomItems":"cleanroom","calibrationReminders":"reminders","internalSite":"internal","importColumns":"registry","sampleDatasetVersion":"*"}';
 row_change record; feature text; item text;
begin
 select w.id into workspace from public.calibration_workspaces w where w.slug=p_slug for update;
 select m.* into member from public.calibration_members m where m.workspace_id=workspace and m.user_id=auth.uid();
 if not found then raise exception 'WRITE_ACCESS_DENIED' using errcode='42501'; end if;
 if p_expected_revision is null or p_expected_revision<0 then raise exception 'INVALID_REVISION'; end if;
 if jsonb_typeof(p_data) is distinct from 'object'
  or jsonb_typeof(p_data->'rows') is distinct from 'array'
  or jsonb_typeof(p_data->'manual') is distinct from 'array'
  or jsonb_typeof(p_data->'events') is distinct from 'object'
  or jsonb_typeof(p_data->'settings') is distinct from 'object'
  or jsonb_typeof(p_data->'quotes') is distinct from 'object'
  or jsonb_typeof(p_data->'reports') is distinct from 'object'
  or jsonb_typeof(p_data->'imports') is distinct from 'array'
  or (p_data ? 'externalVendors' and jsonb_typeof(p_data->'externalVendors') is distinct from 'array')
  or (p_data ? 'internalPaperReports' and jsonb_typeof(p_data->'internalPaperReports') is distinct from 'array')
  or exists(select 1 from jsonb_array_elements(p_data->'rows') r
   where jsonb_typeof(r->'key') is distinct from 'string' or jsonb_typeof(r->'p') is distinct from 'array')
  or exists(select 1 from jsonb_array_elements(p_data->'rows') r group by r->>'key' having count(*)>1) then
  raise exception 'INVALID_CALIBRATION_DATA';
 end if;
 select s.data,s.revision into previous,current_revision from public.calibration_state s where s.workspace_id=workspace;
 if coalesce(current_revision,0)<>p_expected_revision then raise exception 'REVISION_CONFLICT' using errcode='40001'; end if;
 if member.role<>'admin' then
  if previous is null or cardinality(member.permissions)=0 then
   raise exception 'WRITE_ACCESS_DENIED' using errcode='42501';
  end if;
  -- Top-level items other than rows and settings.
  for item in select k from jsonb_object_keys(p_data) k union select k from jsonb_object_keys(previous) k loop
   continue when item in ('rows','settings');
   if coalesce(p_data->item,'null') is distinct from coalesce(previous->item,'null') then
    feature:=data_features->>item;
    if feature is null or not (feature=any(member.permissions)) then
     raise exception 'WRITE_ACCESS_DENIED' using errcode='42501';
    end if;
   end if;
  end loop;
  -- Shared settings.
  for item in select k from jsonb_object_keys(p_data->'settings') k union select k from jsonb_object_keys(coalesce(previous->'settings','{}')) k loop
   if coalesce(p_data->'settings'->item,'null') is distinct from coalesce(previous->'settings'->item,'null') then
    feature:=setting_features->>item;
    if feature is null or (feature<>'*' and not (feature=any(member.permissions))) then
     raise exception 'WRITE_ACCESS_DENIED' using errcode='42501';
    end if;
   end if;
  end loop;
  -- Equipment rows: adding, removing and basic fields need registry; progress fields need internal/external.
  for row_change in
   select before_row.value as old_row,after_row.value as new_row
   from jsonb_array_elements(previous->'rows') before_row
   full join jsonb_array_elements(p_data->'rows') after_row on before_row.value->>'key'=after_row.value->>'key'
   where before_row.value is distinct from after_row.value
  loop
   if row_change.old_row is null or row_change.new_row is null then
    if not ('registry'=any(member.permissions)) or
     (row_change.old_row is null and (
      exists(select 1 from jsonb_array_elements(row_change.new_row->'p') flag
       where flag not in ('false'::jsonb,'null'::jsonb)) or
      coalesce(row_change.new_row->>'mode','收件')<>'收件' or
      coalesce(row_change.new_row->>'date','')<>'' or
      coalesce(row_change.new_row->>'completed','')<>'' or
      coalesce(row_change.new_row->>'receiptDate','')<>'' or
      coalesce(row_change.new_row->>'shippedDate','')<>'' or
      coalesce(row_change.new_row->>'returnDate','')<>'' or
      coalesce(row_change.new_row->>'calibrationDate','')<>'' or
      coalesce(row_change.new_row->>'internalDateInitialized','false')<>'false'
     )) then raise exception 'WRITE_ACCESS_DENIED' using errcode='42501'; end if;
    continue;
   end if;
   if (row_change.old_row-progress_fields) is distinct from (row_change.new_row-progress_fields)
    and not ('registry'=any(member.permissions)) then
    raise exception 'WRITE_ACCESS_DENIED' using errcode='42501';
   end if;
   if exists(select 1 from unnest(progress_fields) field
    where row_change.old_row->field is distinct from row_change.new_row->field) then
    feature:=case when row_change.old_row->>'type'='內校' then 'internal' else 'external' end;
    if not (feature=any(member.permissions)) or
       (row_change.old_row->>'type' is distinct from row_change.new_row->>'type'
        and not ((case when row_change.new_row->>'type'='內校' then 'internal' else 'external' end)=any(member.permissions))) then
     raise exception 'WRITE_ACCESS_DENIED' using errcode='42501';
    end if;
   end if;
  end loop;
 end if;
 current_revision:=coalesce(current_revision,0)+1;
 insert into public.calibration_state(workspace_id,data,revision,updated_at,updated_by)
 values(workspace,p_data,current_revision,now(),auth.uid())
 on conflict(workspace_id) do update set data=excluded.data,revision=excluded.revision,
 updated_at=excluded.updated_at,updated_by=excluded.updated_by;
 return current_revision;
end $$;

revoke all on function public.calibration_feature_permissions() from public,anon;
grant execute on function public.calibration_feature_permissions() to authenticated;

commit;
