"""Pure service layer; callers must load authorized records from the repository."""
from . import VERSION, compare
from .development_profile import build_profile


def development_workflow(athlete, readiness, goal, context, findings, cards, trials=()):
    profile = build_profile(athlete, readiness, goal, context, findings)
    cards = list(cards)
    candidates = []
    if profile['decision']['action'] == 'develop' and not profile['review_required']:
        for priority in profile['decision']['priorities']:
            for card in cards:
                if (card.get('capability') != priority['capability']
                        or card.get('context') != context
                        or card.get('rule_version') != VERSION
                        or card.get('approved') is not True
                        or card.get('prerequisites_met') is not True
                        or not all(card.get(k) for k in ('exercise_id', 'card_version',
                                                         'reviewer', 'approval_id'))):
                    continue
                candidates.append(dict(exercise_id=card['exercise_id'],
                                       card_version=card['card_version'],
                                       approval_id=card['approval_id'],
                                       capability=priority['capability'],
                                       evidence=priority['evidence']))
    trials = list(trials)
    if any(t.get('athlete') != athlete for t in trials):
        raise ValueError('reassessment outside athlete scope')
    reassessment = compare(trials) if trials else None
    return dict(profile=profile, exercise_candidates=candidates,
                reassessment=reassessment, prescription=None,
                status='draft', deliverable=False)
