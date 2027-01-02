#!/usr/bin/env python3
"""Player roster admin: edits players.json at the repo root (the only place player IDs and device keys live).

  players.py add "Calvin" [GG1-...]        new player, next free ID (P001, P002, ...); the first device from an ID request, now or later (device)
  players.py device P007 GG1-... [label]  another device for that player (label defaults to the one in the request)
  players.py drop P007 <label|key prefix> remove one device (a lost phone); that device becomes a guest
  players.py rename P007 "New Name"       also on the filed boards, records and aces (pull first, then commit players.json, leaderboard, records, aces.json)
  players.py pending                      open ID requests filed from the game ("[register]" issues), with their codes
  players.py approve 12 P003|new          the same as the Approve player workflow, from here (then commit and push)
  players.py list

A player taps Settings > Player ID > Request ID in the game; that files a "[register]" issue. Approve it in GitHub (Actions > Approve player > Run
workflow: the issue number, and "new" or the player's ID), or here with pending/approve. (Copy ID request in the game gives a GG1-... code for add/device
when a request cannot be sent.) The game picks up players.json from GitHub within a few minutes (Settings > Player ID > Check now)."""
import base64
import glob
import json
import os
import re
import sys
import urllib.request

PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'players.json')
SPKI = bytes.fromhex('3059301306072a8648ce3d020106082a8648ce3d030107034200')  # DER header of a P-256 public key; 65 key bytes follow


def load():
    try:
        return json.load(open(PATH))
    except FileNotFoundError:
        return []


def save(a):
    with open(PATH, 'w') as f:
        json.dump(a, f, indent=1, ensure_ascii=False)
        f.write('\n')


def relabel(pid, name):
    """The player's name in every filed board, record and ace, which keep a copy of it beside the ID."""
    root, n = os.path.dirname(os.path.abspath(PATH)), 0

    def walk(x):
        k = 0
        if isinstance(x, dict):
            if x.get('pid') == pid and 'name' in x and x['name'] != name:
                x['name'] = name; k += 1
            x = list(x.values())
        return k + sum(walk(v) for v in x) if isinstance(x, list) else k

    for p in sorted(glob.glob(os.path.join(root, 'leaderboard', '*.json')) + glob.glob(os.path.join(root, 'records', '*.json')) + [os.path.join(root, 'aces.json')]):
        if not os.path.exists(p):
            continue
        d = json.load(open(p, encoding='utf-8')); k = walk(d); n += k
        if k:
            with open(p, 'w', encoding='utf-8') as f:
                f.write(json.dumps(d, separators=(',', ':'), ensure_ascii=False) + '\n')
    return n


def clean_name(n):
    n = re.sub(r'\s+', ' ', n).strip()
    if not re.fullmatch(r"[\w .'\-]{1,14}", n):
        sys.exit('The name must be 1-14 letters, digits, spaces or . _ \' -')
    return n


def parse(code):
    assert code.startswith('GG1-'), 'not an ID request (it starts with GG1-)'
    raw = code[4:].strip()
    d = json.loads(base64.urlsafe_b64decode(raw + '=' * (-len(raw) % 4)))
    k = base64.b64decode(d['k'])
    assert len(k) == len(SPKI) + 65 and k.startswith(SPKI) and k[len(SPKI)] == 4, 'that is not a P-256 public key'
    return d['k'], re.sub(r'[^\w .\-]', '', str(d.get('l') or 'Device'))[:24] or 'Device'


REPO = 'galenadorf/Galena-Golf'


def issues():
    with urllib.request.urlopen(urllib.request.Request(f'https://api.github.com/repos/{REPO}/issues?state=open&per_page=100', headers={'User-Agent': 'galena-players'})) as r:
        out = []
        for i in json.load(r):
            m = re.search(r'```json\s*(.*?)```', i.get('body') or '', re.S)
            if i['title'].startswith('[register]') and m:
                try:
                    q = json.loads(m.group(1)); parse('GG1-' + base64.urlsafe_b64encode(json.dumps({'k': q['k'], 'l': q.get('l')}).encode()).decode())
                    out.append((i['number'], q))
                except Exception:
                    pass
        return out


def find(a, pid):
    p = next((q for q in a if q['id'] == pid), None)
    if not p:
        sys.exit('No player ' + pid)
    return p


def add_key(a, p, code, label=None):
    k, l = parse(code)
    for q in a:
        if any(x['k'] == k for x in q['keys']):
            sys.exit('That device is already registered to ' + q['id'])
    p['keys'].append({'k': k, 'label': label or l})


def main(argv):
    a = load()
    cmd = argv[0] if argv else 'list'
    if cmd == 'add' and len(argv) in (2, 3):
        name = clean_name(argv[1])
        if any(q['name'].lower() == name.lower() for q in a):
            sys.exit('That name is taken')
        n = 1 + max([int(q['id'][1:]) for q in a] + [0])
        p = {'id': f'P{n:03d}', 'name': name, 'keys': []}
        if len(argv) == 3:
            add_key(a, p, argv[2])
        a.append(p)
        print('added', p['id'], name)
    elif cmd == 'device' and len(argv) in (3, 4):
        p = find(a, argv[1]); add_key(a, p, argv[2], argv[3] if len(argv) == 4 else None)
        print('device added to', p['id'], p['name'], '->', [x['label'] for x in p['keys']])
    elif cmd == 'drop' and len(argv) == 3:
        p = find(a, argv[1]); gone = [x for x in p['keys'] if x['label'] == argv[2] or x['k'].startswith(argv[2])]
        if len(gone) != 1:
            sys.exit(f'{len(gone)} devices match; use the label or a longer key prefix')
        p['keys'].remove(gone[0]); print('removed', gone[0]['label'], 'from', p['id'])
    elif cmd == 'rename' and len(argv) == 3:
        p = find(a, argv[1]); name = clean_name(argv[2])
        if any(q is not p and q['name'].lower() == name.lower() for q in a):
            sys.exit('That name is taken')
        p['name'] = name; print('renamed', p['id'], 'to', name, '·', relabel(p['id'], name), 'filed rows')
    elif cmd == 'pending':
        have = {x['k'] for q in a for x in q['keys']}
        for n, q in issues():
            if q['k'] not in have:
                print(f"#{n}  {q.get('name')}  {q.get('l')}  code {q.get('fp')}")
        return
    elif cmd == 'approve' and len(argv) == 3:
        q = dict(issues()).get(int(argv[1]))
        if not q:
            sys.exit('No open [register] issue with that number')
        code = 'GG1-' + base64.urlsafe_b64encode(json.dumps({'v': 1, 'k': q['k'], 'l': q.get('l')}).encode()).decode().rstrip('=')
        if argv[2] == 'new':
            main(['add', q['name'], code])
        else:
            main(['device', argv[2], code])
        return
    elif cmd == 'list':
        for q in a:
            print(q['id'], q['name'], '·', ', '.join(f"{x['label']} ({x['k'][-8:]})" for x in q['keys']) or 'no devices')
        return
    else:
        sys.exit(__doc__)
    save(a)


if __name__ == '__main__':
    main(sys.argv[1:])
