-- Disposable PostgreSQL fixture only.
begin;
insert into auth.users (id) values
 ('f0000000-0000-4000-9000-000000000001'), ('f0000000-0000-4000-9000-000000000002');
insert into openflow_internal.practice_answer_catalog (exercise_id, answer_kind)
select 'bookmark-limit-' || i, 'quiz' from generate_series(1,91) i;
set local role authenticated;
select set_config('request.jwt.claim.sub','f0000000-0000-4000-9000-000000000001',true);
insert into public.study_items(item_key, payload) values
 ('note:sql-null', '{"category":"Other","note":"check nulls","resolved":false}'),
 ('roadmap', '{"created":1,"days":7,"done":[],"focus":[]}'),
 ('bookmarks', '{"ids":["average-score","binary-tree-leaf-count"]}');
do $$
declare
  invalid jsonb;
  original uuid;
begin
  select revision into strict original from public.study_items where item_key='bookmarks';
  foreach invalid in array array[
    '{}'::jsonb, '{"ids":null}', '{"ids":false}', '{"ids":[null]}', '{"ids":[1]}',
    '{"ids":[],"extra":1}', '{"ids":["not-a-known-exercise"]}', '{"ids":["concept-index"]}',
    '{"ids":["average-score","average-score"]}',
    (select jsonb_build_object('ids', jsonb_agg('bookmark-limit-' || i)) from generate_series(1,91) i)
  ] loop
    begin
      update public.study_items set payload=invalid where item_key='bookmarks';
      raise exception 'Invalid bookmarks accepted: %', invalid;
    exception when check_violation then null; end;
  end loop;
  update public.study_items set payload='{"ids":[]}' where item_key='bookmarks' and revision=original;
  if not found then raise exception 'Could not remove last bookmark'; end if;
  update public.study_items set payload='{"ids":["average-score"]}' where revision=original;
  if found then raise exception 'Stale bookmark write'; end if;
end $$;
do $$
declare old_revision uuid;
begin
  select revision into strict old_revision from public.study_items where item_key='roadmap';
  update public.study_items set payload=payload || '{"done":[1]}' where revision=old_revision;
  if not found then raise exception 'Owner write failed'; end if;
  delete from public.study_items where revision=old_revision;
  if found then raise exception 'Stale modification'; end if;
  begin
    update public.study_items set payload='{}' where item_key='roadmap';
    raise exception 'Invalid roadmap accepted';
  exception when check_violation then null; end;
  begin
    insert into public.study_items(learner_id,item_key,payload)
    values ('f0000000-0000-4000-9000-000000000002','note:vm','{"category":"Other","note":"","resolved":false}');
    raise exception 'Cross-user insert';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','f0000000-0000-4000-9000-000000000002',true);
do $$
begin
  if exists (select from public.study_items) then raise exception 'Cross-user read'; end if;
  update public.study_items set payload=payload;
  if found then raise exception 'Cross-user update'; end if;
  delete from public.study_items;
  if found then raise exception 'Cross-user delete'; end if;
  if has_table_privilege('anon','public.study_items','SELECT,DELETE') or
     has_any_column_privilege('anon','public.study_items','INSERT,UPDATE')
    then raise exception 'Guest access'; end if;
end $$;
reset role;
delete from auth.users where id='f0000000-0000-4000-9000-000000000001';
do $$ begin
  if exists(select from public.study_items) then raise exception 'Account deletion did not cascade'; end if;
end $$;
rollback;
