begin;

alter table public.calibration_members
 add column if not exists account text,
 add column if not exists display_name text,
 add column if not exists permissions text[] not null default '{}';
create unique index if not exists calibration_member_account
 on public.calibration_members(workspace_id,account) where account is not null;
grant select, insert on public.calibration_members to service_role;

-- Existing administrators retain full access. Everyone else requires an explicit grant.
drop function public.calibration_load(text);
create function public.calibration_load(p_slug text)
returns table(workspace_id uuid,member_role text,data jsonb,revision bigint,updated_at timestamptz,permissions text[])
language plpgsql security definer set search_path='' as $$
declare member public.calibration_members;
begin
 select m.* into member from public.calibration_members m
 join public.calibration_workspaces w on w.id=m.workspace_id
 where w.slug=p_slug and m.user_id=auth.uid();
 if not found then raise exception 'WORKSPACE_ACCESS_DENIED' using errcode='42501'; end if;
 return query select member.workspace_id,member.role,s.data,coalesce(s.revision,0),s.updated_at,member.permissions
 from (values (1)) singleton(n)
 left join public.calibration_state s on s.workspace_id=member.workspace_id;
end $$;

create function public.calibration_admin_workspace(p_slug text)
returns uuid language plpgsql security definer set search_path='' as $$
declare workspace uuid;
begin
 select w.id into workspace from public.calibration_workspaces w
 join public.calibration_members m on m.workspace_id=w.id
 where w.slug=p_slug and m.user_id=auth.uid() and m.role='admin';
 if not found then raise exception 'WRITE_ACCESS_DENIED' using errcode='42501'; end if;
 return workspace;
end $$;

create function public.calibration_users(p_slug text)
returns table(user_id uuid,account text,display_name text,role text,permissions text[])
language sql security definer set search_path='' as $$
 select m.user_id,coalesce(m.account,u.email::text),coalesce(m.display_name,m.account,u.email::text),m.role,m.permissions
 from public.calibration_members m join auth.users u on u.id=m.user_id
 where m.workspace_id=public.calibration_admin_workspace(p_slug)
 order by m.role='admin' desc,coalesce(m.account,u.email::text);
$$;

create function public.calibration_user_permissions(p_slug text,p_user uuid,p_permissions text[])
returns void language plpgsql security definer set search_path='' as $$
declare workspace uuid:=public.calibration_admin_workspace(p_slug);
begin
 if p_permissions is null or array_position(p_permissions,null) is not null or
  not (p_permissions <@ array['registry','report','external','vendors','internal']) then
  raise exception 'INVALID_PERMISSIONS';
 end if;
 perform 1 from public.calibration_workspaces where id=workspace for update;
 update public.calibration_members m set permissions=p_permissions,
  role=case when cardinality(p_permissions)=0 then 'viewer' else 'editor' end
 where m.workspace_id=workspace and m.user_id=p_user and m.role<>'admin';
 if not found then raise exception 'USER_NOT_EDITABLE'; end if;
end $$;

create or replace function public.calibration_save(p_slug text,p_expected_revision bigint,p_data jsonb)
returns bigint language plpgsql security definer set search_path='' as $$
declare workspace uuid; member public.calibration_members; previous jsonb; current_revision bigint;
 progress_fields text[]:=array['p','date','completed','mode','receiptDate','shippedDate','calibrationDate','internalDateInitialized','externalStageVersion','calibrationCompletionVersion'];
 row_change record; feature text;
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
  or exists(select 1 from jsonb_array_elements(p_data->'rows') r
   where jsonb_typeof(r->'key') is distinct from 'string' or jsonb_typeof(r->'p') is distinct from 'array')
  or exists(select 1 from jsonb_array_elements(p_data->'rows') r group by r->>'key' having count(*)>1) then
  raise exception 'INVALID_CALIBRATION_DATA';
 end if;
 select s.data,s.revision into previous,current_revision from public.calibration_state s where s.workspace_id=workspace;
 if coalesce(current_revision,0)<>p_expected_revision then raise exception 'REVISION_CONFLICT' using errcode='40001'; end if;
 if member.role<>'admin' then
  if previous is null or cardinality(member.permissions)=0 or
   (p_data-array['rows','reports','externalVendors']) is distinct from (previous-array['rows','reports','externalVendors']) or
   (p_data->'reports' is distinct from previous->'reports' and not ('report'=any(member.permissions))) or
   (coalesce(p_data->'externalVendors','[]') is distinct from coalesce(previous->'externalVendors','[]') and not ('vendors'=any(member.permissions))) then
   raise exception 'WRITE_ACCESS_DENIED' using errcode='42501';
  end if;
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

revoke all on function public.calibration_load(text),public.calibration_admin_workspace(text),
 public.calibration_users(text),public.calibration_user_permissions(text,uuid,text[]) from public,anon;
grant execute on function public.calibration_load(text),public.calibration_admin_workspace(text),
 public.calibration_users(text),public.calibration_user_permissions(text,uuid,text[]) to authenticated;
commit;
