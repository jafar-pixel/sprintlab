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
- Tier cutoffs and metric reliability are empty. Benchmarks are college recruiting bands for 40 yd, 60 yd, home-to-first, 100 m, 400 m only; battery tests and youth ages need researched sources.
- Wondershare: export-folder watcher on AiQ that uploads into PROVEN (designed, not built; needs: which computer he edits on, which library).
- Voice picker for Training Lab voice cues (offered).
- Earlier backlog: zones conflict (2 vs 3 zones for 30 m), MEASURE.TRAIN.PROVE. logo file, OZ clip / hand-counted steps, security advisor migrations (prepare only), gate-time comparison, athlete profile sex / DOB / height, verify WitMotion on real hardware, contact time per rep.
- The Movement Intelligence graphic contains a "JL Speed Benchmark Method" tag; swap if he sends a clean version.
