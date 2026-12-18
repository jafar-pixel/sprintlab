# PROVEN — where things stand (handoff, Dec 13 2026)

## Branches on AiQ
AiQ was serving `feature/proven-bioscan-integration` (Bio Scan work, Dec 10) with `proven` merged into it.
First job in Claude Code on AiQ: make `proven` the one branch.
1. `git fetch origin`
2. `git checkout proven && git pull origin proven`
3. `git merge feature/proven-bioscan-integration` (keeps the Bio Scan work; resolve conflicts if any, run the checks)
4. `git push origin proven`, then `docker compose up -d --build`.
After that, always work on `proven`.

## Done recently
- Dec 15: `proven_athlete_v2` loaded (copy only, originals untouched): 164 exercise versions (29 approved = coach-approved guides), 328 capability links, 9 progression/regression links; 29 assessment protocols (one per test + metric); 8 athletes with contexts and access; Olivia's Body Check (8 uncalibrated measurements); 32 videos as evidence.
- Dec 15: exercises tagged with Movement Capability Matrix families (MOV01) and planes (MOV04) in `parameters`; capability links added per MOV context (bilateral 45, locomotion 83, multidirectional 30, transitional 39, unilateral 25, stability 16, rotational 6, manipulative 1). Rule-based from name/category, coach review. Run with Speed: 72 exercises tagged with speed expressions (linear 42, transitional 28, directional 28, reacceleration 14, deceleration 12, repeatable 10, adaptive 8, reactive 5). Sprinter/Jumper contexts still one per exercise from category.
- Gap from the Run with Speed matrix: C16 foot stability has no exercise in any speed expression; C33/C34 decision speed/accuracy none in reactive/adaptive (mirror, evasion, stimulus-choice drills not in the library). Each exercise carries only 2 capability links (primary/secondary).
- Training data: every set saved (athlete count, AI video count, sensor reps + heart rate, times, clip). Clips queue on the device if upload fails. Fixed sessions that silently failed to save (missing `recorded_by`).
- Training Lab: set camera/player with controls, AI rep count, sensor pull per set, Compare pop-up (screenshot / send to coach), add exercises mid-session, coach programs run in the same player.
- Drill cards: My tracking (sessions, sets, best, clips) and How it's measured.
- 33 drill guides carry final measures / working_when / progress_when; the AI's athlete context includes them.
- Drill clip table extended (content, sensor_plan, fault_keys, source_video_id, start_s, end_s; more than one clip per drill).
- Edge function `proven-drillclip`: AI watches a demo clip, splits it per drill, matches the coach library or proposes new drills, writes What/Why/How, cues, faults, progressions, doses by stage, muscles, detector mode and measures. **No screen calls it yet** (waiting on the Coaches App design).
- Create Training Plan works before an assessment (general speed & power plan).
- Today: drills without a dose get a starting dose; empty sessions skipped.
- JL influence athlete linked to jlinfluence.jm@gmail.com.

## Open
- **Define Coach Jafar's circuit training system**, then design the Coaches App around it (Jafar's mockups). Nothing coach-side gets built before that.
- **Athlete App interface** to his spec (Today / Develop / Train / Exercise Lab / Progress). Athletes currently still see the coach Performance Workspace.
- AI video rep count not yet confirmed on real footage.
- Reaction time (voice "Go" → first movement) not measured yet.
- Compare "Send to coach" screenshots: saved to storage + journey event, but the coach can't open the image yet (storage read needs a videos row or a policy). Needs a fix.
- Reliability references loaded (published, cited): 10 yd, 40 yd, CMJ, broad jump, drop-jump RSI and contact, repeated-hop RSI, 5-10-5, stopping distance. Reassess uses the published value; athlete retests evaluate that athlete only. No reference yet for flying sprint / top speed.
- `proven_intelligence.reference_values` created (Jafar approved Dec 15): 9 reliability + 31 youth norms (metrics), 3 sled dose refs (Vdec bands, Cahill 2019), 4 drill reliability refs (Pogo, Depth Jump, RSI drop jump). Pogo progress rule (RSI within 5%) is tighter than published 10-5 RSI noise (CV 7%) — for Jafar to review. Next: references for the remaining drill-guide measures.
- `proven_intelligence.framework_knowledge` loaded: 557 items from Frameworks 01–07 (incl. Adaptive Plyometric engine: 16 objectives, inputs, outputs, 14 variables, principle, pipeline, first coach configuration — docs/proven-framework/adaptive-plyometric-framework.md) + exercise card intelligence (from the ChatGPT framework chat; GitHub PR #79 only had rules and matrices).
- v0.1 seed CSVs (docs/proven-framework/v0.1-seed) verified identical to the database (40 capabilities, 100 indicators, 160 weights, 345 links, 16 relationships). Decision contract + future context dimensions added to framework_knowledge.
- Limiter classification V1 (proposed): `proven_intelligence.limiter_catalog` (25 MEC-L, 20 END, 30 STR) + `limiter_diagnostics` (5 observed problems × mechanical/endurance/strength hypotheses); severity L0–L4/LX, relationship roles, principles in framework_knowledge. `limiter_links`: 137 capability links (all 75), 71 indicator links (43 limiters; 69/71 agree with existing indicator→capability links, 2 flagged), 37 assessment links (18 limiters), 1,382 exercise links derived through exercise capability links (74 limiters). Gap: no exercise carries C11 Reactive strength, so STR10 has no exercise (pogos/depth jumps are tagged C13/C14).
- Legacy links not yet on the framework: `jl_drill_meta` (99 drills) uses old codes MEC-L1–15, END-1–5, STR-1–6 — NOT the same as the V1 catalog (different counts; original definitions unknown), so they are not mapped by number; 13 of 37 `proven_limiter_rules_v1` rules (measurement-method rules: depth, ecc, hr, jump_d, jump_h, reps, review, rhythm, rom, sprint, unilateral, velocity, work) have no indicator mapping.
- Youth benchmarks researched (`docs/references/youth-benchmarks.json`: CMJ and drop-jump index by age/sex from Lesinski 2020 elite young athletes; 10 m, 30 m, broad jump for boys 12–16 from Nowak 2025). Not loaded: `proven_benchmarks` only accepts college divisions; needs a reference-norms table (schema change, Jafar's approval). Legacy `proven_tier_cutoffs` is not used by the new framework.
- App still reads the legacy public tables; cutover to `proven_athlete_v2` and the background engine (Codex PR #1, `dev/proven-intelligence`) is pending.
- Production backup (`scripts/intelligence/backup.sh`) not yet completed.
- Wondershare: export-folder watcher on AiQ that uploads into PROVEN (designed, not built; needs: which computer he edits on, which library).
- Voice picker for Training Lab voice cues (offered).
- Earlier backlog: zones conflict (2 vs 3 zones for 30 m), MEASURE.TRAIN.PROVE. logo file, OZ clip / hand-counted steps, security advisor migrations (prepare only), gate-time comparison, athlete profile sex / DOB / height, verify WitMotion on real hardware, contact time per rep.
- The Movement Intelligence graphic contains a "JL Speed Benchmark Method" tag; swap if he sends a clean version.
- Drill guides: 177 exercise-library drills have a guide; 173 coach-approved 2026-12-17 (packs 2026_12, 2026_12b, 2026_12c), 4 older drafts remain. Pack `proven_drillpack_2026_12b` (131 guides, source in `docs/proven-framework/drill-guides-2026-12b.json`) covers acceleration, change of direction, deceleration, reactive agility, mechanics, plyometrics, strength, repeated sprint, speed endurance and tempo, each with S1–S4 doses, measures and cited research. The 16 'PROVEN |' video entries have no guide until confirmed as drills.
- Pack `proven_drillpack_2026_12c` (13 new drills from research: block start, long-jump approach, curve sprint, 505, Y-agility, sprint–decelerate–turn, jab-step steal, lane agility, ¾-court sprint, swing block, football 505, power skip) added to `exercise_library` with approved guides; source `docs/proven-framework/drill-guides-2026-12c.json`. Not yet in `proven_athlete_v2.exercise_versions` (no capability links).
- Drafts awaiting approval: Single-Leg Balance Reach (Y-Balance) (pack 2026_12d); Trampoline Rebound Step-Up (Knee Drive), Trampoline Lateral Hop Off-and-On, Trampoline Pogo Bounce, Trampoline Athletic-Stance Bounce, Swiss Ball Hamstring Kicks (pack 2026_12e). Trampoline clips cut from the Centurion Athletic reference video; no Swiss Ball video received yet.
