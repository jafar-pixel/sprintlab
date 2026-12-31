# PROVEN Training Intelligence Database — v1
MEASURE. TRAIN. PROVE.

## Deliverables
- PROVEN_Training_Intelligence.sql — combined portable PostgreSQL-compatible schema and seed. Creates 27 tables, 4 views and supporting indexes. Contains all data in the CSVs.
- PROVEN_Training_Intelligence.sqlite3 — the populated and validated local database.
- schema.sql + seed.sql — separate import alternative; do not run these in addition to the combined file.
- csv/ — 27 import-ready source tables (header included).
- example_queries.sql — read-only sample Coach Command Center queries.
- DATA_DICTIONARY.md — relationships, fields and interpretation.
- validation.json — machine-check results.
- build.py — deterministic seed generator; does not require third-party packages.

## Import into PostgreSQL (a NEW empty dedicated database)
The SQL uses portable standard types and foreign keys; no destructive DROP or TRUNCATE operations. It has been executed successfully in SQLite. This environment has no PostgreSQL server, so test in a fresh PostgreSQL staging database before production.

Example from a machine with a correctly configured PostgreSQL client:
```sh
createdb proven_training_intelligence
psql -X -v ON_ERROR_STOP=1 -d proven_training_intelligence -f PROVEN_Training_Intelligence.sql
psql -X -v ON_ERROR_STOP=1 -d proven_training_intelligence -f example_queries.sql
```
The SQL creates tables in the connection's current schema; use a dedicated empty database or a new schema with appropriate search_path. Do not run against the existing PROVEN production database without migrating and reviewing naming/ID conflicts. No credentials or environment-specific settings are included.

## Inspect the populated SQLite file
Open PROVEN_Training_Intelligence.sqlite3 in a compatible local SQL database browser or Python:
```python
import sqlite3
with sqlite3.connect("PROVEN_Training_Intelligence.sqlite3") as db:
    db.execute("PRAGMA foreign_keys=ON")
    print(db.execute("SELECT sport, sport_role, training_domain, priority FROM v_sport_training_matrix WHERE sport = 'American Football' ORDER BY sport_role, priority DESC").fetchall())
```

## Scope and evidence
This is a populated training knowledge database, not a live deployed application or a new research trial. It reconstructs the two saved PROVEN research reports using their available narrative and selected rechecked external sources. The originals' attached spreadsheets/SQL were not available in the current Library. Some sources are historical coaching-practice references supplied by the user; those are labeled accordingly. Practitioner registry entries marked attribution pending are not verified claims of authorship or efficacy.

The four evidence labels indicate *source or record type*, not formal risk-of-bias assessment or clinical certainty. A = synthesis or consensus; B = primary/contextual study or narrative synthesis; C = coaching practice; D = editable PROVEN heuristic/default. All individual exercise programming and rule mappings are D even where their broad training principle has stronger evidence. The program templates are modular, illustrative alternatives (not concurrent workloads). Do not combine complete programs automatically or apply elite ranges to children. A coach must confirm appropriate movement competency, maturation and health context, sport practice and previous loading. Advanced efforts and drop jumps are not prescribed for youth foundation. No rigid age, jump height, asymmetry or injury-prediction threshold is asserted. Do not use source studies as a substitute for medical clearance.

Exercise muscle roles are qualitative anatomical classifications for the PROVEN color legend, not EMG amplitudes or fixed percentages. Actual recruitment varies with technique, load and athlete. Demand priority (3 primary, 2 support, 1 optional) is an editorial retrieval aid, not a validated numerical demand score.

Adult templates emphasize exercise and physical function, not localized fat loss or weight-focused targets. Starting aerobic sessions can be below WHO guidance; progressively accumulate comfortable activity toward 150–300 min moderate weekly or equivalent vigorous activity when appropriate. Include regular strengthening; encourage adaptation for capacity, symptoms and clinician guidance. Do not add mandatory restrictive calorie targets. Pitcher programs are general physical preparation and exclude pitch counts or return-to-throw decisions.

## Integration and governance
Use the database as a reference layer, separate from the existing athlete, assessment result and training log tables. It contains no personal athlete data, authentication policy or medical records. Link a versioned exercise ID, assessment ID, method ID and approved prescription to existing records via reviewed migrations. Preserve original measurements and device/protocol identifiers. Do not automatically select solely by performance. Review local test-retest variation and comparable protocol, then seek independent corroboration before suggesting a limiter hypothesis. No universal diagnostic thresholds are coded. Coach acceptance and override should be captured in the application audit trail. Production decisions need organization-level permissions, migration mapping, clinician referral workflow, immutable source/version tracking and exercise video asset mapping. Never infer these mappings from similar exercise names without validation.

## Relevant saved research
- Research-Backed Training Methodology Database: https://chatgpt.com/library?file_id=libfile_10a66fec4bdc81918f6913c427491de9&account_id=personal
- Training Intelligence Database: https://chatgpt.com/library?file_id=libfile_25e17c59927c8191a138185567a7a4cb&account_id=personal
See the sources table for linked research and limitations. No full protected source texts are bundled.


## Release v1.1 (approved by Coach Jafar, 2026-12-31) — `ext-v1.1.json`

Merged on top of v1 at load (`mergeDb`); nothing in `db.json` is changed.

- Adult levels 1–5: Beginner (ABG), Comeback (new population ACB), Returning athlete / Training now / Advanced (AINT).
- Trained and advanced doses for the resistance exercises (ACSM 2009 progression models, S28): 3 × 8–12 at 70–85% 1RM and 4 × 6–12 at 67–85% 1RM.
- New exercises: cable glute kickback, hip abduction, single-leg RDL, Bulgarian split squat; treadmill, stair climber, rowing machine and bike sprint intervals (Vollaard & Metcalfe 2017, S30: 2 × 20 s, then 4 × 20 s, then the classic 4–6 × 30 s).
- P22 Adult athletic strength and shape: lower/glutes, upper, plyometrics/lower/glutes, sprint and full body; days by level (ACSM: 2–3 novice, 3–4 intermediate, 4–5 advanced).
- Glute goal: 10+ weekly glute sets (Schoenfeld 2017, S29) on up to 3 days.
