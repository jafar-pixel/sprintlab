"""Read-only coach preview. No API accepts a client-supplied actor or findings."""
import logging
import os
import re
from uuid import UUID

import httpx
from fastapi import APIRouter, Header, HTTPException, Response

from . import CATALOG, evaluate
from .development_profile import build_profile

router = APIRouter(prefix='/api/proven/v1')
logger = logging.getLogger(__name__)


def auth_project():
    production = 'utocnrcyjyxugsszsyal'
    ref = os.getenv('PROVEN_STAGING_REF')
    if ref is None:
        return production
    if ref == production or not re.fullmatch('[a-z0-9]{20}', ref):
        raise HTTPException(503)
    from psycopg.conninfo import conninfo_to_dict
    conn = conninfo_to_dict(os.environ['PROVEN_READ_DSN'])
    host = conn.get('host', '')
    direct = host == f'db.{ref}.supabase.co' and conn.get('user') == 'preview_reader'
    pooled = (re.fullmatch(r'aws-\d+-[a-z0-9-]+\.pooler\.supabase\.com', host)
              and conn.get('user') == f'preview_reader.{ref}' and conn.get('port') == '5432')
    if (not (direct or pooled) or conn.get('sslmode') != 'verify-full'
            or 'hostaddr' in conn or 'service' in conn):
        raise HTTPException(503)
    return ref


def verify(token):
    response = httpx.get(f'https://{auth_project()}.supabase.co/auth/v1/user',
                         headers={'Authorization': token, 'apikey': os.environ['PROVEN_PUBLIC_KEY']},
                         timeout=5)
    if response.status_code in (401, 403):
        raise HTTPException(401)
    response.raise_for_status()
    return UUID(response.json()['id'])


def preview(actor, athlete, goal, context, *, full_profile=False):
    import psycopg
    with psycopg.connect(os.environ['PROVEN_READ_DSN'], connect_timeout=5) as db:
        db.execute('set transaction isolation level repeatable read, read only')
        db.execute("set local statement_timeout='3s'")
        db.execute('set local search_path=pg_catalog,proven_athlete_v2')
        if not db.execute("""
            select 1 from athletes where id=%s and active
            and can_access_athlete(%s,id,'coach')""", (athlete, actor)).fetchone():
            raise HTTPException(403)
        if not db.execute("""select 1 from athlete_goals g join performance_profiles p
            on p.athlete_id=g.athlete_id where g.athlete_id=%s and g.id=%s
            and g.status='approved' and p.identity_id||'/'||p.context_id=%s""",
                          (athlete, goal, context)).fetchone():
            raise HTTPException(404)
        ready = db.execute("""select readiness, reviewed_by, observed_at::date=current_date
            from readiness_records where athlete_id=%s and observed_at<=now()
            order by observed_at desc,created_at desc limit 1""", (athlete,)).fetchone()
        state = ready[0] if ready and ready[1] == actor and ready[2] else 'unknown'
        rows = db.execute("""
            with findings as (
              select athlete_id, capability_id, evidence_id, reviewed_by, status, rule_version, 'limiter' kind
              from limiter_findings where athlete_id=%s and context=%s
              union all
              select athlete_id, capability_id, evidence_id, reviewed_by, status, rule_version, 'strength'
              from strength_findings where athlete_id=%s and context=%s)
            select f.*, e.metadata->'coach_review' from findings f
            join evidence_sources e on e.athlete_id=f.athlete_id and e.id=f.evidence_id
            where f.status in ('supported','hypothesis')""",
                          (athlete, context, athlete, context)).fetchall()
        findings = []
        for a, c, e, r, s, v, k, review in rows:
            if (not isinstance(review, dict) or review.get('goal') != str(goal)
                    or review.get('context') != context or review.get('reviewer') != str(actor)
                    or r != actor or review.get('capability') != c):
                review = {}
            findings.append(dict(athlete=a, capability=c, evidence=e, reviewer=r, status=s,
                                 version=v, kind=k, context=context, conflict=review.get('conflict'),
                                 feasible=review.get('feasible')))
        if full_profile:
            return build_profile(athlete, state, goal, context, findings)
        return evaluate(athlete, state, goal, context, findings)


@router.get('/athletes/{athlete}/goals/{goal}/preview')
def get_preview(athlete: UUID, goal: UUID, context: str, response: Response,
                authorization: str = Header(default='')):
    response.headers['Cache-Control'] = 'private, no-store'
    if not authorization.startswith('Bearer ') or not authorization[7:].strip():
        raise HTTPException(401)
    try:
        actor = verify(authorization)
        if context not in CATALOG['requirements']:
            raise HTTPException(422)
        return preview(actor, athlete, goal, context)
    except HTTPException:
        raise
    except Exception:
        logger.warning('PROVEN preview unavailable')
        raise HTTPException(503) from None


@router.get('/staging-project', include_in_schema=False)
def staging_project():
    if not os.getenv('PROVEN_STAGING_REF'):
        raise HTTPException(404)
    return auth_project()


@router.get('/athletes/{athlete}/goals/{goal}/development-profile')
def get_development_profile(athlete: UUID, goal: UUID, context: str,
                            response: Response, authorization: str = Header(default='')):
    response.headers['Cache-Control'] = 'private, no-store'
    if not authorization.startswith('Bearer ') or not authorization[7:].strip():
        raise HTTPException(401)
    try:
        actor = verify(authorization)
        if context not in CATALOG['requirements']:
            raise HTTPException(422)
        return preview(actor, athlete, goal, context, full_profile=True)
    except HTTPException:
        raise
    except Exception:
        logger.warning('PROVEN development profile unavailable')
        raise HTTPException(503) from None
