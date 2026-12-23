-- Add one bounded daily session per learner. Preserve the existing revision
-- trigger, ownership policies, grants, payload byte limit and previous shapes.
alter table public.study_items
  drop constraint study_items_item_key_check,
  drop constraint study_item_shape,
  add constraint study_items_item_key_check check (
    item_key in ('roadmap','mission') or item_key ~ '^note:[a-z0-9-]{1,160}$'
  ),
  add constraint study_item_shape check ((
    case when item_key = 'mission' then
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
