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
- No PROVEN score: progressive tiers (Developing / Emerging / Competitive / Advanced / Elite).

## Product decisions
- **Athlete App** (phone first, "sophisticated underneath, intuitive on the surface"). Nav: **Today / Develop / Train / Exercise Lab / Progress.** Sensors are invisible infrastructure (no sensor page). Recording, messaging the coach and AI available everywhere. Compare clips is a pop-up tool (screenshots to coach). No how-to videos.
- **Training Lab** = the guided session player: exercise card with sets/reps counter, Sensors panel, Today's session list, plus the set camera/player (record/upload, controls, AI rep count, sensor pull). Every set is saved.
- **Coaches App**: much more than the old assessment dashboard. **Not designed yet** — Jafar trains in **circuits**; his training system gets defined first, then the Coaches App manages athletes inside it. Coach has everything the athlete has, plus coach tools. Tablet/desktop. Video is the centerpiece (OnForm / Dartfish / VueMotion references).
- **AI decides from rules**: his spreadsheets, rules, drill guides and researched findings. Drills come only from the coach's drill guides, by exact name. Each guide is a rule: faults it fixes (specific or combo), dose by stage (S1–S4), mistakes, progression/regression, safety, **measures / working_when / progress_when**. New drills get a full guide before the AI uses them.
- Video AI: Gemini (`GEMINI_API_KEY` secret) in Supabase edge functions. Pose: RTMPose/YOLOX in browser; server pose on AiQ.
- "It's all about the data": every session collects data (pose video + sensors), athletes get large storage, drill cards are tracking tools.

## Business context (for content and features)
- Small groups Sat/Sun (Hudson Bay HS, Vancouver WA; Dunaway Park, Portland), 10–12 athletes. Assessment $75, 4-session package $125, reassessment $50, drop-in $35. App free for athletes/families.
- Track club: PROVEN Sprinters & Jumpers (PSJ). Age groups 8–11, 12–16, 17+.
- Key qualities: acceleration, top speed, change of direction, deceleration, reactive strength.

## Code map
- `frontend/` React + TypeScript + Vite + Tailwind v4, lucide-react. Supabase client `src/proven/cloud.ts` (`sb`).
  - `src/athlete/App.tsx` → `Workspace.tsx` (current shell for everyone), `WorkspaceTabs.tsx`
  - Training: `TrainingPlayer.tsx` (session player), `SetCamera.tsx` (set recorder/player), `CompareStudio.tsx`, `trainingData.ts` (every set saved; clip queue in IndexedDB), `trainingPlan.ts`, `videoReps.ts` (AI rep count from pose), `trainingReps.ts` (10 sensor detectors), `SensorBar.tsx`, `sensors.ts` (BLE: HR, WitMotion, Holyiot, phone)
  - Programs: `Today.tsx`, `SelfGuided.tsx` + `selfGuided.ts`, `Prescribe.tsx`, `PlanEditor.tsx`, `training.ts`
  - Drill cards: `DrillCard.tsx`, `DrillTracker.tsx` (My tracking + How it's measured), `drillLibrary.json` (307 drills), `drillArt.ts`, `figureRegions.ts`, `../proven/muscleStatus.ts`
  - Video: `Studio.tsx`, `AnalysisCards.tsx`, `pose.ts`, `Record.tsx`, `Library.tsx`, `api.ts`
- `backend/` Python (server pose / athlete-video queue). `supabase/` migrations. `docs/` methodology and specs.
- Checks before every commit: `cd frontend && npx tsc --noEmit -p . && npx vitest run && npx vite build` (Docker uses `vite build`; `npm run build` has older type errors).

## Supabase (project `utocnrcyjyxugsszsyal`)
Key tables: `athletes` (profile_id links a login), `profiles`, `videos`, `proven_video_analyses`, `proven_sensor_sessions` (training sessions: `motion.training` holds every set; insert needs `recorded_by`), `proven_journey_events`, `proven_programs`, `proven_workout_logs`, `exercise_library`, `proven_drill_guides`, `proven_drill_video_references` (drill demo clips with content, sensor_plan, fault_keys, start_s/end_s), `proven_decision_rules` / `proven_rule_causes` / `proven_rule_interventions`, `proven_benchmarks`, `proven_tier_cutoffs` (empty), `proven_metric_reliability` (empty), `proven_measurements`, `proven_limiter_findings`.
RPC `proven_athlete_context(athlete)` is the one source the AI uses for an athlete (includes drill guides with measures).
Edge functions: `proven-video`, `proven-cards`, `proven-coach`, `proven-research`, `proven-agent`, `proven-drillclip`.

## Deploy (AiQ-TheLab, Ubuntu on WSL)
- Repo: `~/sprintlab`, GitHub `jafar-pixel/sprintlab`, branch **`proven`**.
- Rebuild and restart: `docker compose up -d --build` (container `proven-lab`, port 3101, served at app.proven.jl-stream.com through Cloudflare Tunnel `proven-aiq`). Users then hard-refresh (Ctrl+Shift+R). The footer shows the build date.
- Commit and push when a change is done and checked.
