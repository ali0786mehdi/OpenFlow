-- Run as postgres on a test project after applying the migration.
begin;
insert into auth.users (id) values
  ('f0000000-0000-4000-8000-000000000001'),
  ('f0000000-0000-4000-8000-000000000002');
set local role authenticated;
select set_config('request.jwt.claim.sub', 'f0000000-0000-4000-8000-000000000001', true);
insert into public.practice_answers (exercise_id, answer) values ('pair-budget', 'true');
select set_config('request.jwt.claim.sub', 'f0000000-0000-4000-8000-000000000002', true);
do $$
begin
  if exists (select 1 from public.practice_answers) then raise exception 'Unexpected visible answer'; end if;
  update public.practice_answers set answer = '0' where exercise_id = 'pair-budget';
  if found then raise exception 'Cross-account update'; end if;
  delete from public.practice_answers where exercise_id = 'pair-budget';
  if found then raise exception 'Cross-account delete'; end if;
  begin
    insert into public.practice_answers values ('f0000000-0000-4000-8000-000000000001','sql-null','1');
    raise exception 'Unexpected cross-account insert';
  exception when insufficient_privilege then null;
  end;
end $$;
insert into public.practice_answers (exercise_id, answer) values ('sql-null','1');
update public.practice_answers set answer = '2' where exercise_id = 'sql-null';
delete from public.practice_answers where exercise_id = 'sql-null';
select set_config('request.jwt.claim.sub', 'f0000000-0000-4000-8000-000000000001', true);
do $$ begin
  if (select count(*) from public.practice_answers where answer = 'true') <> 1 then raise exception 'Owner data lost'; end if;
end $$;
set local role anon;
do $$ begin
  perform 1 from public.practice_answers;
  raise exception 'Guest can read account records';
exception when insufficient_privilege then null;
end $$;
rollback;
