-- 待追蹤事項 become personal: each account keeps its own list, which nobody else can read or change.
-- The undated items in the shared document move to the workspace's first admin account.
begin;

create table if not exists public.calibration_follow_ups (
 workspace_id uuid not null references public.calibration_workspaces(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 items jsonb not null default '[]'::jsonb check (jsonb_typeof(items)='array' and pg_column_size(items)<=500000),
 updated_at timestamptz not null default now(),
 primary key (workspace_id,user_id)
);
alter table public.calibration_follow_ups enable row level security;
revoke all on public.calibration_follow_ups from public,anon,authenticated;

create or replace function public.calibration_list_follow_ups(p_slug text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare member_workspace uuid; result jsonb;
begin
 select w.id into member_workspace
 from public.calibration_workspaces w join public.calibration_members m on m.workspace_id=w.id
 where w.slug=p_slug and m.user_id=auth.uid();
 if member_workspace is null then raise exception 'WORKSPACE_ACCESS_DENIED' using errcode='42501'; end if;
 select f.items into result from public.calibration_follow_ups f
 where f.workspace_id=member_workspace and f.user_id=auth.uid();
 return coalesce(result,'[]'::jsonb);
end $$;

create or replace function public.calibration_save_follow_ups(p_slug text,p_items jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare member_workspace uuid;
begin
 select w.id into member_workspace
 from public.calibration_workspaces w join public.calibration_members m on m.workspace_id=w.id
 where w.slug=p_slug and m.user_id=auth.uid();
 if member_workspace is null then raise exception 'WORKSPACE_ACCESS_DENIED' using errcode='42501'; end if;
 if p_items is null or jsonb_typeof(p_items)<>'array' then raise exception 'INVALID_FOLLOW_UPS'; end if;
 insert into public.calibration_follow_ups(workspace_id,user_id,items,updated_at)
 values(member_workspace,auth.uid(),p_items,now())
 on conflict(workspace_id,user_id) do update set items=excluded.items,updated_at=excluded.updated_at;
end $$;

-- One-time move of the shared undated items (no start date) to the first admin.
do $$
declare ws record; owner uuid; moved jsonb;
begin
 for ws in select s.workspace_id,s.data,s.revision from public.calibration_state s for update loop
  select coalesce(jsonb_agg(item order by position),'[]'::jsonb) into moved
  from jsonb_array_elements(coalesce(ws.data->'manual','[]'::jsonb)) with ordinality as m(item,position)
  where nullif(item->>'start','') is null;
  if jsonb_array_length(moved)=0 then continue; end if;
  select m.user_id into owner from public.calibration_members m join auth.users u on u.id=m.user_id
  where m.workspace_id=ws.workspace_id and m.role='admin' order by u.created_at,u.id limit 1;
  if owner is null then continue; end if;
  insert into public.calibration_follow_ups(workspace_id,user_id,items)
  values(ws.workspace_id,owner,moved)
  on conflict(workspace_id,user_id) do update set items=public.calibration_follow_ups.items||excluded.items,updated_at=now();
  update public.calibration_state set data=jsonb_set(ws.data,'{manual}',(
    select coalesce(jsonb_agg(item order by position),'[]'::jsonb)
    from jsonb_array_elements(ws.data->'manual') with ordinality as m(item,position)
    where nullif(item->>'start','') is not null)),
   revision=ws.revision+1,updated_at=now()
  where workspace_id=ws.workspace_id;
 end loop;
end $$;

revoke all on function public.calibration_list_follow_ups(text) from public,anon;
revoke all on function public.calibration_save_follow_ups(text,jsonb) from public,anon;
grant execute on function public.calibration_list_follow_ups(text) to authenticated;
grant execute on function public.calibration_save_follow_ups(text,jsonb) to authenticated;
notify pgrst, 'reload schema';
commit;
