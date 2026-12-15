"""Server-side, draft-only PROVEN decision support."""
import json
import math
from collections import Counter
from pathlib import Path
from statistics import stdev

CATALOG = json.loads(Path(__file__).with_name('catalog.json').read_text())
VERSION = CATALOG['version']


def compare(trials):
    """Descriptive repeatability only. Never infer significance or causality."""
    keys = ('athlete', 'protocol', 'version', 'metric', 'unit', 'conditions', 'device', 'direction')
    if len(trials) < 2 or trials[0].get('direction') not in ('higher', 'lower'):
        raise ValueError('incomplete series')
    for i, trial in enumerate(trials):
        if trial.get('valid') is not True or any(
                not trial.get(k) or trial[k] != trials[0][k] for k in keys):
            raise ValueError('incompatible attempts')
        if not trial['time'].tzinfo or (i and trial['time'] <= trials[i-1]['time']):
            raise ValueError('invalid chronology')
        for key in ('value', 'uncertainty'):
            x = trial.get(key)
            if key == 'uncertainty' and x is None:
                continue
            if type(x) not in (int, float) or not math.isfinite(x) or (key == 'uncertainty' and x < 0):
                raise ValueError(key)
    values = [t['value'] for t in trials]
    return dict(delta=values[-1]-values[0], sample_sd=stdev(values), unit=trials[0]['unit'],
                direction=trials[0]['direction'], review_required=True,
                uncertainty_missing=any(t.get('uncertainty') is None for t in trials))


def evaluate(athlete, readiness, goal, context, findings):
    """Inputs come from the authorized repository, never from request JSON."""
    result = dict(athlete=athlete, goal=goal, context=context, version=VERSION, status='draft', prescription=None, priorities=[], preserve=[])
    def stop(action, rule):
        return dict(result, action=action, rule=rule, rationale=CATALOG['rules'][rule][1])

    if readiness != 'ready':
        return stop('modify' if readiness == 'modify' else 'defer', 'DEC01')
    weights = CATALOG['requirements'].get(context)
    if not athlete or not goal or not weights:
        return stop('assess', 'DEC02')
    candidates = {}
    for finding in findings:
        cap = finding['capability']
        if (finding['athlete'] != athlete or finding['context'] != context or cap not in weights
                or finding['status'] != 'supported' or not finding.get('reviewer')
                or not finding.get('evidence') or finding.get('version') != VERSION
                or finding.get('conflict') is not False):
            return stop('assess', 'DEC04')
        if finding['kind'] == 'strength':
            result['preserve'].append(cap)
        elif finding['kind'] == 'limiter':
            if weights[cap] and finding.get('feasible') is True:
                candidates.setdefault(cap, []).append(finding['evidence'])
        else:
            return stop('assess', 'DEC04')
    if not candidates:
        return stop('assess', 'DEC04')
    ranked = sorted(candidates, key=lambda cap: (-weights[cap], cap))
    result['priorities'] = [dict(capability=c, relevance=weights[c], evidence=candidates[c])
                            for c in ranked[:3]]
    result['alternatives'] = ranked[3:]
    return stop('develop', 'DEC07')


def schedule(plans, capacities, limit, seconds, slot, overhead, *, resources=None):
    """Preview ordered, individually reviewed work. Each slot includes rest and transfer."""
    def positive(n):
        return type(n) is int and n > 0

    if not all(map(positive, [limit, seconds, slot, overhead, *capacities.values()])) or not 0 < len(plans) <= limit:
        raise ValueError('invalid capacity')
    resources = {} if resources is None else resources
    if not all(map(positive, resources.values())):
        raise ValueError('invalid shared resource capacity')
    pending = {}
    for athlete, jobs in plans.items():
        if not athlete or not jobs:
            raise ValueError('missing plan')
        circuit = False
        for j in jobs:
            if (j['athlete'] != athlete or j['station'] not in capacities
                    or j['phase'] not in ('sprint', 'circuit') or (circuit and j['phase'] == 'sprint')
                    or not j['prescription'] or j['readiness'] != 'ready'
                    or not all(j.get(k) is True for k in ('coach_approved', 'card_approved',
                                                         'prerequisites_met', 'within_tolerance'))
                    or not positive(j['work']) or not positive(j['rest']) or j['work'] + j['rest'] > slot):
                raise ValueError('unapproved or incompatible assignment')
            for resource, demand in j.get('resources', {}).items():
                if not positive(demand) or demand > resources.get(resource, 0):
                    raise ValueError('insufficient equipment or supervision')
            circuit = j['phase'] == 'circuit'
        pending[athlete] = list(jobs)
    rotations = []
    while any(pending.values()):
        if overhead + (len(rotations)+1)*slot > seconds:
            raise ValueError('session time exceeded')
        used = Counter()
        reserved = Counter()
        rotation = {}
        for athlete, jobs in pending.items():
            if not jobs:
                continue
            needed = jobs[0].get('resources', {})
            if (used[jobs[0]['station']] < capacities[jobs[0]['station']]
                    and all(reserved[k] + n <= resources[k] for k, n in needed.items())):
                reserved.update(needed)
                job = jobs.pop(0)
                used[job['station']] += 1
                rotation[athlete] = job['prescription']
        rotations.append(rotation)
    return rotations
