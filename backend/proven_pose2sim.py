"""Offline, single-trial Pose2Sim adapter. Run only on trusted local projects."""
import argparse
import importlib.metadata
import json
import math
import os
from pathlib import Path
import tomllib

STAGES = ("calibration", "poseEstimation", "synchronization",
          "personAssociation", "triangulation", "filtering",
          "markerAugmentation", "kinematics")

def read_motion(path):
    lines = path.read_text(encoding="utf-8-sig").splitlines()
    end = next(i for i, line in enumerate(lines) if line.strip().lower() == "endheader")
    header = lines[end+1].split()
    if not header or header[0].lower() != "time" or len(set(header)) != len(header):
        raise ValueError("Invalid MOT columns")
    degrees = next((line.split("=",1)[1].strip().lower() for line in lines[:end]
                    if line.lower().startswith("indegrees=")), None)
    rows = []
    for line in lines[end+2:]:
        if not line.strip():
            continue
        values = [float(v) for v in line.split()]
        if len(values) != len(header) or not all(map(math.isfinite, values)):
            raise ValueError("Invalid or missing MOT sample")
        if rows and values[0] <= rows[-1][0]:
            raise ValueError("Non-increasing MOT timestamps")
        rows.append(values)
    if len(rows) < 2:
        raise ValueError("Insufficient motion samples")
    return {"columns": header, "samples": rows, "in_degrees": degrees == "yes",
            "duration_s": rows[-1][0]-rows[0][0]}

def run(project, athlete, attempt):
    project = Path(project).resolve()
    config = project / "Config.toml"
    if not config.is_file():
        raise ValueError("Pose2Sim Config.toml required")
    with config.open("rb") as f:
        tomllib.load(f)
    videos = [p for p in (project / "videos").iterdir()
              if p.is_file() and p.suffix.lower() in {".mp4", ".mov", ".avi", ".mkv"}]
    if len(videos) < 2:
        raise ValueError("At least two camera videos required")
    if not (project / "calibration").is_dir():
        raise ValueError("Calibration directory required")
    if (project / "kinematics").exists() or (project / "pose-3d").exists():
        raise ValueError("Use a fresh project to avoid stale reconstruction outputs")
    from Pose2Sim import Pose2Sim
    previous = Path.cwd()
    try:
        os.chdir(project)
        for stage in STAGES:
            print("PROVEN stage:", stage, flush=True)
            getattr(Pose2Sim, stage)()
    finally:
        os.chdir(previous)
    motions = sorted((project / "kinematics").glob("*.mot"))
    markers = sorted((project / "pose-3d").glob("*.trc"))
    if not motions or not markers:
        raise RuntimeError("Reconstruction did not produce MOT and TRC outputs")
    result = {"schema_version": 1, "engine": "Pose2Sim",
              "engine_version": importlib.metadata.version("pose2sim"),
              "athlete_id": athlete, "attempt_id": attempt,
              "status": "requires_review", "camera_count": len(videos),
              "quality": {"validated": False, "reason": "Calibration, synchronization, identity and reconstruction errors require review"},
              "motion": [{"file": str(p.relative_to(project)), **read_motion(p)} for p in motions],
              "markers": [str(p.relative_to(project)) for p in markers]}
    target = project / "proven-reconstruction.json"
    tmp = target.with_suffix(".tmp")
    tmp.write_text(json.dumps(result, allow_nan=False), encoding="utf-8")
    tmp.replace(target)
    return target

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("project")
    parser.add_argument("--athlete", required=True)
    parser.add_argument("--attempt", required=True)
    args = parser.parse_args()
    print(run(args.project, args.athlete, args.attempt))
