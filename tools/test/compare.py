"""compare.py <before.json> <after.json>: two results of fingerprint.js or styles.js. Lists every value that differs (by course and hole
for a fingerprint) and each side's page errors; exits 1 if anything differs. A course in one file and not the other is reported, not
counted, so a run over a few courses (fingerprint.js out.json augusta) can be checked against a full one."""
import json
import sys


def walk(a, b, path, out):
    if isinstance(a, dict) and isinstance(b, dict):
        for k in a:
            if k in b:
                walk(a[k], b[k], path + [k], out)
    elif isinstance(a, list) and isinstance(b, list) and len(a) == len(b):
        for i, (x, y) in enumerate(zip(a, b)):
            walk(x, y, path + [x.get('h', i) if isinstance(x, dict) else i], out)
    elif a != b:
        out.append(('/'.join(map(str, path)), a, b))


a, b = (json.load(open(f)) for f in sys.argv[1:3])
ea, eb = a.pop('_errors', []), b.pop('_errors', [])
for k in sorted(set(a) ^ set(b)):
    print('only in', sys.argv[1] if k in a else sys.argv[2], ':', k)
diffs = []
walk(a, b, [], diffs)
for p, x, y in diffs:
    print('DIFFERS', p, x, '->', y)
print('page errors:', len(ea), 'before,', len(eb), 'after', eb[:5])
print(f'{len(diffs)} difference(s) in {len(set(a) & set(b))} shared entries')
sys.exit(1 if diffs or eb else 0)
