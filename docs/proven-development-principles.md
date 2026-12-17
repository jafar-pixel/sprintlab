# PROVEN development principles
Confirmed by Coach Jafar, 2026-12-17.

PROVEN is an application of existing sports science, not a research institution.

1. Use established published research, athlete datasets, formulas and developmental standards as the knowledge base for training algorithms.
2. Do not require PROVEN to conduct new research, collect its own athlete dataset, or revalidate existing published research as a prerequisite to implementing research-informed functionality.
3. Athlete measurements (including video, AMES and timing gates) exist to evaluate, personalize and monitor the individual athlete's development.
4. Research-based training configurations must be available without historical athlete measurements where the chosen method supports that. Individual measurement history improves the configuration; it is not a release blocker for the reference algorithm.
5. Clearly distinguish published data and formulas from engineering adaptations and device/interface verification. A reference model is not a claim that every individual's response is identical.
6. Keep building. Normal software testing, coach review and safe operation are part of product development, not a new athlete research project.

## Product architecture — one shared development system

Coach Jafar's clarification (2026-12-17): separate the interfaces by responsibility, not the underlying development intelligence.

### PROVEN Athlete App (athlete-facing)
- Mobile-first tracking and reporting tool. Receives coach-assigned assessments, drills, training plans, instructions and coach-approved updates.
- Records completion, repetitions, results, video, athlete feedback and appropriate sensor measurements; reports progress against the athlete's plan and benchmarks.
- Shared analytical engines may operate behind the scenes (e.g. rep detection, video/pose measurements, sprint step/stride analysis, timing interpretation, progress and limiter detection). Expose only the instructions, capture interactions, results and feedback appropriate to the athlete. Do not require athletes to administer coaching tools or edit prescriptions.
- Appropriate athlete-generated evidence may be uploaded to the authorized athlete record and video repository for coach review.

### PROVEN Command Center (coach-facing)
- Laptop/desktop administration workspace for the coach, with Training and Assessment workflows.
- Assign and push assessment protocols, drills and training plans to the athlete app; revise plans, review results, and administer progression. Coach controls which approved prescriptions are published.
- Manage the video repository, review athlete uploads and sensor results, and use specialized coach-only setup/configuration tools (including Progressive Cone Strides and AMES lane placement).
- A dedicated Coach Tools interface may open from Command Center > Training. It is not a separate data silo and must not move all intelligence away from Athlete App. Shared services and calculations remain reusable across both applications.

### Shared cloud and intelligence layer
- The applications connect to the common cloud server, authenticated athlete database, video repository and shared development intelligence (including AI/neural-network services where implemented).
- The cloud is the common system of record so authorized coaches and athletes can participate from a gym, field, or sporting event. Do not imply cloud connectivity or real-time operation is already implemented or available offline; design for actual network conditions and existing infrastructure.
- Logical data flow: coach publishes assessment/training assignment → authorized cloud athlete record → athlete receives assignment → athlete records performance → shared analysis and evidence → athlete progress report + coach review → coach updates plan.
- Preserve authenticated role-based access and database row-level permissions; keep private videos and results scoped to authorized users. Separate coach-only administrative actions from athlete capture/reporting capabilities.
- The Progressive Cone Strides reference algorithm is a reusable research-based capability. The coach-specific lane setup, training prescription edits and equipment placement UI live in Coach Tools. Athlete-facing performance capture and reporting may use the same analysis engine without exposing lane configuration controls.

These are architecture requirements, not claims that all cloud synchronization, AI models, device integrations or publication workflows are already deployed. Implement incrementally while preserving existing drill cards and production athlete data.
