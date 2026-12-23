"""Background processing, independent of UI and transport.

Repository adapter must enforce athlete scope, transactional writes, durable
event deduplication and current evidence revision checks. No automatic dosing.
"""
from .development_workflow import development_workflow
from . import VERSION

EVENTS = frozenset({
    'assessment.completed', 'video.reviewed', 'sensor.reviewed',
    'athlete.updated', 'finding.reviewed', 'training.completed',
    'reassessment.completed',
})


def process_event(repository, event):
    """Process one durable event using server-loaded evidence.

    The adapter owns the transaction and must atomically persist the draft
    and mark the event complete. Exceptions leave the event retryable.
    """
    if event.get('kind') not in EVENTS:
        raise ValueError('unsupported event')
    if not all(event.get(k) for k in ('id', 'athlete', 'goal', 'context')):
        raise ValueError('incomplete event scope')
    with repository.transaction() as tx:
        # claim must lock the durable event and verify its stored scope.
        if not tx.claim(event):
            return {'status': 'already_processed'}
        snapshot = tx.load_snapshot(event['athlete'], event['goal'], event['context'])
        if any(snapshot.get(k) != event[k] for k in ('athlete', 'goal', 'context')):
            raise ValueError('snapshot scope mismatch')
        if not snapshot.get('revision'):
            raise ValueError('missing evidence revision')
        result = development_workflow(
            snapshot['athlete'], snapshot['readiness'], snapshot['goal'],
            snapshot['context'], snapshot['findings'], list(snapshot['cards']),
            snapshot.get('trials', ()),
        )
        result.update(event_id=event['id'], evidence_revision=snapshot['revision'],
                      rule_version=VERSION)
        tx.save_draft(event, result)
        tx.complete(event['id'])
        return result
