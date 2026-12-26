-- Run as postgres on a disposable database after applying all migrations.
-- Always rolls back. Never run against production.
begin;
insert into auth.users (id) values
  ('f0000000-0000-4000-8000-000000000001'),
  ('f0000000-0000-4000-8000-000000000002');
set local role authenticated;
select set_config('request.jwt.claim.sub', 'f0000000-0000-4000-8000-000000000001', true);
insert into public.practice_answers (exercise_id, answer) values ('pair-budget', 'true');
do $$ begin
  if (select count(*) from public.practice_answers where exercise_id = 'pair-budget' and answer = 'true') <> 1 then
    raise exception 'Owner cannot read own answer';
  end if;
end $$;
select set_config('request.jwt.claim.sub', 'f0000000-0000-4000-8000-000000000002', true);
do $$
begin
  if exists (select 1 from public.practice_answers) then raise exception 'Unexpected visible answer'; end if;
  update public.practice_answers set answer = '0' where exercise_id = 'pair-budget';
  if found then raise exception 'Cross-account update'; end if;
  delete from public.practice_answers where exercise_id = 'pair-budget';
  if found then raise exception 'Cross-account delete'; end if;
  -- Without a WHERE clause the SELECT policy is not applied, so these
  -- exercise the UPDATE and DELETE policies alone. Learner B has no rows yet.
  update public.practice_answers set answer = 'true';
  if found then raise exception 'Cross-account unfiltered update'; end if;
  delete from public.practice_answers;
  if found then raise exception 'Cross-account unfiltered delete'; end if;
  begin
    insert into public.practice_answers values ('f0000000-0000-4000-8000-000000000001','sql-null','1');
    raise exception 'Unexpected cross-account insert';
  exception when insufficient_privilege then null;
  end;
end $$;
-- Learner B keeps full access to their own answers.
do $$ begin
  insert into public.practice_answers (exercise_id, answer) values ('sql-null','1');
  update public.practice_answers set answer = '2' where exercise_id = 'sql-null';
  if not found then raise exception 'Owner update failed'; end if;
  if (select count(*) from public.practice_answers where exercise_id = 'sql-null' and answer = '2') <> 1 then
    raise exception 'Owner cannot read own update';
  end if;
  delete from public.practice_answers where exercise_id = 'sql-null';
  if not found then raise exception 'Owner delete failed'; end if;
  insert into public.practice_answers (exercise_id, answer) values ('sql-null','1');
  begin
    update public.practice_answers set learner_id = 'f0000000-0000-4000-8000-000000000001' where exercise_id = 'sql-null';
    raise exception 'Unexpected ownership reassignment';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.practice_answers values ('f0000000-0000-4000-8000-000000000001','pair-budget','true')
      on conflict (learner_id, exercise_id) do update set answer = excluded.answer;
    raise exception 'Unexpected cross-account upsert';
  exception when insufficient_privilege then null;
  end;
end $$;
select set_config('request.jwt.claim.sub', 'f0000000-0000-4000-8000-000000000001', true);
do $$ begin
  if (select count(*) from public.practice_answers where answer = 'true') <> 1 then raise exception 'Owner data lost'; end if;
end $$;
-- The reverse direction: learner A cannot read or change learner B's answer.
do $$ begin
  if exists (select 1 from public.practice_answers where learner_id = 'f0000000-0000-4000-8000-000000000002') then
    raise exception 'Unexpected visible answer';
  end if;
  update public.practice_answers set answer = '0' where learner_id = 'f0000000-0000-4000-8000-000000000002';
  if found then raise exception 'Cross-account update'; end if;
  delete from public.practice_answers where learner_id = 'f0000000-0000-4000-8000-000000000002';
  if found then raise exception 'Cross-account delete'; end if;
  update public.practice_answers set answer = 'true' where exercise_id = 'pair-budget';
  if not found then raise exception 'Owner update failed'; end if;
end $$;
-- Ground truth, bypassing RLS: both learners' rows exist and are unchanged.
reset role;
do $$ begin
  if (select count(*) from public.practice_answers where learner_id in ('f0000000-0000-4000-8000-000000000001','f0000000-0000-4000-8000-000000000002')) <> 2
     or not exists (select 1 from public.practice_answers
       where learner_id = 'f0000000-0000-4000-8000-000000000001' and exercise_id = 'pair-budget' and answer = 'true')
     or not exists (select 1 from public.practice_answers
       where learner_id = 'f0000000-0000-4000-8000-000000000002' and exercise_id = 'sql-null' and answer = '1') then
    raise exception 'Stored answers changed by unauthorized operations';
  end if;
end $$;
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
do $$ begin
  perform 1 from public.practice_answers;
  raise exception 'Guest can read account records';
exception when insufficient_privilege then null;
end $$;
do $$ begin
  insert into public.practice_answers values ('f0000000-0000-4000-8000-000000000001','sql-null','1');
  raise exception 'Guest can insert account records';
exception when insufficient_privilege then null;
end $$;
do $$ begin
  update public.practice_answers set answer = '0';
  raise exception 'Guest can update account records';
exception when insufficient_privilege then null;
end $$;
do $$ begin
  delete from public.practice_answers;
  raise exception 'Guest can delete account records';
exception when insufficient_privilege then null;
end $$;
-- The owner can still delete their own answer.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'f0000000-0000-4000-8000-000000000001', true);
do $$ begin
  delete from public.practice_answers where exercise_id = 'pair-budget';
  if not found then raise exception 'Owner delete failed'; end if;
end $$;
rollback;
select 'PASS: owner_access.sql' as result;
