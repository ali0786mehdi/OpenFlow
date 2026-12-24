"""Exercise generated catalogue sync SQL on the disposable CI database.

Run as the database administrator only after seeding the catalogue. This test
commits synthetic rows and must not be run against a deployed database.
"""
import json
import subprocess

from scripts.build_practice_answer_catalog import catalog_rows, render_sync


NEW_ID = "ci-catalog-additive-fixture"
REJECTED_ID = "ci-catalog-rejected-fixture"


def psql(sql):
    return subprocess.run(
        ["psql", "-X", "-v", "ON_ERROR_STOP=1", "-Atq"],
        input=sql,
        capture_output=True,
        text=True,
        timeout=30,
        check=False,
    )


def run(sql):
    result = psql(sql)
    if result.returncode:
        raise AssertionError(f"Unexpected database error: {result.stderr}")
    return result.stdout


def snapshot():
    return json.loads(run("""
        select coalesce(jsonb_object_agg(exercise_id, answer_kind), '{}'::jsonb)
        from openflow_internal.practice_answer_catalog;
    """))


def require(condition, message):
    if not condition:
        raise AssertionError(message)


def main():
    rows = catalog_rows()
    before = snapshot()
    require(all(before.get(exercise_id) == kind for exercise_id, kind in rows),
            "Expected database catalogue to be seeded with current content")
    require(NEW_ID not in before and REJECTED_ID not in before,
            "Fixture IDs already exist; use a fresh disposable database")
    omitted_id, original_kind = rows[0]

    # Simulate the next content revision: one new drill, one retired ID absent
    # from the incoming catalogue. The sync must preserve every earlier row.
    additive = [(exercise_id, kind) for exercise_id, kind in rows if exercise_id != omitted_id]
    additive.append((NEW_ID, "drill"))
    run(render_sync(sorted(additive)))
    expected = {**before, NEW_ID: "drill"}
    require(snapshot() == expected, "Additive sync changed existing rows or failed to insert the new ID")
    run(render_sync(sorted(additive)))
    require(snapshot() == expected, "Repeated additive sync changed the catalogue")

    # A kind change is invalid, even when that same release adds another ID.
    # Running the generated SQL in a separate psql process exercises its real
    # transaction boundary and ON_ERROR_STOP behavior, not only its SQL text.
    changed_kind = "quiz" if original_kind == "drill" else "drill"
    conflicting = [(exercise_id, changed_kind if exercise_id == omitted_id else kind)
                   for exercise_id, kind in rows]
    conflicting.append((REJECTED_ID, "quiz"))
    result = psql(render_sync(sorted(conflicting)))
    require(result.returncode != 0, "Changing a published answer kind unexpectedly succeeded")
    require("Cannot change the answer kind of a published exercise ID" in result.stderr,
            f"Expected kind-change rejection, got: {result.stderr}")
    require(snapshot() == expected, "Rejected sync changed committed rows or inserted the new ID")
    print("PASS: additive sync, retained IDs, repeatability and atomic kind-change rejection")


if __name__ == "__main__":
    main()
