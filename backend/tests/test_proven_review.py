from datetime import datetime, timezone, timedelta

import pytest

from intelligence import CATALOG, VERSION, evaluate, schedule
from intelligence.review import reliability, configure


def test_inventory():
    rows = CATALOG['exercise_review']
    assert len(rows) == 180
    assert sum(bool(r['primary']) for r in rows.values()) == 177
    assert all(r['primary'] != 'C11' and r['primary'] != r['secondary']
               for r in rows.values() if r['primary'])
    assert not rows['PROVEN | Track / Field Footage — Review']['primary']


def test_calibration():
    now = datetime.now(timezone.utc)
    keys = dict(device='A', protocol='cmj', version='1.0', metric='heightCm', unit='cm', calibration_id='k')
    cal = dict(keys, reference='fixture', reviewer='test', checks=[(0, 0), (10, 10.1)],
               max_error=.2, checked_at=now, expires_at=now+timedelta(hours=1))
    trials = [dict(keys, time=now+timedelta(minutes=i), value=x, valid=True, athlete='A',
                   conditions='fixed', direction='higher', session='S') for i, x in enumerate([10, 11, 12])]
    report = reliability(trials, cal)
    assert report['sample_sd'] == 1 and report['uncertainty_missing'] and report['meaningful_change'] is None
    for change in [dict(expires_at=now), dict(device='B'), dict(max_error=.01),
                   dict(checks=[(0, 0), (0, 0)]), dict(reviewer=None)]:
        with pytest.raises(ValueError):
            reliability(trials, dict(cal, **change))


def test_individual_limits():
    finding = dict(athlete='A', context='SPR/start', capability='C06', evidence='E', reviewer='R',
                   version=VERSION, status='supported', conflict=False, kind='limiter', feasible=True)
    decision = evaluate('A', 'ready', 'G', 'SPR/start', [finding])
    limits = dict(reps=(1, 4), rest_s=(60, 240), spacing_m=(1, 2), speed_m_s=(2, 6))
    card = dict(limits=limits, kind='wickets', capability='C06', status='approved', id='C',
                reviewer='R', source='fixture', version=2, context='SPR/start')
    review = dict(coach='R', athlete='A', goal='G', context='SPR/start', card='C', card_version=2,
                  evidence='E', assigned=True, prerequisites=True, current=True, symptom_free=True,
                  quality_ok=True, readiness='ready', limits=dict(limits, reps=(1, 2)), natural_spacing_m=1.5,
                  execution_verified=True)
    dose = dict(reps=2, rest_s=90, spacing_m=1.4, speed_m_s=4)
    assert configure(decision, card, review, dose)['deliverable'] is False
    for change in [dict(reps=3), dict(rest_s=30), dict(spacing_m=1.6), dict(reps=True),
                   dict(speed_m_s=float('nan')), dict(extra=1)]:
        with pytest.raises(ValueError):
            configure(decision, card, review, dict(dose, **change))
    for change in [dict(athlete='B'), dict(current=False), dict(symptom_free=False),
                   dict(readiness='modify'), dict(card_version=1), dict(assigned=False)]:
        with pytest.raises(ValueError):
            configure(decision, card, dict(review, **change), dose)
    with pytest.raises(ValueError):
        configure(decision, dict(card, status='draft'), review, dose)


def test_mixed_session():
    def job(a, station, phase):
        return dict(athlete=a, station=station, phase=phase, prescription=a+station,
                    readiness='ready', coach_approved=True, card_approved=True,
                    prerequisites_met=True, within_tolerance=True, work=15, rest=45 if a=='A' else 75,
                    resources={'coach': 1, 'gate' if phase=='sprint' else 'band': 1})
    plans = {'A': [job('A','lane','sprint'),job('A','hips','circuit')],
             'B': [job('B','lane','sprint'),job('B','ankle','circuit')],
             'C': [job('C','hips','circuit')]}
    def run(coaches):
        return schedule(plans, {'lane': 2, 'hips': 2, 'ankle': 1}, 3, 390, 90, 120,
                        resources={'coach': coaches, 'gate': 1, 'band': 1})
    assert run(2) == [{'A':'Alane','C':'Chips'}, {'A':'Ahips','B':'Blane'}, {'B':'Bankle'}]
    with pytest.raises(ValueError):
        run(1)
    plans['B'][1]['readiness'] = 'defer'
    with pytest.raises(ValueError):
        run(2)


def test_projected_pose_missing_and_degenerate():
    from intelligence.pose import knee_angle
    frame = [0.] * (133*6)
    assert knee_angle(frame, 'left', 100, 100, .3) is None
    for j, point in zip((11,13,15), [(20,10),(20,30),(40,30)]):
        frame[3*j:3*j+3] = [*point, .9]
    assert knee_angle(frame, 'left', 100, 100, .3) == 90
    for point in [[20,30,.9], [40,30,.2], [float('nan'),30,.8], [100,30,.8]]:
        frame[45:48] = point
        assert knee_angle(frame, 'left', 100, 100, .3) is None


def test_paired_error():
    from intelligence.review import paired_reliability
    now = datetime.now(timezone.utc)
    keys = dict(device='D', protocol='timing', version='1', metric='gate_total', unit='s', calibration_id='k')
    cal = dict(keys, reference='demo', reviewer='reviewer', checks=[(0,0), (1,1)], max_error=.01,
               checked_at=now, expires_at=now+timedelta(days=3))
    pairs = []
    for athlete, delta in [('one', .125), ('two', -.125)]:
        t = dict(keys, athlete=athlete, session='baseline', time=now, direction='lower', value=2,
                 valid=True, uncertainty=.01, conditions='controlled')
        pairs.append((t, dict(t, session='retest', time=now+timedelta(days=1), value=2+delta)))
    report = paired_reliability(pairs, {'k': cal})
    assert report['bias'] == 0 and report['typical_error'] == pytest.approx(.125)
    for invalid in [[pairs[0]]*2, pairs[:1]]:
        with pytest.raises(ValueError):
            paired_reliability(invalid, {'k': cal})
    pairs[1][1]['uncertainty'] = None
    with pytest.raises(ValueError):
        paired_reliability(pairs, {'k': cal})


def test_every_performance_context():
    for context, weights in CATALOG['requirements'].items():
        findings = [dict(athlete='fixture', context=context, capability=cap, evidence=cap,
                         reviewer='R', version=VERSION, status='supported', conflict=False,
                         kind='limiter', feasible=True) for cap in weights]
        draft = evaluate('fixture', 'ready', 'goal', context, findings)
        ranked = sorted((c for c in weights if weights[c]), key=lambda c: (-weights[c], c))
        assert [p['capability'] for p in draft['priorities']] == ranked[:3]
        assert draft['prescription'] is None
        findings[-1]['conflict'] = True
        assert evaluate('fixture','ready','goal',context,findings)['action'] == 'assess'


def test_staging_identity_binding(monkeypatch):
    from intelligence.api import auth_project, HTTPException
    ref = 'abcdefghijklmnopqrst'
    monkeypatch.setenv('PROVEN_STAGING_REF', ref)
    dsn = f'host=db.{ref}.supabase.co user=preview_reader sslmode=verify-full'
    monkeypatch.setenv('PROVEN_READ_DSN', dsn)
    assert auth_project() == ref
    for unsafe in [dsn.replace(ref, 'utocnrcyjyxugsszsyal'), dsn.replace('verify-full','require'),
                   dsn+' hostaddr=127.0.0.1', dsn.replace('preview_reader','postgres')]:
        monkeypatch.setenv('PROVEN_READ_DSN', unsafe)
        with pytest.raises(HTTPException):
            auth_project()
    monkeypatch.setenv('PROVEN_READ_DSN', f'host=aws-0-us-west-1.pooler.supabase.com port=5432 user=preview_reader.{ref} sslmode=verify-full')
    assert auth_project() == ref


def test_device_marker_disabled_by_default(monkeypatch):
    from intelligence.api import staging_project, HTTPException
    monkeypatch.delenv('PROVEN_STAGING_REF', raising=False)
    with pytest.raises(HTTPException) as exc:
        staging_project()
    assert exc.value.status_code == 404
    monkeypatch.setenv('PROVEN_STAGING_REF', 'utocnrcyjyxugsszsyal')
    with pytest.raises(HTTPException) as exc:
        staging_project()
    assert exc.value.status_code == 503
