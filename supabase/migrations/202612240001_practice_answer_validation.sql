-- Only trusted deployment/admin processes can extend this catalogue.
-- Seed the published IDs at migration time; later deployments append via
-- scripts/build_practice_answer_catalog.py. Do not change historical kinds.
create table openflow_internal.practice_answer_catalog (
  exercise_id text primary key check (
    length(exercise_id) between 1 and 160
    and exercise_id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    and exercise_id <> 'constructor'
  ),
  answer_kind text not null check (answer_kind in ('drill', 'quiz'))
);
alter table openflow_internal.practice_answer_catalog enable row level security;
revoke all on openflow_internal.practice_answer_catalog from public, anon, authenticated;

insert into openflow_internal.practice_answer_catalog (exercise_id, answer_kind) values
  ('adjacent-interval-overlaps', 'drill'),
  ('arrival-fixed-utc-offset', 'quiz'),
  ('average-after-addition', 'quiz'),
  ('average-score', 'quiz'),
  ('binary-tree-leaf-count', 'drill'),
  ('bst-inorder-traversal', 'quiz'),
  ('climbing-stairs-count', 'drill'),
  ('combine-group-means', 'quiz'),
  ('compound-interest', 'quiz'),
  ('context-vocabulary-choice', 'quiz'),
  ('count-single-occurrences', 'drill'),
  ('course-prerequisite-cycle', 'drill'),
  ('daily-work-fraction', 'quiz'),
  ('db-atomicity', 'quiz'),
  ('db-index-tradeoff', 'quiz'),
  ('dbms-primary-foreign-keys', 'quiz'),
  ('deadline-time-zone', 'quiz'),
  ('deadlock', 'quiz'),
  ('detect-linked-cycle', 'drill'),
  ('die-event-probability', 'quiz'),
  ('dirty-read', 'quiz'),
  ('dns-resolution-purpose', 'quiz'),
  ('duplicate-within-k', 'drill'),
  ('first-slot', 'drill'),
  ('first-unique-character', 'drill'),
  ('fixed-book-arrangements', 'quiz'),
  ('funnel-campus-gap', 'quiz'),
  ('funnel-interview-conversion', 'quiz'),
  ('funnel-pooled-rate', 'quiz'),
  ('gcd-two-integers', 'quiz'),
  ('git-inspect-unstaged-diff', 'quiz'),
  ('git-merge', 'quiz'),
  ('http-401-vs-403', 'quiz'),
  ('http-etag-revalidation', 'quiz'),
  ('inference', 'quiz'),
  ('interview-room-bookings', 'drill'),
  ('joint-work', 'quiz'),
  ('kth-smallest-heap', 'drill'),
  ('last-target-index', 'drill'),
  ('linked-list-middle-value', 'drill'),
  ('loan-interest', 'quiz'),
  ('longest-k-distinct-stretch', 'drill'),
  ('lost-update', 'quiz'),
  ('lowercase-anagram-check', 'drill'),
  ('max-affordable-books', 'drill'),
  ('max-fixed-window-sum', 'drill'),
  ('merge-hours', 'drill'),
  ('meridian-passage-assumption', 'quiz'),
  ('meridian-passage-inference', 'quiz'),
  ('meridian-passage-main-claim', 'quiz'),
  ('minimum-batch-merge-cost', 'drill'),
  ('minimum-coins', 'drill'),
  ('missing-range-number', 'drill'),
  ('mixed-salt-concentration', 'quiz'),
  ('monthly-sales-table-change', 'quiz'),
  ('move-zeros-to-end', 'drill'),
  ('next-warmer-day', 'drill'),
  ('non-repeatable-read', 'quiz'),
  ('number-remainders', 'quiz'),
  ('oop-dispatch', 'quiz'),
  ('oop-encapsulation-example', 'quiz'),
  ('order-count', 'quiz'),
  ('org-depth', 'drill'),
  ('os-fcfs-waiting-time', 'quiz'),
  ('pair-budget', 'drill'),
  ('pass-rate', 'quiz'),
  ('peak-window', 'drill'),
  ('percentage-marks-score', 'quiz'),
  ('pivot-index', 'drill'),
  ('postfix-add-subtract', 'drill'),
  ('prefix-sum-range-queries', 'drill'),
  ('queue-fifo-trace', 'quiz'),
  ('queue-position-total', 'quiz'),
  ('ratio-fund-division', 'quiz'),
  ('reachable-vertex-count', 'drill'),
  ('recursive-array-sum', 'drill'),
  ('recursive-digit-sum', 'drill'),
  ('restored-price', 'quiz'),
  ('return-trip', 'quiz'),
  ('reverse-linked-chain', 'drill'),
  ('review-brackets', 'drill'),
  ('seat-order', 'quiz'),
  ('second-largest-distinct', 'drill'),
  ('shortlist', 'drill'),
  ('simple-interest-months', 'quiz'),
  ('sorted-pair-exists', 'drill'),
  ('sorted-squares', 'drill'),
  ('speed-time-unit-conversion', 'quiz'),
  ('sql-group-having-result', 'quiz'),
  ('sql-join', 'quiz'),
  ('sql-null', 'quiz'),
  ('study-sessions', 'drill'),
  ('subarray-sum-k-count', 'drill'),
  ('successive-percentage-change', 'quiz'),
  ('tcp-stream', 'quiz'),
  ('team-combinations-backtracking', 'drill'),
  ('team-hops', 'drill'),
  ('team-ratio', 'quiz'),
  ('ticket-draw', 'quiz'),
  ('trace-lru-eviction', 'quiz'),
  ('train-passes-platform', 'quiz'),
  ('vm', 'quiz'),
  ('weighted-course-grade', 'quiz');

-- Keep the existing answer CHECK, owner policy and DELETE behavior. Enforce
-- catalogue membership and kind on all new writes (including RPC/upserts).
-- Existing rows are not rewritten or deleted by this migration.
create function openflow_internal.validate_practice_answer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  kind text;
begin
  if tg_relid <> 'public.practice_answers'::regclass then
    raise exception 'Unexpected practice answer validation target';
  end if;
  select answer_kind into kind
  from openflow_internal.practice_answer_catalog
  where exercise_id = new.exercise_id;
  if kind is null then
    raise exception 'Unknown exercise ID' using errcode = '23514';
  end if;
  if (kind = 'drill' and new.answer is distinct from 'true'::jsonb)
     or (kind = 'quiz' and (
       new.answer is null or new.answer not in ('0'::jsonb, '1'::jsonb, '2'::jsonb, '3'::jsonb)
     )) then
    raise exception 'Answer does not match exercise kind' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function openflow_internal.validate_practice_answer() from public, anon, authenticated;

create trigger validate_practice_answer
before insert or update on public.practice_answers
for each row execute function openflow_internal.validate_practice_answer();
