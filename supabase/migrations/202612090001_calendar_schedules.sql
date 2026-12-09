begin;

create table if not exists public.calibration_schedules (
 workspace_id uuid not null references public.calibration_workspaces(id) on delete cascade,
 id text not null check (id ~ '^[0-9a-f]{32}$'),
 owner_id uuid not null references auth.users(id) on delete cascade,
 name text not null check (length(btrim(name)) between 1 and 300),
 note text not null default '' check (length(note) <= 10000),
 start_date date not null check (start_date >= date '1900-01-01'),
 end_date date not null check (end_date >= start_date and end_date <= date '9999-12-31'),
 category text not null check (category in ('internal','external','manual')),
 visibility text not null check (visibility in ('private','shared') and (category='manual' or visibility='shared')),
 recurrence text not null check (recurrence in ('none','weekly','monthly')),
 completions jsonb not null default '{}'::jsonb,
 primary key (workspace_id,id)
);
alter table public.calibration_schedules enable row level security;
revoke all on public.calibration_schedules from public,anon,authenticated;

create or replace function public.calibration_list_schedules(p_slug text)
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(s)-'workspace_id'-'owner_id' ||
  jsonb_build_object('editable', s.owner_id=auth.uid() or m.role='admin') order by s.start_date,s.id),'[]'::jsonb)
 from public.calibration_schedules s
 join public.calibration_workspaces w on w.id=s.workspace_id
 join public.calibration_members m on m.workspace_id=w.id and m.user_id=auth.uid()
 where w.slug=p_slug and (s.visibility='shared' or s.owner_id=auth.uid())
$$;

create or replace function public.calibration_change_schedule(p_slug text,p_action text,p_id text,p_fields jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare member_workspace uuid; member_role text; entry public.calibration_schedules; occurrence text;
begin
 select w.id,m.role into member_workspace,member_role
 from public.calibration_workspaces w join public.calibration_members m on m.workspace_id=w.id
 where w.slug=p_slug and m.user_id=auth.uid();
 if member_workspace is null then raise exception 'WORKSPACE_ACCESS_DENIED' using errcode='42501'; end if;

 if p_action='create' then
  insert into public.calibration_schedules(workspace_id,id,owner_id,name,note,start_date,end_date,category,visibility,recurrence)
  values(member_workspace,p_id,auth.uid(),btrim(p_fields->>'name'),coalesce(p_fields->>'note',''),
   (p_fields->>'start_date')::date,(p_fields->>'end_date')::date,p_fields->>'category',p_fields->>'visibility',p_fields->>'recurrence')
  on conflict(workspace_id,id) do nothing;
  return;
 end if;

 select * into entry from public.calibration_schedules
 where workspace_id=member_workspace and id=p_id
 and (owner_id=auth.uid() or (visibility='shared' and member_role='admin')) for update;
 if not found then raise exception 'SCHEDULE_ACCESS_DENIED' using errcode='42501'; end if;

 if p_action='delete' then
  delete from public.calibration_schedules where workspace_id=member_workspace and id=p_id;
 elsif p_action='complete' then
  occurrence:=p_fields->>'occurrence';
  if occurrence is null or occurrence !~ '^\d{4}-\d{2}-\d{2}$' or (occurrence::date)<entry.start_date then
   raise exception 'INVALID_OCCURRENCE';
  end if;
  update public.calibration_schedules set completions=case when (p_fields->>'done')::boolean
   then completions || jsonb_build_object(occurrence,(now() at time zone 'Asia/Taipei')::date)
   else completions-occurrence end
  where workspace_id=member_workspace and id=p_id;
 elsif p_action='update' then
  if entry.owner_id<>auth.uid() and p_fields->>'visibility'='private' then
   raise exception 'SCHEDULE_ACCESS_DENIED' using errcode='42501';
  end if;
  update public.calibration_schedules set
   name=btrim(p_fields->>'name'),note=coalesce(p_fields->>'note',''),
   start_date=(p_fields->>'start_date')::date,end_date=(p_fields->>'end_date')::date,
   category=p_fields->>'category',visibility=p_fields->>'visibility',recurrence=p_fields->>'recurrence',
   completions=case when start_date=(p_fields->>'start_date')::date and end_date=(p_fields->>'end_date')::date
    and recurrence=p_fields->>'recurrence' then completions else '{}'::jsonb end
  where workspace_id=member_workspace and id=p_id;
 else
  raise exception 'INVALID_SCHEDULE_ACTION';
 end if;
end $$;

revoke all on function public.calibration_list_schedules(text),public.calibration_change_schedule(text,text,text,jsonb) from public,anon;
grant execute on function public.calibration_list_schedules(text),public.calibration_change_schedule(text,text,text,jsonb) to authenticated;
notify pgrst, 'reload schema';
commit;
