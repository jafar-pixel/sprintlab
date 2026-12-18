# AIQ-The_Lab implementation record · 2026-12-15

**Release blocked.** The Supabase read-only preflight returned structure_ok true and G01 through G10 outstanding. No live writes, gate changes, feature activation, traffic switch, or tunnel changes. No athlete data was used in fixtures.

Source [jl-pulse PR 79](https://github.com/jafar-pixel/jl-pulse/pull/79), head `005388c7705f78ef0bc6b875e193c3b3461af31e`. The compiler extracts rule text, evidence guidance, capabilities and ordinal weights from that revision. All 15 frameworks remain draft. The runtime implements a subset. Catalog inclusion does not imply enforcement or scientific validation.

| Gate | Implemented and checked | Still required |
| --- | --- | --- |
| G01 | Offline PostgreSQL 17 in tmpfs, custom-format dump and restore into a second database. Checked counts, measurement precision, original locator and pending gates. Base reference and auth dependencies are minimal fixtures. | Obtain secure database backup access or managed export. Restore the production snapshot in isolation, reconcile manifests and separately verify original storage objects. The available service API key is insufficient for pg_dump. |
| G02 | Rehearsal-only serializable importer maps legacy IDs, retains full source rows from measurements, results and athlete-linked videos as private evidence. Two runs preserved two synthetic identities and three evidence records. No access or classifications inferred. | Reconcile real identities, consent, timestamps, all remaining historical sources, unlinked media, attempts and units. Video creation time is a provenance timestamp, not verified capture time. |
| G03 | RLS enabled on 33 tables. No direct client CRUD grants detected by readiness.sql. Offline adapter allowed assigned coach and denied cross-athlete, guardian, unverified and revoked access. HTTP tests use mocked verification. | Test real sessions, restricted DB role and policies, expiry, concurrency, all legacy routes and audit logging. Synthetic adapter used disposable DB owner. |
| G04 | 40 evidence guidelines. Four of 16 live draft protocols match explicit metric units. Descriptive sample SD, delta and uncertainty checks reject incompatible attempts. | Review 12 unresolved protocols, calibrate devices, validate repeatability and conditions on actual trials. |
| G05 | All 26 named drill proposals matched in 180 live library rows. Rehearsal imports draft versions, denies incomplete approval and records reasoned rejection. | Review 154 unmapped entries, confirm every proposal, verify original sources, task links, cues and safety. Exercise approval is offline only. Test positive approvals with authorized library reviewers. |
| G06 | Draft coach preview ranks supported evidence against 27 contexts × 40 capabilities, retains strengths and alternatives, and never emits prescriptions. Unknown readiness defers. | Validate all rules, persistent decision history, feasibility and conflict review, tolerance, configuration and delivery controls before any prescribing. |
| G07 | Ordered preview checks per-athlete plan, approval flags, work/rest, capacity, sprint order and time budget. Twelve synthetic athletes at capacity two fit six rotations. Overload and unsafe cases rejected. | Persist reservations, verify shared equipment, staffing, concurrent changes, fatigue and plan provenance. Greedy ordering may reject feasible schedules. |
| G08 | Fixed strict build errors in frontend typing, unused declarations and missing-client handling for calibration stations and grids. Existing layout and controls retained. Build passed with bundle-size warning. Frontend 231 passed, one skipped. Candidate backend 42 passed including five new tests. | Browser, phone, real footage, pose and sensor validation. Existing unit suite stubs ML. No athlete-facing UI activation. |
| G09 | Network-disabled candidate and disposable rollback image started with read-only pose weights. Checked health, homepage, video route registration and preview route presence then absence. Both live ports responded and tunnel remained up. | Full staging stack with restored data and restricted credentials, reverse proxy and rollback under load. Smoke uses an overlay on the local image, not a clean production build or traffic switch. |
| G10 | Read-only readiness.sql reports blocked. | Independent evidence review, all gates and explicit owner release approval. |

## Reproduce on the host

Run from repository root. Keep production environment files out of staging. The driver build needs package access. The test containers run offline. The scripts remove their disposable containers on exit.

```sh
python3 scripts/intelligence/compile.py
(cd frontend && npm run build && npm test)
docker build -t aiq-proven-review:driver - < scripts/intelligence/Driverfile
bash scripts/intelligence/stage.sh
bash scripts/intelligence/rehearse.sh
```

The first offline boot without model weights failed. The staging script now mounts only the model cache read-only. The rehearsal uses a test-only trust-authenticated database on an isolated network namespace. Never publish its ports. The import and review tools refuse databases other than proven_rehearsal. Do not point them at production.

The server registers the preview only when PROVEN_COACH_PREVIEW equals 1. It requires PROVEN_PUBLIC_KEY for server-side Supabase user verification and a restricted PROVEN_READ_DSN for private reads. No browser grants. The same-day readiness check using database date and the evidence metadata coach_review fields (reviewer, context, goal, capability, conflict, feasible) are provisional integration choices. No live writer is installed. Keep disabled pending review. The preview is read-only and returns draft output to verified assigned coaches only.

The changes also exclude local connector configuration, environment files and dumps from version control and Docker context. No deployment workflow or production compose changes.
