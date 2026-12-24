# Trusted practice-answer validation

The public, versioned JSON content bank is the source of exercise IDs and
answer kinds. The web client treats DSA completions as JSON boolean `true`
and the four-option aptitude/CS quizzes as JSON integers 0–3. The database now
enforces the same distinction on INSERT, UPDATE and upsert (including calls
from `record_practice_quiz`), rather than relying on client-side filtering.

## Deploy

Use the existing migrations in order. After
`202612200001_practice_reviews.sql`, apply
`202612240001_practice_answer_validation.sql` to seed the existing catalogue
in a private schema and enable the validation trigger. This is additive: no
answer rows are changed or removed, and the owner-only RLS policy, grants
and existing CHECK constraints remain unchanged.

For every later content deployment, generate the registry update from the
**trusted repository revision being deployed** (no manually edited lists):

```sh
python3 scripts/build_practice_answer_catalog.py > practice-answer-catalog.sql
```

Review the generated SQL, then apply as the database administrator before
deploying the matching web build (SQL editor or `psql -X -v ON_ERROR_STOP=1 -f
practice-answer-catalog.sql` against the operator-selected test database
first). The script is deterministic and transactional; rerunning is safe.
Published IDs and their answer kinds are immutable. A changed kind aborts
the transaction rather than silently breaking old clients. IDs are retained
to preserve old clients and progress; adding an exercise requires no change
to the historical migration. A new exercise unavailable in the registry is
rejected until the trusted sync runs. Browser credentials cannot modify the
registry.

Rows written before the migration, including invalid historical rows, are
left intact. Valid rows can still be updated, legacy invalid rows can be
deleted or corrected, and new writes of invalid values are rejected with
SQLSTATE 23514. The client already filters unexpected legacy answers.
This validates ID and type, not correctness of a learner's self-reported
drill completion or the quiz review's `p_correct` flag.

## Verify and roll back

The database workflow creates a disposable PostgreSQL database and a
test-only signed-JWT PostgREST API. It exercises the migration inside a
rolled-back transaction before applying it, runs the catalog sync twice,
exercises existing achievement/review tests, and checks invalid direct
POST/PATCH/upsert and RPC requests, valid writes, guest denial, and owner
isolation. No real account, production credentials, or production data is
needed. Run the same steps from `.github/workflows/achievement-db.yml` on an
isolated test service; never point the HTTP test at a production endpoint.

For rollback, disable the new protection by removing only its trigger
and function, leaving both the answers and registry intact:

```sql
begin;
drop trigger if exists validate_practice_answer on public.practice_answers;
drop function if exists openflow_internal.validate_practice_answer();
commit;
```

The pre-existing RLS and CHECK still apply. Keep the registry until a
reviewed forward migration reinstates the validator; this rollback does not
remove any saved progress.
