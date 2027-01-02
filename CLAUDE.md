# PROVEN — instructions for Claude Code

PROVEN is Coach Jafar Maurice's speed development & performance system ("/PROVEN — The Benchmark Method").
The app proves whether an athlete's work made them better:
**ASSESS → WHAT (strengths/limiters) → WHY → HOW → TRAIN → PROGRESS → REASSESS → PROVE IT → REPROGRAM.**
A finished workout is evidence of work; a reliable reassessment showing the intended change is evidence of development. Keep those separate.

Read `docs/HANDOFF.md` for where things stand. Read this file fully before any change.

## How to work with Jafar
- **Confirm understanding before building.** If what he wants isn't clear, ask one short question. Don't code from your own guess of a design (this has gone wrong before).
- **Don't ask what's already known.** Check this file, `docs/`, the repo and the database first. His artwork, body maps, muscle tiles, photos and drill data are already in the repo and Supabase.
- **Don't guess. Don't invent numbers, drills, benchmarks or graphics.** Nothing made up.
- Short, plain answers. Step-by-step when he has to do something on a machine. Just fix things; don't narrate that you're fixing them.
- **Interfaces must match his mockups exactly** (not a reinterpretation). Ask for the mockup if there isn't one.
- Coaches App and Athlete App are **different interfaces**. Don't give athletes the coach workspace.

## Hard rules
- **Database:** no schema, policy or database-function changes without his explicit approval. Data writes for features he asked for are fine. Dry-run tests are rolled back.
- **Never** read, print, commit or ask for the Supabase service key. It lives only in `~/sprintlab/.env` on AiQ.
- Don't auto-apply the RLS fix for `trainings`, `bookings`, `subdomains` (security advisor) — prepare it, don't run it.
- **Branding:** PROVEN logos only, used as supplied (never redraw). **No JL Speed branding in the app.** No scholarship talk. No "gas the kids" one-liners ("try harder"); the data speaks. No "soft landing" cues — stiffness, short contacts.
- Don't draw body maps, muscles, anatomy, logos or photos. Use his files: `frontend/public/drillcard/athletes/*` (16 body maps), `frontend/public/drillcard/muscles/*` (88 tiles), `frontend/public/brand/*`.
- No marketing/prospect features. Face matching only with consent, on his server, internal coaching use only.
- Keep development language out of the app and its rules docs (no "coming soon", "to-build", "draft feature" text in the UI).
- The old PROVEN container is stopped, not deleted — leave it.
- No PROVEN score and no global athlete tier. Development stage is set **per capability / task**: Explore → Establish → Develop → Express → Perform (`proven_intelligence.development_stages`), entered by demonstrated execution, not a number cutoff. The old Developing/Emerging/Competitive/Advanced/Elite tiers and `proven_tier_cutoffs` are legacy.

## The PROVEN framework (authoritative; replaces the old athlete logic)
Source: jl-pulse PR #79 (`proven/intelligence-rules-v1`, `docs/proven-intelligence/v1/`) and Supabase `proven_intelligence` + `proven_athlete_v2`. Where older docs or code disagree, this wins. Keep the existing app designs; replace the logic behind them.
- **40 capabilities** (C01–C40) are the one shared language. **100 indicators** (sprint 30, jump 25, agility 25, speed endurance 20) are observations linked to possible capabilities (345 links). A fault is what we see; a limiter is a supported cause.
- Four identities — Sprinter, Jumper, Runs with Speed, Movement athlete — with 1,080 requirement weights across 27 contexts. Strengths (10 types) are evaluated alongside limiters; preserve strengths.
- 160 governing rules in `proven_intelligence.framework_rules` are the AI's rules. Key ones: measurements ≠ interpretations; unknown stays unknown (missing data is never a weakness); no finding from one observation; every finding has traceable evidence; AI hypotheses ≠ coach-verified findings; record uncertainty; **no change claim without repeatability and uncertainty (ASM11, VAL03)**; benchmarks must be age-appropriate and matched to protocol and population (DEV10); age groups (9–11, 12–14, 15–19, JUCO/NAIA, NCAA DIII/DII, NCAA DI, Pro) are context, not eligibility.
- **The system is built on published research** (`docs/proven-development-principles.md`, confirmed by Jafar 2026-12-17). Find established research and published athlete datasets, extract measurements, formulas and developmental standards, translate them into training algorithms, individualize with AI, and monitor with video, sensors and timing gates. Reliability and benchmarks start from published, cited values (`proven_intelligence.reference_values`: reliability, norms by age/sex/population, doses and thresholds for assessment metrics **and** every drill/exercise measure, each cited, with `protocol_match`, draft until Jafar approves; the app's Reassess also reads `proven_metric_reliability` rows with `measurement_source='published'`)). PROVEN applies existing sports science; it is not a research institution. Published research and athlete datasets are the foundation and are implemented without validating them on PROVEN athletes. PROVEN athletes' measurements evaluate and develop that individual athlete; they never replace or establish the scientific foundation. Never invent a value: every number carries its source, population and protocol, and protocol mismatches are noted.
- Athlete records live in `proven_athlete_v2` (athletes keep `legacy_id` = public `athletes.id`). Exercises: `exercise_versions` + `exercise_capability_links` (approved only when coach-approved). Assessments: `assessment_protocols` (one row per test + metric) → sessions → attempts → `evidence_sources` → `measurements`.
- **The intelligence runs in the background** (assessment, video, sensor, training, reassessment events update the athlete profile; the AI Coach reads it). It is not a new screen; results show in the existing reports, cards, plans and AI Coach.
- The full text of Frameworks 01–07 (definitions, requirements, phases, the eight speed expressions, game-speed cycle, supporting-foot elements, strength/limiter combinations, exercise families, assessments, card intelligence) is in `proven_intelligence.framework_knowledge` (source: `docs/proven-framework/framework-knowledge.json`). The AI reads it; it is not invented or paraphrased further.
- Limiters: 75 classifications in `proven_intelligence.limiter_catalog` (MEC-L mechanical, END endurance, STR strength) on top of the 100 indicators; `limiter_diagnostics` gives each observed problem a mechanical, endurance and strength hypothesis to evaluate — candidates, never diagnoses. Legacy `jl_drill_meta` codes (MEC-L1, END-1, STR-1…) are a different, older set.
- Movement complexity levels M01–M10 live in `proven_intelligence.movement_complexity_levels` (not linear stages, MOV03). Exercises carry `movement_families`, `planes` and `speed_expressions` in `exercise_versions.parameters`.
- Video Card Studio is a separate production tool (real footage and real pose only, no illustrations); it uploads finished cards to the app.
- Prescriptions stay off until validated and coach-approved. Block 10/30/60 m and wickets/plyos adapt to the athlete.

## Product decisions
- **Athlete App** (phone first, "sophisticated underneath, intuitive on the surface"), modelled on Peak Strength. Nav: **Training · Progress · Profile** (design boards 26–29). Athletes see only programs the coach or the AI built and the coach published; they can move, swap, skip or shorten inside the coach's limits, and every change is logged for the coach. No Exercise Lab or Training Lab for athletes. Sensors are invisible infrastructure (no sensor page). Recording, messaging the coach and AI available everywhere. Compare clips is a pop-up tool (screenshots to coach). No how-to videos.
- **Training Lab** = the guided session player: exercise card with sets/reps counter, Sensors panel, Today's session list, plus the set camera/player (record/upload, controls, AI rep count, sensor pull). Every set is saved.
- **Coaches App**, modelled on OnForm (boards 30c–33c): **Home · Athletes · Video · Plans · Exercise Lab**, Record and Ctrl K athlete search always there. Athlete page: Overview · Library · Chat · History · Plan. Plans: the engine drafts from limiters/stage/identity/limits with approved guides and stage doses → coach edits → publishes; one load count for sprint + jump + strength; peak date optional; Sat/Sun are coach days in the plan; rehab limits + return steps set by the coach (or PT). Jafar trains in **circuits** (Group session on Home). Coach has everything the athlete has, plus coach tools. Tablet/desktop. Video is the centerpiece (OnForm / Dartfish / VueMotion references).
- **Adults and the questionnaire → PROVEN Training Intelligence** (`frontend/src/proven/trainingdb/`, release v1 + v1.1 `ext-v1.1.json`, both approved by Jafar 2026-12-31; README there). Adult levels (picked on "Where are you now?"): 1 Beginner (ABG), 2 Comeback (ACB), 3 Returning athlete, 4 Training now, 5 Advanced (AINT; 4 and 5 use the ACSM intermediate/advanced doses); 65+ at level 1–2 → older adult (AOLD). Every adult level runs P22: upper and lower body, glutes, plyometrics and a sprint day; sprints run on a treadmill, rower, stair climber or bike when there is no track or the comeback isn't cleared; glute goals get 10+ weekly glute sets on 3 days. Pain never sets the level; it turns on safety gates. Jafar can override any guidance: safety gates (Override in About this plan) and extra upper / lower / plyo work (New draft). `engine.ts` turns the answers into a program. Students keep the speed engine.
- **AI decides from rules**: his spreadsheets, rules, drill guides and researched findings. Drills come only from the coach's drill guides, by exact name. Each guide is a rule: faults it fixes (specific or combo), dose by stage (S1–S4), mistakes, progression/regression, safety, **measures / working_when / progress_when**. New drills get a full guide before the AI uses them.
- **Rep counting follows `docs/rep-counting/rules-v1.0.md`** (Jafar 2027-01-02): every activity needs a counting contract (`docs/rep-counting/contracts-v0.1.md`, data `frontend/src/athlete/workout/countingContracts.json`); without an approved, implemented and released contract the camera films but the athlete confirms the reps. Released counters are labelled experimental until validated on a separate test set against acceptance criteria set in advance; reviewers are Jafar and a second coach (Liz if needed), never the AI. At the target: announce "Target reached", keep counting until End set; a pause never ends a set. Dead bug: one opposite arm-and-leg extension and return = 1 rep, default 10 total alternating (5 per side), L/R by the extending leg.
- Video AI: Gemini (`GEMINI_API_KEY` secret) in Supabase edge functions. Pose: RTMPose/YOLOX in browser; server pose on AiQ.
- "It's all about the data": every session collects data (pose video + sensors), athletes get large storage, drill cards are tracking tools.

## Business context (for content and features)
- Small groups Sat/Sun (Hudson Bay HS, Vancouver WA; Dunaway Park, Portland), 10–12 athletes. Assessment $75, 4-session package $125, reassessment $50, drop-in $35. App free for athletes/families.
- Track club: PROVEN Sprinters & Jumpers (PSJ). Age groups 8–11, 12–16, 17+.
- Key qualities: acceleration, top speed, change of direction, deceleration, reactive strength.

## Code map
- `frontend/` React + TypeScript + Vite + Tailwind v4, lucide-react. Supabase client `src/proven/cloud.ts` (`sb`).
  - `src/athlete/App.tsx` → `Workspace.tsx` (current shell for everyone), `WorkspaceTabs.tsx`
  - Training: `TrainingPlayer.tsx` (session player, Ladder layout: `workout/Stage.tsx` demo + set on the video + coach bubble, `workout/SetLog.tsx` Log · Effort · Reps · Weight · Rest; the count follows the athlete: `workout/liveCount.ts` live camera pose or sensor reps, else confirm after the set; `workout/voice.ts` Joe voice clips in `public/voice/joe/`), `SetCamera.tsx` (set recorder/player), `CompareStudio.tsx`, `trainingData.ts` (every set saved; clip queue in IndexedDB), `trainingPlan.ts`, `videoReps.ts` (AI rep count from pose), `trainingReps.ts` (10 sensor detectors), `SensorBar.tsx`, `sensors.ts` (BLE: HR, WitMotion, Holyiot, phone)
  - Athlete App (phone, approved mockups in the "PROVEN Athlete App" design canvas): `workout/AthleteToday.tsx` (Training: week strip, today's card, Start), `workout/AthletePlayer.tsx` (full-screen workout: film it with `workout/CameraView.tsx` live count, or without camera; rest with replay; sprint screen; session sheet; done), `workout/AthleteProgress.tsx` (new bests, chart, journal); week data from `train/useWeekPlan.ts`
  - Programs: `Today.tsx`, `SelfGuided.tsx` + `selfGuided.ts`, `Prescribe.tsx`, `PlanEditor.tsx`, `training.ts`
  - Drill cards: `DrillCard.tsx`, `DrillTracker.tsx` (My tracking + How it's measured), `drillLibrary.json` (307 drills), `drillArt.ts`, `figureRegions.ts`, `../proven/muscleStatus.ts`
  - Video: `Studio.tsx`, `AnalysisCards.tsx`, `pose.ts`, `Record.tsx`, `Library.tsx`, `api.ts`
- `backend/` Python (server pose / athlete-video queue). `supabase/` migrations. `docs/` methodology and specs.
- Checks before every commit: `cd frontend && npx tsc --noEmit -p . && npx vitest run && npx vite build` (Docker uses `vite build`; `npm run build` has older type errors).

## Supabase (project `utocnrcyjyxugsszsyal`)
Key tables: `athletes` (profile_id links a login), `profiles`, `videos`, `proven_video_analyses`, `proven_sensor_sessions` (training sessions: `motion.training` holds every set; insert needs `recorded_by`), `proven_journey_events`, `proven_programs`, `proven_workout_logs`, `exercise_library`, `proven_drill_guides`, `proven_drill_video_references` (drill demo clips with content, sensor_plan, fault_keys, start_s/end_s), `proven_decision_rules` / `proven_rule_causes` / `proven_rule_interventions`, `proven_benchmarks`, `proven_tier_cutoffs` (empty), `proven_metric_reliability` (published references; Reassess uses these), `proven_measurements`, `proven_limiter_findings`.
RPC `proven_athlete_context(athlete)` is the one source the AI uses for an athlete (includes drill guides with measures).
Edge functions: `proven-video`, `proven-cards`, `proven-coach`, `proven-research`, `proven-agent`, `proven-drillclip`.

## Deploy (AiQ-TheLab, Ubuntu on WSL)
- Repo: `~/sprintlab`, GitHub `jafar-pixel/sprintlab`, branch **`proven`**.
- Rebuild and restart: `docker compose up -d --build` (container `proven-lab`, port 3101, served at app.proven.jl-stream.com through Cloudflare Tunnel `proven-aiq`). Users then hard-refresh (Ctrl+Shift+R). The footer shows the build date.
- Commit and push when a change is done and checked.
