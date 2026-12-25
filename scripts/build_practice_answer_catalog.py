"""Emit reviewed, privileged SQL to register the published exercise catalogue.

Run against the trusted repository checkout, never client-supplied content. The
SQL only adds IDs; changing the stored answer kind of an existing ID is rejected.
"""
from pathlib import Path
import json
import re

CONTENT = Path(__file__).resolve().parents[1] / "content"
TRACKS = {
    "dsa": ("DSA", "drill"),
    "aptitude": ("Aptitude", "quiz"),
    "cs-fundamentals": ("CS fundamentals", "quiz"),
}


def catalog_rows(content=CONTENT):
    rows = {}
    for folder, (track, kind) in TRACKS.items():
        paths = sorted((content / folder).glob("*/*.json"))
        if not paths:
            raise ValueError(f"Missing catalogue track: {folder}")
        for path in paths:
            record = json.loads(path.read_text(encoding="utf-8"))
            exercise_id = record["id"]
            if (
                not isinstance(exercise_id, str)
                or not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", exercise_id)
                or len(exercise_id) > 160
                or exercise_id == "constructor"
                or exercise_id != path.stem
                or record["track"] != track
                or exercise_id in rows
            ):
                raise ValueError(f"Invalid or duplicate exercise ID: {path}")
            if "referenceSql" in record:
                if (folder != "cs-fundamentals" or "options" in record or "answer" in record
                        or "code" in record or not isinstance(record["referenceSql"], str)
                        or not record["referenceSql"].strip()):
                    raise ValueError(f"Invalid SQL exercise: {path}")
                rows[exercise_id] = "drill"
                continue
            if kind == "drill":
                if not isinstance(record.get("code"), str) or not record["code"].strip():
                    raise ValueError(f"Invalid drill: {path}")
            elif "code" in record or not isinstance(record.get("options"), list) or len(record["options"]) != 4:
                raise ValueError(f"Invalid quiz: {path}")
            rows[exercise_id] = kind
    return sorted(rows.items())


def sql_values(rows):
    # Both ID and kind have already been constrained to a safe alphabet.
    return ",\n".join(f"  ('{exercise_id}', '{kind}')" for exercise_id, kind in rows)


def render_sync(rows):
    return f"""-- Generated from the trusted published content catalogue.
begin;
lock table openflow_internal.practice_answer_catalog in share row exclusive mode;
create temporary table practice_answer_catalog_sync (
  exercise_id text primary key,
  answer_kind text not null
) on commit drop;
insert into pg_temp.practice_answer_catalog_sync values
{sql_values(rows)};
do $$
begin
  if exists (
    select 1 from pg_temp.practice_answer_catalog_sync as incoming
    join openflow_internal.practice_answer_catalog as saved using (exercise_id)
    where incoming.answer_kind <> saved.answer_kind
  ) then
    raise exception 'Cannot change the answer kind of a published exercise ID';
  end if;
end $$;
insert into openflow_internal.practice_answer_catalog (exercise_id, answer_kind)
select exercise_id, answer_kind from pg_temp.practice_answer_catalog_sync
on conflict (exercise_id) do nothing;
commit;
"""


if __name__ == "__main__":
    print(render_sync(catalog_rows()), end="")
