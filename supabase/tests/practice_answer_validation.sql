-- Disposable database only. Run after the first four migrations, BEFORE
-- practice_answer_validation. Apply the new migration within this rollback.
begin;
insert into auth.users(id) values
  ('f0510000-0000-4000-8000-000000000001'),
  ('f0510000-0000-4000-8000-000000000002');
insert into public.practice_answers (learner_id, exercise_id, answer) values
  ('f0510000-0000-4000-8000-000000000001', 'pair-budget', 'true'),
  ('f0510000-0000-4000-8000-000000000001', 'sql-null', '2'),
  ('f0510000-0000-4000-8000-000000000001', 'legacy-missing', 'true'),
  ('f0510000-0000-4000-8000-000000000001', 'average-score', 'true');
\ir ../migrations/202612240001_practice_answer_validation.sql

do $$
begin
  if (select count(*) from public.practice_answers where learner_id = 'f0510000-0000-4000-8000-000000000001') <> 4 then
    raise exception 'Migration rewrote or deleted existing progress';
  end if;
  if has_schema_privilege('authenticated', 'openflow_internal', 'USAGE')
    or has_table_privilege('authenticated', 'openflow_internal.practice_answer_catalog', 'INSERT,UPDATE,DELETE,TRUNCATE')
    or has_function_privilege('authenticated', 'openflow_internal.validate_practice_answer()', 'EXECUTE') then
    raise exception 'Client can modify or invoke private validator';
  end if;
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub', 'f0510000-0000-4000-8000-000000000001', true);
do $$
declare
  me uuid := auth.uid();
  other uuid := 'f0510000-0000-4000-8000-000000000002';
  invalid record;
begin
  if not exists (select from public.practice_answers where exercise_id='pair-budget' and answer='true')
    or not exists (select from public.practice_answers where exercise_id='sql-null' and answer='2') then
    raise exception 'Valid historic progress missing';
  end if;

  -- These statements run as the authenticated API role, with its JWT identity.
  for invalid in select * from (values
    ('missing-id', 'true'::jsonb),
    ('constructor', '1'::jsonb),
    ('pair-budget', '0'::jsonb),
    ('sql-null', 'true'::jsonb),
    ('sql-null', 'false'::jsonb),
    ('sql-null', '"1"'::jsonb),
    ('sql-null', '1.5'::jsonb),
    ('sql-null', '4'::jsonb),
    ('sql-null', 'null'::jsonb),
    ('sql-null', '{}'::jsonb)
  ) as cases(exercise_id, answer)
  loop
    begin
      insert into public.practice_answers (exercise_id, answer)
        values (invalid.exercise_id, invalid.answer)
        on conflict (learner_id, exercise_id) do update set answer=excluded.answer;
      raise exception 'Invalid upsert succeeded: % %', invalid.exercise_id, invalid.answer;
    exception when check_violation then null;
    end;
  end loop;

  begin
    update public.practice_answers set exercise_id='missing-id' where exercise_id='pair-budget';
    raise exception 'Unknown ID update succeeded';
  exception when check_violation then null;
  end;
  begin
    update public.practice_answers set answer='0' where exercise_id='pair-budget';
    raise exception 'Invalid answer update succeeded';
  exception when check_violation then null;
  end;
  begin
    perform public.record_practice_quiz(me,'pair-budget',1,false);
    raise exception 'Drill accepted by quiz RPC';
  exception when check_violation then null;
  end;
  begin
    perform public.record_practice_quiz(me,'missing-id',1,false);
    raise exception 'Unknown ID accepted by quiz RPC';
  exception when check_violation then null;
  end;
  if exists(select from public.practice_reviews where exercise_id in ('pair-budget','missing-id'))
    or exists(select from public.achievement_evidence where exercise_id in ('pair-budget','missing-id')) then
    raise exception 'Rejected answer changed derived progress';
  end if;
  -- Existing valid answers remain updateable and RPC review scheduling works.
  update public.practice_answers set answer='3' where exercise_id='sql-null';
  perform public.record_practice_quiz(me,'sql-null',2,false);
  if not exists (select from public.practice_answers where exercise_id='sql-null' and answer='2') then
    raise exception 'Valid quiz save failed';
  end if;
  -- Legacy invalid rows may be deleted or corrected, without data loss on upgrade.
  delete from public.practice_answers where exercise_id='legacy-missing';
  update public.practice_answers set answer='1' where exercise_id='average-score';
  if not exists(select from public.practice_answers where exercise_id='average-score' and answer='1') then
    raise exception 'Legacy answer correction failed';
  end if;

  begin
    insert into public.practice_answers (learner_id, exercise_id, answer) values (other,'sql-null','1');
    raise exception 'Cross-learner write succeeded';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub',other::text,true);
  if exists(select from public.practice_answers) then
    raise exception 'Other learner sees saved progress';
  end if;
  insert into public.practice_answers (exercise_id, answer) values ('pair-budget','true');
  if not exists(select from public.practice_answers where exercise_id='pair-budget' and answer='true') then
    raise exception 'Valid second learner write failed';
  end if;
end $$;
set local role anon;
do $$ begin
  insert into public.practice_answers (exercise_id, answer) values ('pair-budget','true');
  raise exception 'Guest write succeeded';
exception when insufficient_privilege then null;
end $$;
rollback;
