# PROVEN — Exercise and Drill Rep Counting Rules

Version 1.0 · January 2, 2027 · Proposed product and validation specification

## Purpose and evidence boundary

Count observable exercise and drill cycles consistently, explain uncertain results, and preserve evidence for coach review. Counting a cycle does not establish accurate joint angles, force, muscle activation, movement quality, or injury risk.

This specification draws on two supplied papers:

1. Hu et al. (2022), **TransRAC: Encoding Multi-scale Temporal Correlation with Transformers for Repetitive Action Counting**, CVPR, pp. 19013–19022. https://openaccess.thecvf.com/content/CVPR2022/html/Hu_TransRAC_Encoding_Multi-Scale_Temporal_Correlation_With_Transformers_for_Repetitive_Action_CVPR_2022_paper.html
2. Hsu, Efstratios, and Tsui, **Viewpoint-invariant exercise repetition counting**, Health Information Science and Systems 12:1, published online December 2023. https://doi.org/10.1007/s13755-023-00258-3

The requirements below are PROVEN design recommendations derived from these studies. They are not a published consensus standard, a reproduction of either algorithm, or evidence that PROVEN has already achieved a stated accuracy.

## 1. Research findings translated into design

| Evidence from the supplied papers | PROVEN design consequence |
| --- | --- |
| TransRAC addresses long recordings, interruptions, inconsistent cycles, and cycle-level annotation. | Test full sets with pauses and tempo changes; store individual cycle boundaries. |
| TransRAC explains that a correct total can conceal incorrectly located cycles. | Evaluate missed and extra events separately, even when the final total matches. |
| TransRAC uses multiple temporal scales to address different movement frequencies. | Preserve sufficient temporal detail for each drill; validate sampling and processing settings per activity. |
| Hsu et al. analyze periodic patterns in pose-derived skeleton similarity and test different views and concurrent motions. | Evaluate viewpoint robustness and athlete identity tracking; do not assume one tested view validates all views. |
| Hsu et al. assume relatively simple periodic back-and-forth motion and that the dominant frequency represents the exercise. | Use special rules for compound drills, alternating limbs, and background motion. A dominant rhythm alone cannot define a rep. |
| Hsu et al. report limitations and differences between 2D and 3D skeleton inputs. | Validate the actual input representation, pose model, and camera setup used in PROVEN. |

Neither paper establishes accuracy for PROVEN's youth athletes, A-skips, bounds, wickets, sprint contacts, or all camera devices. Their offline/sequence-based evaluations also do not establish PROVEN's live counting delay.

## 2. Every activity requires a counting contract

Before enabling automatic counting, record:

- Exercise/drill name, variation, and rule version.
- Unit: rep, contact, step, left/right action, complete bilateral cycle, run, or seconds.
- Starting position; required phases; completion event; and reset condition.
- Whether left and right are counted separately or combined.
- Required visible landmarks and equipment; supported camera views.
- Minimum observable excursion and phase-transition rules, with calibration method.
- Partial-cycle, pause, occlusion, and recording-boundary behavior.
- Separate prescription criteria, if any, and their validation status.

Display the unit before the set. Never silently convert 10 alternating actions into 10 per leg. A target of 10 is a prescription, not evidence that 10 occurred.

## 3. Counting conventions for initial implementation

These conventions are proposed defaults. The coach selects the variation before recording; the app displays its definition.

| Activity | Counting definition | Required distinction |
| --- | --- | --- |
| Squat | Start standing, descend, return to the defined standing state = 1 rep. | Prescribed depth is evaluated separately from the observable cycle. |
| Single-leg calf raise | Heel rises and returns to the defined low state = 1 rep on selected leg. | Camera must resolve heel motion; unrelated body bounce is insufficient. |
| Single-leg hip thrust | Low position to raised position and back = 1 rep on selected side. | Fix the chosen cycle boundary consistently. |
| Alternating lunge | Complete one lunge and return = 1 action, assigned left or right. | Define lead leg and whether prescription is total or per side. |
| Split jump | Takeoff followed by landing = 1 jump; a leg switch is a separate observed attribute. | Missing switch need not erase a completed jump; assess the switch prescription separately. |
| Pogo hop | One takeoff-and-landing cycle = 1 hop. | Count the landing after takeoff; exclude initial standing contact. |
| Bounds / skater bounds | Each landing following an airborne bound = 1 contact; assign landing side. | Display contacts, with any drill-specific first/last-contact convention. |
| A-skip / butt kicks | Each completed selected limb cycle = 1 action; retain L/R totals. | Distinguish the primary action from intermediate skip contacts; define this per drill variation. |
| Six bounds | Same bound definition, target 6 contacts. | Do not manufacture the sixth contact if tracking ends. |
| Isometric lunge | Time within the defined hold position. | Display seconds; record interruptions and uncertain intervals. |
| Flying sprint / COD route | One completed prescribed zone or route = 1 run. | Zone or route completion requires spatial evidence beyond periodic leg motion. |

## 4. Runtime counting requirements

1. Coach selects the athlete and activity. Recognition may suggest an activity; it must not silently change the active counting contract.
2. Confirm the athlete and required landmarks are visible in a supported view. Preserve identity when others enter the scene.
3. Establish the starting state. A recording beginning mid-cycle remains a boundary partial unless the missing phase can be observed elsewhere in the recording.
4. Track ordered movement phases. For a squat: ready → descent → lower turnaround → ascent → standing completion.
5. Increment once per completed cycle. Use separate phase-entry and phase-exit thresholds and time consistency checks to prevent jitter from creating duplicate events.
6. Make timing limits exercise-specific and validated. Do not reject a legitimate slow rep simply because it differs from an average rhythm.
7. A pause must not add a rep. If a pause occurs mid-cycle, retain or reset state according to the activity contract.
8. When visibility is lost, mark the affected interval uncertain. Do not invent completed cycles from expected tempo or the prescribed target.
9. Resume only when identity and phase can be established. Avoid counting a resumed fragment twice.
10. Preserve source-frame timestamps and distinguish provisional live events from confirmed events. Record post-set corrections.

Short-gap interpolation may support tracking when validated. It does not prove that an unseen rep or contact occurred. Smoothing must not erase real fast cycles or create artificial movement.

## 5. Separate quantity, prescription, and uncertainty

Maintain a cycle ledger. Each event has an athlete ID, activity/rule version, start and completion timestamps, side where relevant, count status, quality status, and review reason.

Count status: **confirmed complete**, **possible cycle—review**, or **observed partial**.

Prescription status for a confirmed cycle: **meets assessed criteria**, **does not meet assessed criteria**, or **not assessable**. Criteria are named, such as a prescribed depth target; avoid a generic claim of perfect form.

Example display: **10 confirmed reps · 8 meet assessed depth criterion · 2 depth assessments unavailable**. The two unavailable assessments are not automatically failed reps. Possible cycles awaiting review remain outside the confirmed count and appear separately.

The 0–10 display advances on confirmed events. Allow evidence-backed counts above 10, mark target completion, and let the coach end the set. Provide correction controls and retain original and corrected values with reasons.

## 6. Capture guidelines

- Use a stable camera with the complete required movement region visible, including feet for contact-based drills.
- Specify an approved view for each activity; use a side view only when it reveals the required movement.
- Check lighting, blur, obstructions, athlete size in frame, and equipment visibility before starting.
- Use source timestamps, not an assumed playback rate. Track dropped frames and downsampling.
- Choose and validate frame rate for the fastest relevant event. These papers do not justify one universal frame-rate minimum for all exercises.
- Traveling drills require a capture zone large enough to observe complete counted actions; validate identity and tracking across that zone.
- Validate mobile and browser performance on the actual deployed device. Offline count accuracy is separate from real-time responsiveness.

## 7. Validation protocol

Create representative recordings with informed participant/guardian permission where appropriate. Include intended ages and body sizes, clothing, environments, camera views, equipment, tempos, fatigue, pauses, partials, and occlusions. Include zero-rep recordings and unrelated motion.

Two trained reviewers independently annotate each cycle's start/completion, side, partial status, and visibility using the counting contract. Resolve disagreements and report reviewer agreement. Assess movement-quality labels separately. Video annotation can establish observable counting events; it does not independently establish exact physical contact timing or anatomical angle accuracy.

Separate training, tuning, and final evaluation by athlete and source recording. Do not put neighboring clips from one recording into different splits. Include a new-session or new-site evaluation where those conditions are intended for deployment. Select validation size based on the desired precision and expected failures; these papers do not provide a universal minimum sample size for PROVEN.

Report the following per activity, view, device configuration, and relevant participant group:

| Measure | Definition / purpose |
| --- | --- |
| Exact set agreement | Fraction of sets with exactly the reference count. |
| Count MAE | Mean absolute difference between predicted and reference counts, in reps per set. |
| Normalized count error | Optional supplemental metric; publish the exact denominator and handle zero-rep sets separately. |
| Event precision and recall | Extra and missed cycles using one-to-one matching within a prespecified time tolerance. |
| Boundary timing error | Start/completion disagreement for matched cycles. |
| Side assignment accuracy | Correct L/R assignment among applicable matched events. |
| Review/coverage rate | Fraction requiring review and fraction producing automatic results; report performance over all eligible recordings too. |
| Live delay | Completion-to-display delay, including high-delay cases. |
| Identity failures | Athlete switches or counts attributed to another person. |

Publish uncertainty intervals and failures. Never translate an off-by-one score into exact-count accuracy. A nearly correct total and a correct total measure different outcomes; normalized errors also differ from raw reps-per-set errors.

## 8. Release and maintenance guidelines

Status options: **manual**, **experimental automatic**, and **validated automatic for specified conditions**.

Before validation, define acceptable exact agreement, missed/extra event rates, review rate, and live delay for the intended coaching use. These are product acceptance decisions, not thresholds supplied by the papers. Release only within conditions that meet the chosen criteria, with adequate evidence and uncertainty reporting. Do not pool easy exercises to hide a failing drill.

Re-evaluate affected activities after changes to the pose model, tracking, smoothing, sampling, cycle rules, camera support, or runtime. Preserve model/rule versions with historical sets. Provide manual correction throughout.

Recommended sequence: stationary bilateral exercises → stationary unilateral exercises → alternating exercises → jumps/contacts → traveling and compound drills. This sequence is a development recommendation, not a research-proven difficulty ranking.

## 9. Coach checklist

Before: select athlete, exercise variation, unit, side convention, target, and supported camera view; confirm visibility.

During: watch for identity loss, occlusion, duplicate counts, and review flags; avoid assuming the displayed target establishes completed work.

After: review flagged cycles, confirm L/R totals and counted unit, keep count separate from assessed technique, and save any correction with its reason.

**Operating rule:** count observed, defined cycles; expose uncertainty; validate every activity and capture condition before presenting automatic counts as dependable.
