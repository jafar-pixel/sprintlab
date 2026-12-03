"""PROVEN: run Sports2D's angle engine on keypoints SprintLab already tracked.

SprintLab tracks the athlete once (RTMLib Wholebody, 133 COCO-WholeBody points).
We map those points onto Sports2D's HALPE_26 skeleton, write them as a pixel
pose file, and run Sports2D with `load_trc_px`, so Sports2D skips pose
estimation and only does its joint/segment angles, gap filling, filtering and
floor-tilt correction. Result: smoothed, tilt-corrected angles per frame.
"""
from __future__ import annotations

import logging
import math
import tempfile
from pathlib import Path

import numpy as np
import pandas as pd

MIN_SCORE = 0.3

# COCO-WholeBody indices (first 23 = body + feet).
WB = dict(nose=0, leye=1, reye=2, lear=3, rear=4, lsho=5, rsho=6, lelb=7, relb=8,
          lwri=9, rwri=10, lhip=11, rhip=12, lkne=13, rkne=14, lank=15, rank=16,
          lbig=17, lsmall=18, lheel=19, rbig=20, rsmall=21, rheel=22)

# HALPE_26 point names Sports2D's skeleton uses, in its tree order.
HALPE_NAMES = ['Hip', 'RHip', 'RKnee', 'RAnkle', 'RBigToe', 'RSmallToe', 'RHeel',
               'LHip', 'LKnee', 'LAnkle', 'LBigToe', 'LSmallToe', 'LHeel',
               'Neck', 'Head', 'Nose', 'RShoulder', 'RElbow', 'RWrist',
               'LShoulder', 'LElbow', 'LWrist']


def _pt(kp, i):
    x, y, s = kp[i]
    return (x, y) if s >= MIN_SCORE else None


def _mid(a, b):
    return ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) if a and b else None


def halpe_points(kp: list[tuple[float, float, float]]) -> dict[str, tuple[float, float] | None]:
    """One frame of WholeBody (x, y, score) → HALPE_26 named points (pixels)."""
    p = {k: _pt(kp, i) for k, i in WB.items()}
    neck = _mid(p['lsho'], p['rsho'])
    ears = _mid(p['lear'], p['rear']) or p['lear'] or p['rear']
    # Top of head: half the ear→neck distance above the ears.
    head = (ears[0] + (ears[0] - neck[0]) * 0.5, ears[1] + (ears[1] - neck[1]) * 0.5) if ears and neck else None
    return {
        'Hip': _mid(p['lhip'], p['rhip']), 'RHip': p['rhip'], 'RKnee': p['rkne'], 'RAnkle': p['rank'],
        'RBigToe': p['rbig'], 'RSmallToe': p['rsmall'], 'RHeel': p['rheel'],
        'LHip': p['lhip'], 'LKnee': p['lkne'], 'LAnkle': p['lank'],
        'LBigToe': p['lbig'], 'LSmallToe': p['lsmall'], 'LHeel': p['lheel'],
        'Neck': neck, 'Head': head, 'Nose': p['nose'],
        'RShoulder': p['rsho'], 'RElbow': p['relb'], 'RWrist': p['rwri'],
        'LShoulder': p['lsho'], 'LElbow': p['lelb'], 'LWrist': p['lwri'],
    }


def frames_to_halpe(frames: list[list[float]], n_kpts: int) -> np.ndarray:
    """SprintLab wire frames (2D section = x,y,s per point) → array (F, 22, 2), NaN where missing."""
    out = np.full((len(frames), len(HALPE_NAMES), 2), np.nan)
    for f, flat in enumerate(frames):
        kp = [(flat[3 * i], flat[3 * i + 1], flat[3 * i + 2]) for i in range(min(n_kpts, 23))]
        if len(kp) < 23 or all(s == 0 for _, _, s in kp):
            continue
        pts = halpe_points(kp)
        for j, name in enumerate(HALPE_NAMES):
            if pts[name] is not None:
                out[f, j] = pts[name]
    return out


def write_trc_px(path: Path, xy: np.ndarray, fps: float) -> None:
    """Write a Sports2D-compatible pixel pose file (same layout as Sports2D's own)."""
    n_frames, n_pts, _ = xy.shape
    header = [
        f'PathFileType\t4\t(X/Y/Z)\t{path}',
        'DataRate\tCameraRate\tNumFrames\tNumMarkers\tUnits\tOrigDataRate\tOrigDataStartFrame\tOrigNumFrames',
        '\t'.join(map(str, [fps, fps, n_frames, n_pts, 'm', fps, 0, n_frames])),
        'Frame#\tTime\t' + '\t\t\t'.join(HALPE_NAMES) + '\t\t\t',
        '\t\t' + '\t'.join(f'X{i+1}\tY{i+1}\tZ{i+1}' for i in range(n_pts)),
    ]
    cols = {'time': np.arange(n_frames) / fps}
    for j, name in enumerate(HALPE_NAMES):
        cols[f'{name}_x'] = xy[:, j, 0]
        cols[f'{name}_y'] = xy[:, j, 1]
        cols[f'{name}_z'] = np.zeros(n_frames)
    df = pd.DataFrame(cols)
    with open(path, 'w') as fh:
        for line in header:
            fh.write(line + '\n')
        df.to_csv(fh, sep='\t', index=True, header=False, lineterminator='\n')


def read_mot(path: Path) -> pd.DataFrame:
    lines = Path(path).read_text().splitlines()
    end = next(i for i, l in enumerate(lines) if l.strip().lower() == 'endheader')
    return pd.read_csv(path, sep='\t', skiprows=end + 1)


def sports2d_angles(video_path: str, frames: list[list[float]], n_kpts: int, fps: float,
                    height_m: float = 1.75) -> dict:
    """Run Sports2D on already-tracked keypoints. Returns {'angles': {name: [deg per frame]}, ...}."""
    from Sports2D import Sports2D  # imported lazily: heavy

    xy = frames_to_halpe(frames, n_kpts)
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        video = Path(video_path)
        trc = tmp / f'{video.stem}_px.trc'
        write_trc_px(trc, xy, fps)
        config = {
            'base': {
                'video_input': [str(video)],
                'video_dir': '',
                'result_dir': str(tmp),
                'load_trc_px': str(trc),
                'nb_persons_to_detect': 1,
                'person_ordering_method': 'greatest_displacement',
                'first_person_height': height_m,
                'show_realtime_results': False,
                'save_vid': False,
                'save_img': False,
                'save_pose': True,
                'calculate_angles': True,
                'save_angles': True,
            },
            'pose': {'pose_model': 'Body_with_feet', 'slowmo_factor': 1},
            # Needed for Sports2D's floor-tilt estimate (it scales by the athlete's height).
            'px_to_meters_conversion': {'to_meters': True, 'floor_angle': 'auto', 'xy_origin': ['auto'],
                                        'save_calib': False},
            'post-processing': {'show_graphs': False},
            'logging': {'use_custom_logging': True},
        }
        logging.getLogger().setLevel(logging.WARNING)
        Sports2D.process(config)
        mots = sorted(tmp.rglob('*_angles*.mot'))
        if not mots:
            raise RuntimeError('Sports2D produced no angles file')
        df = read_mot(mots[0])
    time_col = [c for c in df.columns if c.lower() == 'time']
    angles = {}
    for c in df.columns:
        if c in time_col:
            continue
        vals = [None if (v is None or (isinstance(v, float) and math.isnan(v))) else round(float(v), 2)
                for v in df[c].tolist()]
        angles[c] = vals
    return {'source': 'Sports2D', 'n_frames': len(df), 'angles': angles}
