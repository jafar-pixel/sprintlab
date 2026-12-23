from datetime import datetime, timedelta, timezone
from uuid import uuid4

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from intelligence import CATALOG, VERSION, compare, evaluate, schedule, api


def test_catalog():
    assert len(CATALOG['rules']) == 160
    assert len(CATALOG['proposed_links']) == 26
    assert len(CATALOG['requirements']) == 27
    assert {p['capability'] for p in CATALOG['protocols']} == CATALOG['capabilities'].keys()
    assert all(r.keys() == CATALOG['capabilities'].keys() for r in CATALOG['requirements'].values())


def test_reliability():
    t = dict(athlete='a', protocol='fly', version='1', metric='time', unit='s', conditions='indoor',
             device='gates', direction='lower', valid=True, time=datetime.now(timezone.utc), value=2)
    r = dict(t, time=t['time']+timedelta(days=1), value=1.75)
    result = compare([t, r])
    assert result['delta'] == -.25 and result['uncertainty_missing'] and result['review_required']
    assert result['sample_sd'] == pytest.approx(.25 / 2**.5)
    for field in ('athlete', 'unit', 'metric', 'protocol', 'version', 'conditions', 'device', 'direction'):
        with pytest.raises(ValueError):
            compare([t, dict(r, **{field: 'different'})])
    for change in [dict(valid=False), dict(uncertainty=-1), dict(value=float('nan')), dict(time=t['time'])]:
        with pytest.raises(ValueError):
            compare([t, dict(r, **change)])


def test_evidence():
    f = dict(athlete='a', context='SPR/start', capability='C06', evidence='e', reviewer='r',
             version=VERSION, status='supported', conflict=False, kind='limiter', feasible=True)
    def run(state='ready', **change):
        return evaluate('a', state, 'goal', 'SPR/start', [dict(f, **change)])
    assert run()['priorities'][0]['capability'] == 'C06'
    assert run()['prescription'] is None
    assert run('unknown')['action'] == 'defer'
    assert run('modify')['action'] == 'modify'
    for change in [dict(athlete='b'), dict(context='SPR/transition'), dict(evidence=None),
                   dict(status='hypothesis'), dict(conflict=True), dict(feasible=False), dict(version='old')]:
        assert run(**change)['action'] == 'assess'


def test_circuit():
    job = dict(station='track', phase='sprint', readiness='ready', work=20, rest=40,
               coach_approved=True, card_approved=True, prerequisites_met=True, within_tolerance=True)
    plans = {str(i): [dict(job, athlete=str(i), prescription=i+1)] for i in range(12)}
    def run(limit=12, seconds=420):
        return schedule(plans, {'track': 2}, limit, seconds, 60, 60)
    rotations = run()
    assert len(rotations) == 6 and all(len(r) == 2 for r in rotations)
    assert {a: p for r in rotations for a, p in r.items()} == {str(i): i+1 for i in range(12)}
    with pytest.raises(ValueError):
        run(11)
    with pytest.raises(ValueError):
        run(seconds=419)
    original = plans['0'][0]
    for change in [dict(athlete='1'), dict(coach_approved=False), dict(card_approved=False),
                   dict(readiness='modify'), dict(rest=41), dict(within_tolerance=False)]:
        plans['0'] = [dict(original, **change)]
        with pytest.raises(ValueError):
            run()
    plans['0'] = [dict(original, phase='circuit'), original]
    with pytest.raises(ValueError):
        run()


def test_route(monkeypatch):
    app = FastAPI()
    app.include_router(api.router)
    client = TestClient(app)
    actor, athlete, goal = uuid4(), uuid4(), uuid4()
    url = f'/api/proven/v1/athletes/{athlete}/goals/{goal}/preview?context=SPR/start'
    assert client.get(url).status_code == 401
    monkeypatch.setattr(api, 'verify', lambda token: actor)
    def check(user, target, requested, context):
        if (user, target, requested) != (actor, athlete, goal):
            raise HTTPException(403)
        return {'status': 'draft'}
    monkeypatch.setattr(api, 'preview', check)
    headers = {'Authorization': 'Bearer synthetic'}
    assert client.get(url, headers=headers).headers['cache-control'] == 'private, no-store'
    assert client.get(url.replace(str(athlete), str(uuid4())), headers=headers).status_code == 403
    monkeypatch.setattr(api, 'verify', lambda token: 1/0)
    assert client.get(url, headers=headers).status_code == 503
