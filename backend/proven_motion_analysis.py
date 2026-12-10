"""Compute descriptive motion statistics; never infer muscle weakness."""
import argparse
import json
import math
from pathlib import Path

def analyze(data):
    motion = data["motion"]
    columns = motion["columns"]
    rows = motion["samples"]
    units = data["units"]
    pairs = {}
    for base in ("hip_flexion", "hip_adduction", "hip_rotation", "knee_angle",
                 "ankle_angle", "subtalar_angle", "arm_flex", "arm_add",
                 "arm_rot", "elbow_flex", "pro_sup", "wrist_flex", "wrist_dev"):
        names = [base+"_r", base+"_l"]
        if not all(n in columns for n in names):
            continue
        if units.get(names[0]) != units.get(names[1]) or units.get(names[0]) not in ("deg","rad"):
            continue
        result = {}
        for side, name in zip(("right","left"), names):
            values = [row[columns.index(name)] for row in rows]
            if not values or not all(map(math.isfinite, values)):
                raise ValueError("Invalid coordinate samples")
            result[side] = {"min":min(values),"max":max(values),
                            "excursion":max(values)-min(values)}
        result["unit"] = units[names[0]]
        result["excursion_difference"] = abs(result["right"]["excursion"]-result["left"]["excursion"])
        pairs[base] = result
    return {"schema_version":1,"attempt_id":data["attempt_id"],
            "demo":True,"status":"requires_review","sample_count":len(rows),
            "interpretation":"Recorded coordinate excursion, not maximum joint ROM or a verified limiter.",
            "bilateral":pairs}

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source",type=Path)
    args = parser.parse_args()
    result = analyze(json.loads(args.source.read_text()))
    target = args.source.parent / "proven-motion-analysis.json"
    target.write_text(json.dumps(result,indent=2,allow_nan=False))
    print(target)
