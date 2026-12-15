"""Review-only workflows. No publishing, diagnostic or automatic dose decisions."""
import math
from statistics import mean, stdev

from . import compare, VERSION


def number(x):
    return type(x) in (float, int) and math.isfinite(x)


def calibration_errors(trials, calibration):
    """Evaluate reference drift and repeated observations against supplied limits."""
    if not trials or not calibration.get('reference') or not calibration.get('reviewer'):
        raise ValueError('missing reference or reviewer')
    checks = calibration['checks']
    limit = calibration['max_error']
    if (not number(limit) or limit < 0 or len(checks) < 2 or
            any(not number(x) for pair in checks for x in pair)):
        raise ValueError('invalid calibration')
    errors = [observed - reference for reference, observed in checks]
    if len({x for x, _ in checks}) < 2 or max(map(abs, errors)) > limit:
        raise ValueError('reference check failed')
    for t in trials:
        if (any(not calibration.get(k) or calibration[k] != t.get(k) for k in
                ('device', 'protocol', 'version', 'metric', 'unit', 'calibration_id'))
                or not calibration['checked_at'] <= t['time'] < calibration['expires_at']
                or not t.get('session') or t['session'] != trials[0]['session']):
            raise ValueError('calibration or session mismatch')
    return errors


def reliability(trials, calibration):
    errors = calibration_errors(trials, calibration)
    report = compare(trials)
    report.update(reference_bias=mean(errors), reference_sd=stdev(errors),
                  count=len(trials), calibration_id=calibration['calibration_id'],
                  meaningful_change=None)
    return report


def configure(decision, card, review, proposed):
    """Intersect versioned card limits with athlete-specific bounds. Return a draft only."""
    if (not card.get('kind') or not isinstance(card.get('limits'), dict)
            or not isinstance(review.get('limits'), dict) or not isinstance(proposed, dict)
            or decision.get('version') != VERSION or decision.get('action') != 'develop'
            or decision.get('status') != 'draft' or not review.get('coach')
            or not card.get('id') or not card.get('version') or not review.get('evidence')
            or not decision.get('athlete') or not decision.get('context') or not decision.get('goal')
            or any(decision[k] != review.get(k) for k in ('athlete', 'goal', 'context'))
            or card['id'] != review.get('card') or card['version'] != review.get('card_version')
            or card.get('context') != decision['context'] or card.get('status') != 'approved'
            or not card.get('reviewer') or not card.get('source') or review.get('readiness') != 'ready'
            or not all(review.get(k) is True for k in
                       ('assigned', 'prerequisites', 'current', 'symptom_free', 'quality_ok'))
            or not any(p['capability'] == card.get('capability') and review['evidence'] in p['evidence']
                       for p in decision['priorities'])):
        raise ValueError('review or provenance missing')
    allowed = {'load_kg', 'speed_m_s', 'reps', 'duration_s', 'rest_s', 'distance_m',
               'height_m', 'spacing_m', 'complexity_level'}
    if (not proposed or not proposed.keys() <= allowed or proposed.keys() != card['limits'].keys()
            or proposed.keys() != review['limits'].keys() or 'rest_s' not in proposed
            or not {'reps', 'duration_s'} & proposed.keys()):
        raise ValueError('incomplete configuration')
    if card['kind'] == 'wickets' or 'spacing_m' in proposed:
        if (not {'spacing_m', 'speed_m_s'} <= proposed.keys()
                or review.get('execution_verified') is not True
                or not number(review.get('natural_spacing_m'))
                or not number(proposed['spacing_m']) or proposed['spacing_m'] > review['natural_spacing_m']):
            raise ValueError('unverified spacing')
    for key, value in proposed.items():
        if (not number(value) or value < 0 or (value == 0 and key != 'load_kg')
                or (key in ('reps', 'complexity_level') and type(value) is not int)):
            raise ValueError('invalid dose')
        for bounds in (card['limits'], review['limits']):
            lo, hi = bounds[key]
            if not number(lo) or not number(hi) or not 0 <= lo <= value <= hi:
                raise ValueError('outside reviewed range')
    return dict(status='draft', deliverable=False, configuration=dict(proposed), version=VERSION,
                athlete=decision['athlete'], goal=decision['goal'], context=decision['context'],
                card=card['id'], card_version=card['version'], evidence=review['evidence'],
                coach=review['coach'])


def paired_reliability(pairs, calibrations):
    """Describe paired repeat tests across independent athletes without inferring transfer."""
    from math import sqrt
    if len(pairs) < 2:
        raise ValueError('at least two paired observations required')
    seen, changes = set(), []
    first = pairs[0][0]
    for baseline, retest in pairs:
        if (baseline['athlete'] in seen or baseline['session'] == retest['session']
                or any(first[k] != baseline[k] for k in
                       ('protocol', 'version', 'metric', 'unit', 'device', 'conditions', 'direction'))):
            raise ValueError('dependent or incompatible observations')
        seen.add(baseline['athlete'])
        for trial in (baseline, retest):
            calibration = calibrations.get(trial.get('calibration_id'))
            if not calibration or trial.get('uncertainty') is None:
                raise ValueError('missing calibration or uncertainty')
            calibration_errors([trial], calibration)
        changes.append(compare([baseline, retest])['delta'])
    return dict(pairs=len(changes), bias=mean(changes), typical_error=stdev(changes)/sqrt(2),
                unit=first['unit'], review_required=True, meaningful_change=None)
