"""Check that the historical seed and deployment SQL derive from the content."""
import json
from pathlib import Path
import re
import shutil
import tempfile
import unittest

from scripts.build_practice_answer_catalog import CONTENT, catalog_rows, render_sync

ROOT = CONTENT.parent
MIGRATION = ROOT / "supabase/migrations/202612240001_practice_answer_validation.sql"


class PracticeAnswerCatalogTest(unittest.TestCase):
    def test_sql_progress_uses_boolean_drill_answers(self):
        rows = dict(catalog_rows())
        self.assertEqual(rows["sql-empty-workshops"], "drill")
        self.assertEqual(rows["sql-lab-scores"], "drill")
        self.assertEqual(rows["sql-join"], "quiz")

    def test_seed_ids_are_retained_with_same_kind(self):
        current = dict(catalog_rows())
        seed = re.findall(r"^  \('([a-z0-9-]+)', '(drill|quiz)'\)[,;]$", MIGRATION.read_text(), re.M)
        self.assertTrue(seed)
        self.assertEqual(len(seed), len(dict(seed)))
        self.assertTrue(all(current.get(id) == kind for id, kind in seed))

    def test_sync_has_every_current_id_and_is_deterministic(self):
        rows = catalog_rows()
        sql = render_sync(rows)
        self.assertEqual(sql, render_sync(catalog_rows()))
        self.assertEqual(re.findall(r"^  \('([a-z0-9-]+)', '(drill|quiz)'\)[,;]$", sql, re.M), rows)
        self.assertIn("on conflict (exercise_id) do nothing", sql)
        self.assertIn("incoming.answer_kind <> saved.answer_kind", sql)

    def test_new_exercise_needs_no_shared_file_edit(self):
        with tempfile.TemporaryDirectory() as tmp:
            content = Path(tmp) / "content"
            shutil.copytree(CONTENT, content)
            sample = next((content / "dsa").glob("*/*.json"))
            record = json.loads(sample.read_text())
            record["id"] = "new-test-drill"
            sample.with_name("new-test-drill.json").write_text(json.dumps(record))
            self.assertIn(("new-test-drill", "drill"), catalog_rows(content))
            self.assertIn("('new-test-drill', 'drill')", render_sync(catalog_rows(content)))

    def test_bad_id_fails_closed(self):
        with tempfile.TemporaryDirectory() as tmp:
            content = Path(tmp) / "content"
            shutil.copytree(CONTENT, content)
            sample = next((content / "dsa").glob("*/*.json"))
            altered = json.loads(sample.read_text())
            altered["id"] = "bad'quote"
            sample.write_text(json.dumps(altered))
            with self.assertRaises(ValueError):
                catalog_rows(content)

    def test_duplicate_id_fails_closed(self):
        with tempfile.TemporaryDirectory() as tmp:
            content = Path(tmp) / "content"
            shutil.copytree(CONTENT, content)
            sample = next((content / "dsa").glob("*/*.json"))
            destination = content / "dsa" / "duplicate-fixture"
            destination.mkdir()
            shutil.copy(sample, destination / sample.name)
            with self.assertRaises(ValueError):
                catalog_rows(content)


if __name__ == "__main__":
    unittest.main()
