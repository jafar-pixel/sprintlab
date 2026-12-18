"""Projected 2D joint geometry only. Never substitute zeroes or infer physical scale."""
import math


def knee_angle(frame, side, width, height, min_score):
    if side not in ('left', 'right') or not 0 < min_score <= 1:
        raise ValueError('invalid side or confidence floor')
    points = []
    for index in ((11, 13, 15) if side == 'left' else (12, 14, 16)):
        triple = frame[3*index:3*index+3]
        if len(triple) != 3 or any(type(x) not in (float, int) or not math.isfinite(x) for x in triple):
            return None
        x, y, confidence = triple
        if not (0 <= x < width and 0 <= y < height and confidence >= min_score):
            return None
        points.append((x, y))
    hip, knee, ankle = points
    a, b = [(x-knee[0], y-knee[1]) for x, y in (hip, ankle)]
    if not math.hypot(*a) or not math.hypot(*b):
        return None
    return math.degrees(math.atan2(abs(a[0]*b[1]-a[1]*b[0]), a[0]*b[0]+a[1]*b[1]))
