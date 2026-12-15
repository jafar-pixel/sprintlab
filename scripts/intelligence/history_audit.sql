-- Read-only aggregate checks. Never infer identity from timestamps, names or footage.
with source as (
 select 'measurements' kind, athlete_id, measured_at stamp from public.proven_measurements
 union all select 'results',athlete_id,measured_at from public.proven_results
 union all select 'videos',athlete_id,created_at from public.videos
 union all select 'sessions',athlete_id,created_at from public.proven_assessment_sessions
 union all select 'attempts',athlete_id,created_at from public.proven_assessment_attempts
 union all select 'sensor_sessions',athlete_id,created_at from public.proven_sensor_sessions
 union all select 'jumps',athlete_id,created_at from public.proven_jump_tests
 union all select 'sprints',athlete_id,created_at from public.proven_sprint_tests
 union all select 'training',athlete_id,recorded_at from public.proven_training_reps
 union all select 'analyses',athlete_id,created_at from public.proven_video_analyses
 union all select 'findings',athlete_id,created_at from public.proven_video_findings
 union all select 'pose',athlete_id,created_at from public.pose_metrics
 union all select 'movement',athlete_id,created_at from public.movement_metrics
)
select kind, bool_or(athlete_id is null) unassigned,
       bool_or(athlete_id is not null and a.id is null) orphan,
       bool_or(stamp is null) missing_time
from source left join public.athletes a on a.id=source.athlete_id
group by kind order by kind;
