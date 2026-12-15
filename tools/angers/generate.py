#!/usr/bin/env python3
"""Génère la maquette 3D du centre d'Angers pour le jeu.

Données : IGN BD TOPO (bâtiments, routes, eau, végétation), en GeoJSON Lambert-93,
dans le dossier passé en argument (fichiers bat_*.json, troncon_de_route.json,
surface_hydrographique.json, zone_de_vegetation.json).

Sorties :
  public/angers-3d.svg      fond de carte (sans les bâtiments des biens)
  src/ui/angers/slots.ts    bâtiments des biens, dessinés par le jeu à la couleur du propriétaire

Usage : python3 tools/angers/generate.py <dossier des données IGN>
"""
import json, math, os, sys, glob

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RAW = sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser('~/dev/claude-logseq/angers-chateau/data/raw')
PLACES = {k: v for k, v in json.load(open(os.path.join(ROOT, 'tools/angers/places.json'), encoding='utf-8')).items() if not k.startswith('_')}

# Cadre : centre-ville, de la Doutre au Jardin du Mail (mètres Lambert-93)
X0, X1 = 431820, 433000
W = X1 - X0
H = round(W / 1.63)
YC = 6713802
Y0, Y1 = YC - H / 2, YC + H / 2
PAD = 150


def inb(x, y, m=0):
    return X0 - m <= x <= X1 + m and Y0 - m <= y <= Y1 + m


def L(c):
    return (c[0] - X0, Y1 - c[1])


def simp(pts, tol):
    if len(pts) < 4:
        return pts

    def d(p, a, b):
        ax, ay = a; bx, by = b; px, py = p
        dx, dy = bx - ax, by - ay; l = dx * dx + dy * dy
        if l == 0:
            return math.hypot(px - ax, py - ay)
        t = max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / l))
        return math.hypot(px - ax - t * dx, py - ay - t * dy)

    def rec(s, e):
        mx, ix = 0, -1
        for i in range(s + 1, e):
            v = d(pts[i], pts[s], pts[e])
            if v > mx:
                mx, ix = v, i
        return rec(s, ix)[:-1] + rec(ix, e) if mx > tol else [pts[s], pts[e]]

    return rec(0, len(pts) - 1)


def area(p):
    return abs(sum(p[i][0] * p[i - 1][1] - p[i - 1][0] * p[i][1] for i in range(len(p)))) / 2


# ------------------------------------------------------------------ données
B = []
seen = set()
for f in sorted(glob.glob(os.path.join(RAW, 'bat_*.json'))):
    for ft in json.load(open(f))['features']:
        g = ft['geometry']
        if not g:
            continue
        for poly in g['coordinates']:
            o = poly[0]
            cx = sum(c[0] for c in o) / len(o); cy = sum(c[1] for c in o) / len(o)
            if not inb(cx, cy, PAD):
                continue
            k = (round(cx), round(cy))
            if k in seen:
                continue
            seen.add(k)
            ring = simp([L(c) for c in o], 0.8)
            if ring[0] == ring[-1]:
                ring = ring[:-1]
            if len(ring) < 3 or area(ring) < 12:
                continue
            h = ft['properties'].get('hauteur') or 8
            B.append({'r': ring, 'c': (cx - X0, Y1 - cy), 'a': area(ring), 'h': min(float(h), 40)})

roads = []
for ft in json.load(open(os.path.join(RAW, 'troncon_de_route.json')))['features']:
    p = ft['properties']; cs = ft['geometry']['coordinates']
    if not any(inb(c[0], c[1], PAD) for c in cs) or (p.get('nature') or '') in ('Sentier', 'Escalier'):
        continue
    imp = str(p.get('importance') or '5')
    roads.append((int(imp) if imp.isdigit() else 6, simp([L(c) for c in cs], 0.6)))

water = []
for ft in json.load(open(os.path.join(RAW, 'surface_hydrographique.json')))['features']:
    for poly in ft['geometry']['coordinates']:
        if any(inb(c[0], c[1], 2000) for c in poly[0]):
            water.append([simp([L(c) for c in r], 1) for r in poly])
veg = []
for ft in json.load(open(os.path.join(RAW, 'zone_de_vegetation.json')))['features']:
    for poly in ft['geometry']['coordinates']:
        if any(inb(c[0], c[1], PAD) for c in poly[0]):
            veg.append([simp([L(c) for c in r], 1) for r in poly])

# ------------------------------------------------------------------ biens
slots = {}
used = set()
for key, pl in PLACES.items():
    lx, ly = pl['x'] - X0, Y1 - pl['y']
    if not (0 < lx < W and 0 < ly < H):
        sys.exit(f'{key} est hors du cadre')
    out = []
    if pl.get('marker'):
        for i in range(pl['slots']):
            ox = lx + (i - (pl['slots'] - 1) / 2) * 14
            out.append({'r': [(ox - 5, ly - 2.2), (ox + 5, ly - 2.2), (ox + 5, ly + 2.2), (ox - 5, ly + 2.2)], 'c': (ox, ly), 'h': 3.2, 'marker': True})
    else:
        cands = sorted((i for i, b in enumerate(B) if 70 < b['a'] < 1500 and i not in used),
                       key=lambda i: (B[i]['c'][0] - lx) ** 2 + (B[i]['c'][1] - ly) ** 2)
        for i in cands[:pl['slots']]:
            used.add(i)
            b = B[i]
            out.append({'r': b['r'], 'c': b['c'], 'h': max(b['h'], 9) * 1.15})
    slots[key] = out

# ------------------------------------------------------------------ projection
TH = math.radians(-28); SQ = 0.58; HK = 1.6
CX, CY = W / 2, H / 2


def P(x, y, z=0):
    dx, dy = x - CX, y - CY
    rx = dx * math.cos(TH) - dy * math.sin(TH)
    ry = dx * math.sin(TH) + dy * math.cos(TH)
    return (rx, ry * SQ - z * HK)


cs = [P(0, 0), P(W, 0), P(0, H), P(W, H)]
VW = (max(c[0] for c in cs) - min(c[0] for c in cs)) * 0.78
VH = VW / 1.63
VX = -VW / 2
VY = -VH / 2 - 75


def pp(pts):
    return 'M' + 'L'.join(f'{x:.0f},{y:.0f}' for x, y in pts) + 'Z'


def inview(c):
    x, y = P(*c)
    return VX - 120 < x < VX + VW + 120 and VY - 120 < y < VY + VH + 160


def solid(b, h):
    """Murs (triés de l'arrière vers l'avant) puis toit : liste de (0 clair | 1 sombre | 2 toit, chemin)."""
    r = b['r']; n = len(r); walls = []
    for i in range(n):
        a, c = r[i], r[(i + 1) % n]
        pa, pc = P(*a), P(*c)
        walls.append(((pa[1] + pc[1]) / 2, 0 if pc[0] - pa[0] > 0 else 1, pp([pa, pc, P(c[0], c[1], h), P(a[0], a[1], h)])))
    walls.sort(key=lambda w: w[0])
    return [(k, d) for _, k, d in walls] + [(2, pp([P(x, y, h) for x, y in r]))]


ROADW = {1: 16, 2: 14, 3: 12, 4: 9, 5: 6, 6: 4}
o = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{VX:.0f} {VY:.0f} {VW:.0f} {VH:.0f}">']
o.append(f'<rect x="{VX - 50:.0f}" y="{VY - 50:.0f}" width="{VW + 100:.0f}" height="{VH + 100:.0f}" fill="#e9dfca"/>')
for p in veg:
    o.append(f'<path d="{"".join(pp([P(x, y) for x, y in r]) for r in p)}" fill="#cfd9b3" fill-rule="evenodd"/>')
for p in water:
    o.append(f'<path d="{"".join(pp([P(x, y) for x, y in r]) for r in p)}" fill="#9fc3c4" fill-rule="evenodd"/>')
for imp in (6, 5, 4, 3, 2, 1):
    ds = ''.join('M' + 'L'.join(f'{a:.0f},{b:.0f}' for a, b in (P(x, y) for x, y in r)) for i, r in roads if i == imp)
    if ds:
        o.append(f'<path d="{ds}" fill="none" stroke="#f8f2e4" stroke-width="{ROADW[imp]}" stroke-linecap="round" stroke-linejoin="round"/>')
vis = [b for i, b in enumerate(B) if i not in used and inview(b['c'])]
vis.sort(key=lambda b: P(*b['c'])[1])
FILL = {0: '#ddd2bb', 1: '#c3b69b', 2: '#f7f1e3'}
for b in vis:
    for k, d in solid(b, b['h']):
        o.append(f'<path d="{d}" fill="{FILL[k]}"/>')
LAB = [('La Maine', 431905, 6713560, 1), ('Château', 432005, 6713690, 0), ('Cathédrale', 432262, 6713890, 0),
       ('Ralliement', 432550, 6713890, 0), ('Jardin du Mail', 432905, 6713935, 0)]
for txt, X, Y, w in LAB:
    x, y = P(X - X0, Y1 - Y)
    o.append(f'<text x="{x:.0f}" y="{y:.0f}" font-family="Inter, system-ui, sans-serif" font-size="30" font-weight="{500 if w else 700}"'
             f' font-style="{"italic" if w else "normal"}" fill="{"#3f6e6e" if w else "#4b4337"}" stroke="#f3ecdc" stroke-width="6"'
             f' paint-order="stroke" text-anchor="middle">{txt}</text>')
o.append('</svg>')
with open(os.path.join(ROOT, 'public/angers-3d.svg'), 'w', encoding='utf-8') as f:
    f.write(''.join(o))

ts = ['// Généré par tools/angers/generate.py : ne pas modifier à la main.',
      '// Bâtiments des biens de la carte d\'Angers, en projection 3D (même repère que public/angers-3d.svg).',
      '/** k : 0 mur clair, 1 mur sombre, 2 toit. depth : ordre d\'affichage. pin : sommet du bâtiment. */',
      'export interface Slot { depth: number; pin: [number, number]; parts: [number, string][]; marker?: boolean }',
      f'export const VIEW = {{ x: {VX:.0f}, y: {VY:.0f}, w: {VW:.0f}, h: {VH:.0f} }};',
      'export const SLOTS: Record<string, Slot[]> = {']
for key, out in slots.items():
    items = []
    for b in out:
        top = P(b['c'][0], b['c'][1], b['h'])
        items.append(json.dumps({'depth': round(P(*b['c'])[1]), 'pin': [round(top[0]), round(top[1])],
                                 'parts': solid(b, b['h']), **({'marker': True} if b.get('marker') else {})}, separators=(',', ':')))
    ts.append(f'  {json.dumps(key)}: [{",".join(items)}],')
ts.append('};')
with open(os.path.join(ROOT, 'src/ui/angers/slots.ts'), 'w', encoding='utf-8') as f:
    f.write('\n'.join(ts) + '\n')
print(f'{len(vis)} bâtiments, {sum(len(v) for v in slots.values())} emplacements de biens, '
      f'{os.path.getsize(os.path.join(ROOT, "public/angers-3d.svg")) // 1024} Ko de fond')
