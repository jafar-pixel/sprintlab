import unittest
from . import CATALOG, VERSION
from .development_workflow import development_workflow


class WorkflowTests(unittest.TestCase):
    def run_workflow(self, approved=True, readiness='ready', trials=()):
        context = 'SPR/start'
        cap = max(CATALOG['requirements'][context],
                  key=CATALOG['requirements'][context].get)
        finding = dict(athlete='a', context=context, capability=cap,
                       status='supported', reviewer='coach', evidence='trial',
                       version=VERSION, conflict=False, kind='limiter', feasible=True)
        card = dict(capability=cap, context=context, rule_version=VERSION,
                    approved=approved, prerequisites_met=True, exercise_id='e',
                    card_version='1', reviewer='coach', approval_id='review')
        return development_workflow('a', readiness, 'speed', context,
                                    [finding], [card], trials)

    def test_approved_candidate(self):
        result = self.run_workflow()
        self.assertEqual(len(result['exercise_candidates']), 1)
        self.assertFalse(result['deliverable'])
        self.assertIsNone(result['prescription'])

    def test_unapproved_candidate(self):
        self.assertEqual(self.run_workflow(False)['exercise_candidates'], [])

    def test_readiness_blocks(self):
        self.assertEqual(self.run_workflow(readiness='defer')['exercise_candidates'], [])

    def test_cross_athlete_reassessment(self):
        with self.assertRaises(ValueError):
            self.run_workflow(trials=[dict(athlete='b')])
