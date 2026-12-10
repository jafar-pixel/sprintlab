"""Import existing reconstruction outputs without rerunning Pose2Sim."""
import argparse
import json
from pathlib import Path
from proven_pose2sim import read_motion

def export(project, motion, attempt):
    project = Path(project).resolve()
    path = (project / motion).resolve()
    if not path.is_relative_to(project / "kinematics") or path.suffix != ".mot":
        raise ValueError("Select a MOT file inside kinematics")
    data = read_motion(path)
    header = path.read_text(encoding="utf-8-sig").split("endheader", 1)[0]
    meta = dict(line.strip().split("=", 1) for line in header.splitlines() if "=" in line)
    if meta.get("inDegrees") not in ("yes", "no"):
        raise ValueError("Explicit rotational units required")
    if int(meta["nRows"]) != len(data["samples"]) or int(meta["nColumns"]) != len(data["columns"]):
        raise ValueError("MOT dimensions do not match header")
    units = {}
    for name in data["columns"]:
        if name == "time":
            units[name] = "s"
        elif name in ("pelvis_tx", "pelvis_ty", "pelvis_tz", "Abs_t1", "Abs_t2"):
            units[name] = "m"
        elif name.startswith(("pelvis_", "hip_", "knee_", "ankle_", "subtalar_", "mtp_", "L", "neck_", "arm_", "elbow_", "pro_sup_", "wrist_", "Abs_r")):
            units[name] = "deg" if data["in_degrees"] else "rad"
        else:
            units[name] = None
    result = {"schema_version": 1, "engine": "Pose2Sim/OpenSim",
              "attempt_id": attempt, "demo": True, "status": "requires_review",
              "quality": {"validated": False, "coordinate_mapping_verified": False},
              "motion": data, "units": units,
              "source": str(path.relative_to(project)),
              "artifacts": [str(p.relative_to(project)) for folder in ("pose-3d", "kinematics")
                            for p in sorted((project / folder).iterdir())
                            if p.is_file() and p.suffix in (".trc", ".mot", ".osim", ".bvh", ".c3d")]}
    target = project / "proven-motion-demo.json"
    tmp = target.with_suffix(".tmp")
    tmp.write_text(json.dumps(result, allow_nan=False), encoding="utf-8")
    tmp.replace(target)
    return target

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("project")
    parser.add_argument("--motion", required=True)
    parser.add_argument("--attempt", required=True)
    args = parser.parse_args()
    print(export(args.project, args.motion, args.attempt))
