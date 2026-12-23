"""Create or check a private coach worksheet. Never writes approvals or athlete records."""
import argparse
import csv
from pathlib import Path

fields = ['name', 'description_md5', 'context', 'primary', 'secondary', 'media_review']
review = ['disposition', 'start_seconds', 'end_seconds', 'task_context', 'proposed_primary',
          'proposed_secondary', 'rationale']


def rows():
    with Path(__file__).with_name('exercises.tsv').open() as file:
        return sorted(csv.DictReader(file, delimiter='\t'), key=lambda r: bool(r['primary']))


def export(path):
    with path.open('x', newline='') as file:
        path.chmod(0o600)
        writer = csv.DictWriter(file, fieldnames=fields+review)
        writer.writeheader()
        for row in rows():
            writer.writerow(dict(row, disposition='pending'))


def check(path):
    import math
    source = {r['name']: r for r in rows()}
    counts = dict(pending=0, revise=0, exclude=0, submit=0)
    with path.open(newline='') as file:
        reader = csv.DictReader(file)
        if reader.fieldnames != fields+review:
            raise ValueError('worksheet header changed')
        for i, row in enumerate(reader, 2):
            original = source.pop(row['name'], None)
            if not original or any(row[k] != original[k] for k in fields):
                raise ValueError(f'changed or duplicate source at row {i}')
            status = row['disposition']
            if status not in counts or (status != 'pending' and not row['rationale'].strip()):
                raise ValueError(f'missing review rationale or unknown state at row {i}')
            if status == 'submit':
                start, end = float(row['start_seconds']), float(row['end_seconds'])
                caps = {f'C{j:02}' for j in range(1,41)}
                a, b = row['proposed_primary'], row['proposed_secondary']
                if not (0 <= start < end and math.isfinite(end) and row['task_context'].strip()
                        and a in caps and (not b or b in caps and a != b)):
                    raise ValueError(f'invalid interval or capability at row {i}')
            counts[status] += 1
    if source:
        raise ValueError('missing exercise rows')
    return counts


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('mode', choices=['export','check'])
    parser.add_argument('path', type=Path)
    args = parser.parse_args()
    if args.mode == 'export':
        export(args.path)
    print(check(args.path))
