"""Compile the reviewed PR revision without executing upstream code."""
import csv
import json
import re
import runpy
import subprocess
from pathlib import Path

revision = '005388c7705f78ef0bc6b875e193c3b3461af31e'


def source(name):
    return subprocess.check_output(['git', '-C', '/opt/proven/jl-pulse', 'show',
                                    f'{revision}:docs/proven-intelligence/v1/{name}'], text=True)


tables = {}
for i in range(1, 5):
    tables.update(json.loads(source(f'installed-rules-{i}.json'))['tables'])
rules = {}
for name in ['framework-rules', 'development-maturation', '09-13-athlete-development',
             '14-15-integration-validation']:
    for key, category, body in re.findall(
            r"\('([A-Z]+\d+)','1.0.0-draft','([^']+)','((?:[^']|'')+)'\)", source(name + '.sql')):
        rules[key] = [category, body.replace("''", "'")]
weights = {}
for identity, context, cap, value in re.findall(
        r"\('([A-Z]+)','([^']+)','(C\d+)',([0-3])\)", source('performance-requirements.sql')):
    weights.setdefault(identity + '/' + context, {})[cap] = int(value)
caps = {row['id']: row['name'] for row in tables['capabilities']}
assert len(rules) == 160 and len(caps) == 40 and len(weights) == 27
assert all(w.keys() == caps.keys() for w in weights.values())
# Proposed primary links only. A change in drill name requires a fresh review.
links = {
    'Heavy Sled Sprint (≈50% speed loss)': 'C06', 'Light Sled Sprint (≤10% speed loss)': 'C06',
    'Weighted-Vest Sprint': 'C10', 'Short Hill Sprint (10–20 m)': 'C06',
    'Backward Sled Drag': 'C02', 'Partner-Resisted March → Release Sprint': 'C06',
    'Med-Ball Scoop Toss → 10 m Sprint': 'C25', 'Race Starts (head-to-head)': 'C31',
    'Assisted Sprint (slight downhill 1–3°)': 'C27', 'Fly 10 Record-Rank': 'C30',
    'Banded Hip-Flexor March': 'C24', 'Knee-Drive Isometric Hold (wall)': 'C04',
    'High-Velocity Band Hamstring Curl': 'C27', 'Single-Leg Pogo': 'C13',
    'Lateral Pogo (side-to-side)': 'C08', 'Calf Isometric → Pogo Contrast': 'C13',
    'RSI Drop Jump (12 in box, recorded)': 'C14', 'Hurdle Hop → 10 m Sprint': 'C15',
    'Split-Squat Isometric Hold (yielding)': 'C04',
    'Overcoming Isometric Squat Push (strap/pins)': 'C04',
    'Long-Lever Bridge Hold (hamstring)': 'C04', 'Slider Hamstring Curl': 'C03',
    'Copenhagen Plank': 'C19', 'Single-Leg Hip Thrust': 'C19',
    'Bent-Knee Soleus Raise': 'C02', 'Dead Bug (anti-extension)': 'C21'}
drills = runpy.run_path('supabase/drillpack/drills.py')['DRILLS']
assert {d['name'] for d in drills} == links.keys() and set(links.values()) <= caps.keys()
with Path(__file__).with_name('exercises.tsv').open() as source_file:
    proposals = {r.pop('name'): r for r in csv.DictReader(source_file, delimiter='\t')}
assert len(proposals) == 180
for name, row in proposals.items():
    assert all(not row[k] or row[k] in caps for k in ('primary', 'secondary'))
    if name in links:
        assert row['primary'] == links[name], name
data = dict(exercise_review=proposals, revision=revision, version='1.0.0-draft', capabilities=caps, rules=rules,
            requirements=weights, proposed_links=links, protocols=tables['capability_evidence_protocols'])
Path('backend/intelligence/catalog.json').write_text(json.dumps(data, indent=2, ensure_ascii=False) + '\n')
