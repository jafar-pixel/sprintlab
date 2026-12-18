import unittest
from contextlib import contextmanager
from unittest.mock import Mock
from .orchestration import process_event


class OrchestrationTests(unittest.TestCase):
    def setUp(self):
        self.event = dict(id='event-1', kind='assessment.completed',
                          athlete='a', goal='g', context='SPR/start')
        self.tx = Mock()
        self.tx.claim.return_value = True
        self.tx.load_snapshot.return_value = dict(
            athlete='a', goal='g', context='SPR/start', revision='r1',
            readiness='ready', findings=[], cards=[])
        tx = self.tx

        class Repository:
            @contextmanager
            def transaction(self):
                yield tx
        self.repository = Repository()

    def test_draft_saved_before_completion(self):
        result = process_event(self.repository, self.event)
        self.assertFalse(result['deliverable'])
        self.assertIsNone(result['prescription'])
        self.tx.save_draft.assert_called_once_with(self.event, result)
        self.tx.complete.assert_called_once_with('event-1')
        calls = [c[0] for c in self.tx.method_calls]
        self.assertLess(calls.index('save_draft'), calls.index('complete'))

    def test_duplicate(self):
        self.tx.claim.return_value = False
        self.assertEqual(process_event(self.repository, self.event)['status'],
                         'already_processed')
        self.tx.load_snapshot.assert_not_called()

    def test_wrong_athlete(self):
        self.tx.load_snapshot.return_value['athlete'] = 'b'
        with self.assertRaises(ValueError):
            process_event(self.repository, self.event)
        self.tx.save_draft.assert_not_called()
        self.tx.complete.assert_not_called()

    def test_write_failure_not_completed(self):
        self.tx.save_draft.side_effect = RuntimeError('write failed')
        with self.assertRaises(RuntimeError):
            process_event(self.repository, self.event)
        self.tx.complete.assert_not_called()
