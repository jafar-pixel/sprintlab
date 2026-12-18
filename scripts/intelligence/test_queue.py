"""Local worksheet validation without connecting to a database."""
import csv
import tempfile
import unittest
from pathlib import Path

import coach_queue as queue


class TestWorksheet(unittest.TestCase):
    def test_review(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'review.csv'
            queue.export(path)
            with path.open() as file:
                rows = list(csv.DictReader(file))
            self.assertEqual(len(rows), 180)
            self.assertTrue(all(not r['primary'] for r in rows[:3]))

            def validate():
                with path.open('w', newline='') as file:
                    writer = csv.DictWriter(file, fieldnames=queue.fields+queue.review)
                    writer.writeheader()
                    writer.writerows(rows)
                return queue.check(path)

            rows[0].update(disposition='submit', proposed_primary='C01', task_context='fixture',
                           start_seconds='1', end_seconds='2', rationale='fixture')
            self.assertEqual(validate()['submit'], 1)
            for field, value in [('end_seconds','0'), ('proposed_primary','C99'),
                                 ('disposition','approved'), ('description_md5','changed')]:
                before = rows[0][field]
                rows[0][field] = value
                with self.assertRaises(ValueError):
                    validate()
                rows[0][field] = before


if __name__ == '__main__':
    unittest.main()
