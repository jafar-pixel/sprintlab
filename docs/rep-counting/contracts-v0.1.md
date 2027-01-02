# PROVEN rep counting contracts: v0.1 draft for review

Date 2027-01-02. Rules: [rules-v1.0.md](rules-v1.0.md). Data: `frontend/src/athlete/workout/countingContracts.json`.

Every contract is **draft** and every activity counts **manually** until its contract is approved, implemented, and validated on a separate test set that meets the acceptance criteria set for it in advance (below). Exercises without a contract stay manual.

**Target reached:** announce "Target reached" and keep counting and recording until the athlete or coach taps End set. A pause never ends the set.

**Reviewers for validation:** Coach Jafar and a second coach familiar with the exercise, annotating independently before comparing. Liz can serve as a trained reviewer if needed. Final testing uses athletes and recordings separate from tuning. AI may audit annotations but is not an independent reviewer.

**Thresholds:** no entry/exit threshold has a value yet. Each is set from annotated calibration recordings kept apart from the test set.

## Squat

- **Matches in the library:** Back Squat, Front Squat, Barbell Front Squat, Goblet squat, Kettlebell Goblet Squat, Deep Goblet Squats (DB), Deep Back Squat (70% Max)
- **Unit:** rep
- **Start:** Standing tall, hips and knees extended.
- **Phases:** ready → descent → lower turnaround → ascent → standing completion
- **Completion:** Return to the defined standing state after a lower turnaround.
- **Reset:** Standing state reached (ready for the next rep).
- **Sides:** convention: bilateral; count: one per cycle
- **Required landmarks:** hips, knees, ankles, shoulders
- **Views:** side
- **Excursion signal:** knee and hip flexion angle (entry/exit thresholds: to calibrate)
- **Partial:** Descent without returning to standing, or a turnaround without the required excursion: observed partial.
- **Pause:** A pause never adds a rep. Mid-cycle pause: the cycle state is kept; the rep completes only when its completion event is seen.
- **Occlusion:** Frames without the required landmarks are marked uncertain. No cycle is completed across an uncertain interval; a cycle spanning one is "possible cycle: review".
- **Recording boundary:** Recording starts or ends mid-cycle: that cycle is an observed partial, not a rep.
- **Prescription criteria:** prescribed depth (separate assessment, not validated)
- **Status:** draft · counting: manual

## Single-leg calf raise

- **Matches in the library:** Single Leg Calf Raise
- **Unit:** rep on selected leg
- **Start:** Standing on the selected leg, heel down.
- **Phases:** low → heel rise → top → heel lowering → low completion
- **Completion:** Heel rises and returns to the defined low state on the selected leg.
- **Reset:** Heel at the low state.
- **Sides:** convention: selected leg; count: per selected leg; side_by: standing leg
- **Required landmarks:** knees, ankles, heels, toes
- **Views:** side
- **Excursion signal:** heel height relative to the toes of the selected leg (the camera must resolve heel motion) (entry/exit thresholds: to calibrate)
- **Partial:** Heel rise that does not return to the low state: observed partial.
- **Pause:** A pause never adds a rep. Mid-cycle pause: the cycle state is kept; the rep completes only when its completion event is seen.
- **Occlusion:** Frames without the required landmarks are marked uncertain. No cycle is completed across an uncertain interval; a cycle spanning one is "possible cycle: review".
- **Recording boundary:** Recording starts or ends mid-cycle: that cycle is an observed partial, not a rep.
- **Notes:** Body bounce (hips rising) alone is not evidence of a rep.
- **Status:** draft · counting: manual

## Single-leg hip thrust

- **Matches in the library:** Single-Leg Hip Thrust
- **Unit:** rep on selected side
- **Start:** Shoulders supported, hips low, working foot planted.
- **Phases:** low → hip extension → raised → lowering → low completion
- **Completion:** Low position → raised position → back to low (boundary fixed at the low position).
- **Reset:** Hips at the low state.
- **Sides:** convention: selected side; count: per selected side; side_by: planted (working) leg
- **Required landmarks:** shoulders, hips, knees, ankles
- **Views:** side
- **Excursion signal:** hip extension angle (shoulder–hip–knee) (entry/exit thresholds: to calibrate)
- **Partial:** Rise without returning to low: observed partial.
- **Pause:** A pause never adds a rep. Mid-cycle pause: the cycle state is kept; the rep completes only when its completion event is seen.
- **Occlusion:** Frames without the required landmarks are marked uncertain. No cycle is completed across an uncertain interval; a cycle spanning one is "possible cycle: review".
- **Recording boundary:** Recording starts or ends mid-cycle: that cycle is an observed partial, not a rep.
- **Status:** draft · counting: manual

## Alternating lunge

- **Matches in the library:** Lunges, Barbell Lunge, Walking Lunge, Lunge Walk
- **Unit:** action, assigned left or right
- **Start:** Standing, feet together.
- **Phases:** ready → step and descent → bottom → drive back → standing completion
- **Completion:** One lunge completed and returned to standing = 1 action, assigned to the lead leg.
- **Reset:** Standing state.
- **Sides:** convention: alternating; count: total, with L/R totals; side_by: lead leg; prescription_options: ['total', 'per side']
- **Required landmarks:** hips, knees, ankles
- **Views:** side
- **Excursion signal:** lead-knee flexion and hip height (entry/exit thresholds: to calibrate)
- **Partial:** Step without return to standing: observed partial.
- **Pause:** A pause never adds a rep. Mid-cycle pause: the cycle state is kept; the rep completes only when its completion event is seen.
- **Occlusion:** Frames without the required landmarks are marked uncertain. No cycle is completed across an uncertain interval; a cycle spanning one is "possible cycle: review".
- **Recording boundary:** Recording starts or ends mid-cycle: that cycle is an observed partial, not a rep.
- **Notes:** Whether the prescription is total or per side must be stated before the set.
- **Status:** draft · counting: manual

## Split jump

- **Matches in the library:** Scissors Split Jumps
- **Unit:** jump
- **Start:** Split stance.
- **Phases:** loaded → takeoff → flight → landing
- **Completion:** Takeoff followed by landing = 1 jump.
- **Reset:** Landed and stable enough for the next takeoff.
- **Sides:** convention: alternating attribute; count: per jump; attribute: leg switch observed (yes/no), assessed separately
- **Required landmarks:** hips, ankles, toes
- **Views:** side
- **Excursion signal:** feet leaving and returning to the floor (vertical foot position relative to standing floor line) (entry/exit thresholds: to calibrate)
- **Partial:** Takeoff without an observed landing: observed partial.
- **Pause:** A pause never adds a rep. Mid-cycle pause: the cycle state is kept; the rep completes only when its completion event is seen.
- **Occlusion:** Frames without the required landmarks are marked uncertain. No cycle is completed across an uncertain interval; a cycle spanning one is "possible cycle: review".
- **Recording boundary:** Recording starts or ends mid-cycle: that cycle is an observed partial, not a rep.
- **Notes:** A missing leg switch does not erase a completed jump.
- **Status:** draft · counting: manual

## Pogo hop

- **Matches in the library:** Pogo Hops, Bilateral low pogo, Single-Leg Pogo, Lateral Pogo (side-to-side)
- **Unit:** hop
- **Start:** Standing.
- **Phases:** ground → takeoff → flight → landing
- **Completion:** One takeoff-and-landing cycle = 1 hop (the landing after a takeoff is counted; the initial standing contact is excluded).
- **Reset:** Ground contact.
- **Sides:** convention: bilateral (single-leg variation: selected leg); count: per hop
- **Required landmarks:** ankles, heels, toes, hips
- **Views:** side, front
- **Excursion signal:** feet off the floor (entry/exit thresholds: to calibrate)
- **Partial:** Takeoff without observed landing: observed partial.
- **Pause:** A pause never adds a rep. Mid-cycle pause: the cycle state is kept; the rep completes only when its completion event is seen.
- **Occlusion:** Frames without the required landmarks are marked uncertain. No cycle is completed across an uncertain interval; a cycle spanning one is "possible cycle: review".
- **Recording boundary:** Recording starts or ends mid-cycle: that cycle is an observed partial, not a rep.
- **Notes:** Frame rate must resolve the shortest contact and flight; to be validated per device.
- **Status:** draft · counting: manual

## Bounds / skater bounds

- **Matches in the library:** A-Bound / Alternate Bound, Alternating bounds, Bounding, Skater Bound, Lateral skater bound and stick, Straight-Leg Bound
- **Unit:** contact
- **Start:** Standing or approach per drill.
- **Phases:** airborne → landing contact
- **Completion:** Each landing after an airborne bound = 1 contact, assigned to the landing side.
- **Reset:** Airborne phase begins again.
- **Sides:** convention: alternating; count: contacts, with L/R totals; side_by: landing leg
- **Required landmarks:** hips, ankles, toes
- **Views:** side
- **Excursion signal:** airborne phase between contacts (entry/exit thresholds: to calibrate)
- **Partial:** Landing not in view: not counted.
- **Pause:** A pause never adds a rep. Mid-cycle pause: the cycle state is kept; the rep completes only when its completion event is seen.
- **Occlusion:** Frames without the required landmarks are marked uncertain. No cycle is completed across an uncertain interval; a cycle spanning one is "possible cycle: review".
- **Recording boundary:** Recording starts or ends mid-cycle: that cycle is an observed partial, not a rep.
- **Notes:** Traveling drill: capture zone must cover every counted contact. First/last-contact convention set per drill.
- **Status:** draft · counting: manual

## Six bounds

- **Matches in the library:** (none yet)
- **Unit:** contact
- **Start:** Standing start.
- **Phases:** airborne → landing contact
- **Completion:** Same as bounds; target 6 contacts.
- **Reset:** Airborne phase begins again.
- **Sides:** convention: alternating; count: contacts, with L/R totals; side_by: landing leg
- **Required landmarks:** hips, ankles, toes
- **Views:** side
- **Excursion signal:** airborne phase between contacts (entry/exit thresholds: to calibrate)
- **Partial:** Tracking ends before the 6th contact: the 6th is not counted.
- **Pause:** A pause never adds a rep. Mid-cycle pause: the cycle state is kept; the rep completes only when its completion event is seen.
- **Occlusion:** Frames without the required landmarks are marked uncertain. No cycle is completed across an uncertain interval; a cycle spanning one is "possible cycle: review".
- **Recording boundary:** Recording starts or ends mid-cycle: that cycle is an observed partial, not a rep.
- **Default target:** 6
- **Status:** draft · counting: manual

## A-skip / butt kicks

- **Matches in the library:** A-Skip, A-skip, Butt Kicks, High Knees Butt Kick
- **Unit:** action per selected limb cycle
- **Start:** Tall stance.
- **Phases:** selected limb up → selected limb down
- **Completion:** Each completed selected-limb cycle = 1 action; L/R totals kept.
- **Reset:** Limb back to support.
- **Sides:** convention: alternating; count: actions, with L/R totals; side_by: acting leg
- **Required landmarks:** hips, knees, ankles
- **Views:** side
- **Excursion signal:** thigh lift (A-skip) or heel recovery toward the hip (butt kicks) (entry/exit thresholds: to calibrate)
- **Partial:** Incomplete limb cycle: observed partial.
- **Pause:** A pause never adds a rep. Mid-cycle pause: the cycle state is kept; the rep completes only when its completion event is seen.
- **Occlusion:** Frames without the required landmarks are marked uncertain. No cycle is completed across an uncertain interval; a cycle spanning one is "possible cycle: review".
- **Recording boundary:** Recording starts or ends mid-cycle: that cycle is an observed partial, not a rep.
- **Notes:** The primary action is told apart from the intermediate skip contacts; defined per variation.
- **Status:** draft · counting: manual

## Isometric lunge

- **Matches in the library:** Split-Squat Isometric Hold (yielding)
- **Unit:** seconds
- **Start:** Split stance at the hold position.
- **Phases:** entering hold → holding → leaving hold
- **Completion:** Time inside the defined hold position.
- **Reset:** Leaving the hold position ends the interval.
- **Sides:** convention: selected lead leg; count: seconds per side
- **Required landmarks:** hips, knees, ankles
- **Views:** side
- **Excursion signal:** knee and hip angles staying within the hold band (entry/exit thresholds: to calibrate)
- **Partial:** Interruptions are recorded; uncertain intervals are not added to the time.
- **Pause:** A pause never adds a rep. Mid-cycle pause: the cycle state is kept; the rep completes only when its completion event is seen.
- **Occlusion:** Frames without the required landmarks are marked uncertain. No cycle is completed across an uncertain interval; a cycle spanning one is "possible cycle: review".
- **Recording boundary:** Recording starts or ends mid-cycle: that cycle is an observed partial, not a rep.
- **Notes:** Match to "Split-Squat Isometric Hold (yielding)" is proposed; confirm.
- **Status:** draft · counting: manual

## Flying sprint / COD route

- **Matches in the library:** Flying 10, Flying 10 m, Flying 20-30, Flying 20 to 30 m, 5-10-5 Pro Agility, Pro Agility (5-10-5), 3-Cone / L-Drill
- **Unit:** run
- **Start:** Behind the start of the zone or route.
- **Phases:** approach → zone or route → exit
- **Completion:** One completed prescribed zone or route = 1 run.
- **Reset:** Back at the start.
- **Sides:** convention: none; count: per run
- **Required landmarks:** hips, ankles
- **Views:** side (zone camera), timing gates
- **Excursion signal:** spatial evidence of the zone or route (gates, calibrated markers); periodic leg motion alone is not evidence (entry/exit thresholds: to calibrate)
- **Partial:** Zone or route not completed in view: not counted.
- **Pause:** A pause never adds a rep. Mid-cycle pause: the cycle state is kept; the rep completes only when its completion event is seen.
- **Occlusion:** Frames without the required landmarks are marked uncertain. No cycle is completed across an uncertain interval; a cycle spanning one is "possible cycle: review".
- **Recording boundary:** Recording starts or ends mid-cycle: that cycle is an observed partial, not a rep.
- **Status:** draft · counting: manual

## Dead bug

- **Matches in the library:** Dead Bug (anti-extension), Dead bug
- **Unit:** rep (alternating, opposite arm and leg)
- **Start:** On the back, hips and knees bent with shins up, arms reaching up.
- **Phases:** start → opposite arm and leg extending → extended → returning → start completion
- **Completion:** One opposite arm-and-leg extension and return to the starting position = 1 rep.
- **Reset:** Start position reached.
- **Sides:** convention: alternating; count: total, with L/R totals; side_by: extending leg; default_prescription: 10 total, alternating (5 per side); prescription_options: ['total', 'per side']
- **Required landmarks:** shoulders, elbows, wrists, hips, knees, ankles
- **Views:** side
- **Excursion signal:** knee and hip extension of the extending leg, with the opposite arm moving overhead (entry/exit thresholds: to calibrate)
- **Partial:** Extension without return to start: observed partial.
- **Pause:** A pause never adds a rep. Mid-cycle pause: the cycle state is kept; the rep completes only when its completion event is seen.
- **Occlusion:** Frames without the required landmarks are marked uncertain. No cycle is completed across an uncertain interval; a cycle spanning one is "possible cycle: review".
- **Recording boundary:** Recording starts or ends mid-cycle: that cycle is an observed partial, not a rep.
- **Default target:** 10
- **Notes:** Decided by Coach Jafar 2027-01-02. "10 per side" can be prescribed explicitly.
- **Status:** draft · counting: manual

## Acceptance criteria (to set before validation)

Per activity, view and device: exact set agreement, count MAE, missed/extra event rates (event precision and recall), side accuracy, review rate and live delay. These are coaching decisions; none is set yet.
