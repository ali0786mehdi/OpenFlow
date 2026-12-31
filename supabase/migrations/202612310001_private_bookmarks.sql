-- One bounded list per owner. Reuse study_items RLS, column grants, byte
-- limit and revision trigger. Keep all previous shape checks intact.
alter table public.study_items
  drop constraint study_items_item_key_check,
  drop constraint study_item_shape,
  add constraint study_items_item_key_check check (
    item_key in ('roadmap','mission','bookmarks') or item_key ~ '^note:[a-z0-9-]{1,160}$'
  ),
  add constraint study_item_shape check ((
    case when item_key = 'bookmarks' then
      payload ? 'ids' and payload - 'ids' = '{}'::jsonb and
      jsonb_typeof(payload->'ids') = 'array'
    when item_key = 'mission' then
      payload ?& array['day','ids','done','history'] and
      jsonb_typeof(payload->'day') = 'string' and
      payload->>'day' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' and
      jsonb_typeof(payload->'ids') = 'array' and
      jsonb_array_length(payload->'ids') between 1 and 10 and
      jsonb_typeof(payload->'done') = 'number' and
      payload->>'done' ~ '^[0-9]{1,2}$' and
      (payload->>'done')::integer between 0 and jsonb_array_length(payload->'ids') and
      jsonb_typeof(payload->'history') = 'array' and
      jsonb_array_length(payload->'history') <= 7
    when item_key = 'roadmap' then
      payload ?& array['created','days','done','focus'] and
      jsonb_typeof(payload->'created') = 'number' and
      payload->'days' in ('7'::jsonb, '15'::jsonb, '30'::jsonb) and
      jsonb_typeof(payload->'done') = 'array' and
      jsonb_typeof(payload->'focus') = 'array'
    else
      payload ?& array['note','category','resolved'] and
      jsonb_typeof(payload->'note') = 'string' and char_length(payload->>'note') <= 1000 and
      jsonb_typeof(payload->'resolved') = 'boolean' and
      payload->>'category' in ('Concept gap','Calculation','Wrong approach','Time management',
        'Careless mistake','Forgotten formula','Other')
    end
  ) is true);

-- Only this trigger may look up the private catalog on a learner's behalf.
create function openflow_internal.validate_bookmarks()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  ids jsonb := new.payload->'ids';
begin
  if tg_relid <> 'public.study_items'::regclass then
    raise exception 'Unexpected bookmark trigger target';
  end if;
  if jsonb_typeof(ids) is distinct from 'array' then
    raise exception 'Expected a bookmark ID array' using errcode = '23514';
  end if;
  -- Counting distinct matches rejects duplicates, unknowns and non-string IDs.
  if jsonb_array_length(ids) > 90 or jsonb_array_length(ids) <> (
    select count(distinct c.exercise_id)
    from jsonb_array_elements(ids) as entry(value)
    join openflow_internal.practice_answer_catalog c
      on c.exercise_id = (entry.value #>> '{}')
    where jsonb_typeof(entry.value) = 'string' and c.answer_kind in ('quiz','drill')
  ) then
    raise exception 'Expected at most 90 unique practice IDs' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function openflow_internal.validate_bookmarks() from public, anon, authenticated;
create trigger validate_bookmarks before insert or update on public.study_items
  for each row when (new.item_key = 'bookmarks')
  execute function openflow_internal.validate_bookmarks();
