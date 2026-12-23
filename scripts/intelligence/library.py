"""Build a private review queue from a restored database. Never export media or user IDs."""
import json
from pathlib import Path

catalog = json.loads((Path(__file__).resolve().parents[2] / 'backend/intelligence/catalog.json').read_text())
# Unit-bearing legacy metrics only. Never substitute manual totals for gates.
units = {'heightCm': 'cm', 'distanceM': 'm', 'totalS': 's', 'stopDistanceM': 'm',
         'gate_total': 's', 'rsi': 'm/s', 'bestRsi': 'm/s'}


def import_drafts(db):
    if db.info.dbname != 'proven_rehearsal':
        raise ValueError('restored database required')
    with db.transaction():
        db.execute('set local search_path=pg_catalog,proven_athlete_v2')
        counts = dict(exercises=0, proposed=0, protocols=0, unresolved=0)
        for key, name, category, instructions, equipment, cues, digest in db.execute(
                'select id,name,category,instructions,equipment,cues,md5(coalesce(instructions,cue)) from public.exercise_library'):
            row = catalog['exercise_review'].get(name, {})
            if row.get('description_md5') != digest or row.get('context') != category:
                row = {}
            cap = row.get('primary') or None
            params = json.dumps(dict(equipment=equipment, cues=cues, category=category,
                                     proposed_primary=cap, proposed_secondary=row.get('secondary') or None,
                                     media_review=row.get('media_review'), needs_review=True))
            db.execute("""
                insert into exercise_versions(exercise_key,version,name,objective,prerequisites,
                                              instructions,parameters,source_locator)
                values(%s,1,%s,%s,'Review required',%s,%s,%s)
                on conflict(exercise_key,version) do nothing""",
                       (f'legacy/{key}', name, category or 'Review required',
                        instructions or 'Review required', params, f'exercise_library/{key}'))
            counts['exercises'] += 1
            counts['proposed'] += int(cap is not None)
        for key, version, name, setup, metrics in db.execute(
                'select test_key,version,name,setup,best_metric from public.proven_protocols'):
            if key in ('start10', 'fly20') and metrics and 'gate_total' in metrics:
                metrics = ['gate_total']
            if not setup or not metrics or len(metrics) != 1 or metrics[0] not in units:
                counts['unresolved'] += 1
                continue
            metric = metrics[0]
            db.execute("""
                insert into assessment_protocols(id,version,name,setup,metric,unit)
                values(%s,%s,%s,%s,%s,%s) on conflict(id,version) do nothing""",
                       (key, version, name, setup, metric, units[metric]))
            counts['protocols'] += 1
        return counts


def review(db, actor, athlete, card, approve, reason):
    """Offline rehearsal only. Actor must come from a verified session."""
    if db.info.dbname != 'proven_rehearsal' or type(approve) is not bool or not reason.strip():
        raise ValueError('invalid review')
    with db.transaction():
        db.execute('set local search_path=pg_catalog,proven_athlete_v2')
        row = db.execute("""
            select v.parameters,v.source_locator,v.prerequisites,v.instructions,v.objective,
                   exists(select from exercise_capability_links l where l.exercise_version_id=v.id
                          and l.role='primary' and trim(l.context)<>'')
            from exercise_versions v join athlete_access a on a.user_id=%s and a.athlete_id=%s
            join athletes t on t.id=a.athlete_id and t.active
            where v.id=%s and v.review_status='draft' and a.role='coach'
            and a.verified_at<=now() and a.revoked_at is null for update of a,v""",
                         (actor, athlete, card)).fetchone()
        if not row:
            raise PermissionError('unavailable')
        params, source, prerequisites, instructions, objective, mapped = row
        if approve and (not mapped or not source or not all(
                x.strip() and x != 'Review required' for x in (prerequisites, instructions, objective))
                or not all(params.get(k) for k in ('safety', 'equipment', 'cues', 'original_reference'))
                or params.get('cues_reviewed') is not True or params.get('source_verified') is not True):
            raise ValueError('incomplete card')
        db.execute("""update exercise_versions set review_status=%s,reviewed_by=%s,
            parameters=parameters||jsonb_build_object('review_reason',%s::text,
            'review_time',now(),'needs_review',false) where id=%s""",
                   ('approved' if approve else 'rejected', actor, reason, card))
