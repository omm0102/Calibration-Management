-- Allow calendar schedules that repeat every two weeks.
begin;
do $$
declare c record;
begin
 -- Drop the existing recurrence check whatever it is named, then add the wider one.
 for c in select conname from pg_constraint
  where conrelid='public.calibration_schedules'::regclass and contype='c' and pg_get_constraintdef(oid) like '%recurrence%'
 loop
  execute format('alter table public.calibration_schedules drop constraint %I',c.conname);
 end loop;
end $$;
alter table public.calibration_schedules add constraint calibration_schedules_recurrence_check
 check (recurrence in ('none','weekly','biweekly','monthly'));
commit;
