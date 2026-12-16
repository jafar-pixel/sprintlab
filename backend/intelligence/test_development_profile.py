import unittest
from . import VERSION
from .development_profile import build_profile


class DevelopmentProfileTests(unittest.TestCase):
    def finding(self, **changes):
        return dict(dict(athlete='synthetic-a', context='SPR/start',
                         capability='C01', status='supported', reviewer='coach',
                         evidence='trial-1', version=VERSION, conflict=False,
                         kind='limiter', feasible=True), **changes)

    def profile(self, findings):
        return build_profile('synthetic-a', 'ready', 'acceleration',
                             'SPR/start', findings)

    def test_missing_evidence_is_unassessed(self):
        p = self.profile([])
        self.assertEqual(len(p['capabilities']), 40)
        self.assertTrue(all(r['status'] == 'unassessed' for r in p['capabilities']))
        self.assertFalse(p['deliverable'])
        self.assertIsNone(p['prescription'])

    def test_supported_finding(self):
        p = self.profile([self.finding()])
        r = next(r for r in p['capabilities'] if r['capability'] == 'C01')
        self.assertEqual(r['status'], 'limiter')
        self.assertEqual(r['evidence'], ['trial-1'])

    def test_conflicting_kinds_block_development(self):
        p = self.profile([self.finding(), self.finding(kind='strength')])
        self.assertTrue(p['review_required'])
        self.assertEqual(p['decision']['action'], 'assess')

    def test_cross_athlete_rejected(self):
        with self.assertRaises(ValueError):
            self.profile([self.finding(athlete='synthetic-b')])

    def test_unreviewed_blocks_development(self):
        p = self.profile([self.finding(reviewer=None)])
        self.assertTrue(p['review_required'])
        self.assertEqual(p['decision']['action'], 'assess')
