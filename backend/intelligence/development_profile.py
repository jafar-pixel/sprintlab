"""Read-only profile assembly from authorized, reviewed repository records."""
from . import CATALOG, VERSION, evaluate


def build_profile(athlete, readiness, goal, context, findings):
    """No inference from missing evidence; no prescription or persistence."""
    if not athlete or not goal or context not in CATALOG['requirements']:
        raise ValueError('invalid profile scope')
    findings = list(findings)
    weights = CATALOG['requirements'][context]
    rows = {cap: dict(capability=cap, relevance=weight, status='unassessed',
                      evidence=[], kinds=[]) for cap, weight in weights.items()}
    seen = set()
    blocked = False
    for f in findings:
        if f.get('athlete') != athlete or f.get('context') != context:
            raise ValueError('finding outside profile scope')
        cap = f.get('capability')
        if cap not in rows:
            raise ValueError('unknown capability')
        row = rows[cap]
        evidence = f.get('evidence')
        kind = f.get('kind')
        if (f.get('status') != 'supported' or not f.get('reviewer')
                or not evidence or f.get('version') != VERSION
                or f.get('conflict') is not False
                or kind not in ('strength', 'limiter')):
            row['status'] = 'review_required'
            blocked = True
            continue
        if evidence not in row['evidence']:
            row['evidence'].append(evidence)
        if kind not in row['kinds']:
            row['kinds'].append(kind)
        if row['status'] != 'review_required':
            row['status'] = kind if len(row['kinds']) == 1 else 'review_required'
        if row['status'] == 'review_required':
            blocked = True
    decision = evaluate(athlete, readiness, goal, context, [] if blocked else findings)
    return dict(athlete=athlete, goal=goal, context=context, version=VERSION,
                status='draft', capabilities=list(rows.values()),
                review_required=blocked or decision['action'] != 'develop',
                decision=decision, prescription=None, deliverable=False)
