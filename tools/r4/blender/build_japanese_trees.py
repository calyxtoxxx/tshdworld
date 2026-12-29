# R4 Japanese tree asset builder — real Blender geometry: branching skeletons, tapered tubes with scanned bark
# UVs, and true 3D leaf / needle geometry (no alpha cards). Exports multi-LOD GLBs + .blend files for Cycles studies.
# Usage: blender -b --python tools/r4/blender/build_japanese_trees.py -- --species keyaki [--lods 0,1,2]
import bpy, math, random, sys, os, json, time
from mathutils import Vector, Quaternion

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
TEX_ROOT = os.path.join(ROOT, 'public', 'assets', 'textures')
LEAF_ROOT = os.path.join(ROOT, 'tools', 'r4', 'assets')
OUT_GLB = os.path.join(ROOT, 'tools', 'r4', 'assets', 'models')
OUT_BLEND = os.path.join(ROOT, 'docs', 'r4', 'blender')
os.makedirs(OUT_GLB, exist_ok=True); os.makedirs(OUT_BLEND, exist_ok=True)

def parse_args():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    out = {'species': 'keyaki', 'lods': '0,1,2', 'seed': '0'}
    i = 0
    while i < len(argv):
        if argv[i].startswith('--'):
            out[argv[i][2:]] = argv[i + 1] if i + 1 < len(argv) else ''
            i += 2
        else: i += 1
    return out
ARGS = parse_args()
TAU = math.pi * 2

# ----------------------------------------------------------------------------- geometry accumulation
class Geo:
    def __init__(self, name):
        self.name = name; self.verts = []; self.faces = []; self.uv = []; self.col = []
    def add_vert(self, co, uv, col):
        self.verts.append((co[0], co[1], co[2])); self.uv.append((uv[0], uv[1])); self.col.append((col[0], col[1], col[2], 1.0))
        return len(self.verts) - 1
    def add_face(self, a, b, c):
        self.faces.append((a, b, c))

def lerp(a, b, t): return a + (b - a) * t
def clamp(x, a=0.0, b=1.0): return min(b, max(a, x))

def point_tangent(pts, t):
    t = clamp(t, 0.0, 1.0) * (len(pts) - 1)
    i = min(len(pts) - 2, int(t)); f = t - i
    p = pts[i].lerp(pts[i + 1], f)
    tg = (pts[i + 1] - pts[i]).normalized()
    return p, tg

def make_path(start, direction, length, npts, rng, bend_target=None, bend_amt=0.0, wobble=0.0):
    pts = [start.copy()]; d = direction.normalized(); seg = length / max(1, npts - 1)
    for i in range(1, npts):
        if bend_target is not None and bend_amt:
            d = (d + (bend_target.normalized() - d) * (bend_amt / (npts - 1))).normalized()
        if wobble:
            d = (d + Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1))) * wobble).normalized()
        pts.append(pts[-1] + d * seg)
    return pts

def tube(geo, pts, r0, r1, radial, tile_u, tile_v, v_off=0.0, flare=0.0, flare_h=0.4, col=(1, 1, 1)):
    n = len(pts)
    if n < 2: return
    ts = []
    for i in range(n):
        if i == 0: t = (pts[1] - pts[0]).normalized()
        elif i == n - 1: t = (pts[-1] - pts[-2]).normalized()
        else: t = (pts[i + 1] - pts[i - 1]).normalized()
        ts.append(t)
    ref = Vector((0, 0, 1)) if abs(ts[0].z) < 0.9 else Vector((1, 0, 0))
    nrm = ts[0].cross(ref).normalized()
    cum = 0.0; prev = None
    for i, (p, t) in enumerate(zip(pts, ts)):
        if i > 0:
            cum += (p - pts[i - 1]).length
            q = ts[i - 1].rotation_difference(t)
            nrm = q @ nrm
            nrm = (nrm - t * nrm.dot(t)).normalized()
        b = t.cross(nrm)
        frac = i / (n - 1)
        r = lerp(r0, r1, frac)
        if flare > 0: r *= 1.0 + flare * math.exp(-max(0.0, cum) / flare_h)
        base_idx = len(geo.verts)
        circ = TAU * r
        urep = max(1, int(round(circ / tile_u)))
        shade = col[0] * (0.86 + 0.14 * frac) * (1.0 - 0.10 * (1.0 if i == 0 else 0.0))
        for j in range(radial + 1):
            th = TAU * j / radial
            off = nrm * math.cos(th) + b * math.sin(th)
            co = p + off * r
            geo.add_vert(co, (j / radial * urep, v_off + cum / tile_v), (shade, shade * 0.98, shade * 0.95))
        if prev is not None:
            for j in range(radial):
                a = prev + j; b1 = prev + j + 1; c = base_idx + j; d = base_idx + j + 1
                geo.add_face(a, b1, c); geo.add_face(b1, d, c)
        prev = base_idx

# ----------------------------------------------------------------------------- leaves
LEAF_SHAPES = [
    # t, width fraction along blade (0..1 of half width)
    [0.0, 0.38, 0.78, 1.0], [0.05, 0.86, 0.62, 0.03],
]
def add_leaf_mesh(geo, pos, ydir, xdir, length, width_ratio, color, rng, detail=0, fold=0.20, arch=0.30, droop=0.0):
    y = ydir.normalized()
    x = (xdir - y * xdir.dot(y))
    if x.length < 1e-5: x = y.cross(Vector((0, 0, 1)) if abs(y.z) < 0.9 else Vector((1, 0, 0)))
    x.normalize(); n = x.cross(y).normalized()
    half = length * width_ratio * 0.5
    if detail >= 2:
        # diamond (2 tris) for distant LODs
        base = pos; tip = pos + y * length + Vector((0, 0, -droop * length)) + n * (-arch * length * 0.4)
        mid = pos + y * (length * 0.46) + n * (fold * half * 0.3)
        l = mid - x * half; r = mid + x * half
        i0 = geo.add_vert(base, (0.5, 0.0), color); i1 = geo.add_vert(l, (0.08, 0.46), color); i2 = geo.add_vert(r, (0.92, 0.46), color); i3 = geo.add_vert(tip, (0.5, 1.0), color)
        geo.add_face(i0, i1, i3); geo.add_face(i0, i3, i2)
        return
    if detail == 1:
        ts = [0.0, 0.50, 1.0]; ws = [0.05, 0.80, 0.03]
    else:
        ts = LEAF_SHAPES[0]; ws = LEAF_SHAPES[1]
    rows = []
    for t, wf in zip(ts, ws):
        w = half * wf
        # arch droops toward tip; curl folds edges up/down around midrib; droop bends whole blade downward
        base_curve = n * (fold * w * 0.15) - n * (arch * length * t * t) + Vector((0, 0, -droop * length * t * t))
        c = pos + y * (length * t) + base_curve
        l = c - x * w + n * (fold * w)
        r = c + x * w + n * (fold * w)
        cl = tuple(min(1.0, v * (0.90 + 0.10 * t)) for v in color)
        rows.append((geo.add_vert(l, (0.5 - 0.48 * wf, t), cl), geo.add_vert(c, (0.5, t), color), geo.add_vert(r, (0.5 + 0.48 * wf, t), cl)))
    for i in range(len(rows) - 1):
        l0, c0, r0 = rows[i]; l1, c1, r1 = rows[i + 1]
        geo.add_face(l0, c0, l1); geo.add_face(c0, c1, l1)
        geo.add_face(c0, r0, c1); geo.add_face(r0, r1, c1)

def leaf_tint(rng, base=(1.0, 1.0, 1.0)):
    h = rng.uniform(-1, 1); v = rng.uniform(0.80, 1.10); y = rng.uniform(-0.4, 0.5)
    r = v * (1.0 + 0.09 * h + 0.05 * y) * base[0]
    g = v * (1.0 + 0.04 * y) * base[1]
    b = v * (1.0 - 0.07 * h - 0.08 * y) * base[2]
    return (clamp(r, 0.6, 1.25), clamp(g, 0.65, 1.2), clamp(b, 0.55, 1.15))

# ----------------------------------------------------------------------------- broadleaf skeleton
def build_broadleaf(spec, seed):
    rng = random.Random(seed)
    H = spec['height']; tH = spec['trunkH']; tR = spec['trunkR']
    branches = []  # dict: pts, r0, r1, level, v_off, flare, flare_h
    # trunk
    lean = Vector((spec.get('leanX', 0.18), spec.get('leanZ', 0.05), 0.0))
    tdir = Vector((lean.x, lean.y, 1.0)).normalized()
    trunk_len = tH + 0.25
    trunk_pts = make_path(Vector((0, 0, -0.25)), tdir, trunk_len, spec.get('trunkPts', 7), rng,
                          bend_target=Vector((spec.get('topLeanX', 0.10), 0.02, 1.0)), bend_amt=spec.get('trunkBend', 0.35), wobble=0.035)
    trunk_r0 = tR; trunk_r1 = tR * spec.get('trunkTaper', 0.62)
    branches.append({'pts': trunk_pts, 'r0': trunk_r0, 'r1': trunk_r1, 'level': 0, 'v_off': 0.0, 'flare': spec.get('flare', 0.5), 'flare_h': spec.get('flareH', 0.45)})
    # buttress roots
    for i in range(spec.get('roots', 5)):
        a = i * TAU / spec.get('roots', 5) + rng.uniform(-0.35, 0.35)
        out = Vector((math.cos(a), math.sin(a), 0.0))
        st = Vector((out.x * trunk_r0 * 0.45, out.y * trunk_r0 * 0.45, 0.10 + rng.uniform(-0.02, 0.04)))
        L = rng.uniform(0.55, 1.05) * spec.get('rootLen', 1.0)
        pts = make_path(st, (out * 1.0 + Vector((0, 0, -0.30))).normalized(), L, 4, rng, bend_target=(out + Vector((0, 0, -0.45))).normalized(), bend_amt=0.6, wobble=0.08)
        branches.append({'pts': pts, 'r0': trunk_r0 * rng.uniform(0.20, 0.28), 'r1': 0.012, 'level': 0, 'v_off': rng.random() * 3, 'flare': 0.0, 'flare_h': 1})
    # main limbs
    nLimbs = spec['limbs']; limb_start = spec.get('limbStart', 0.86); limb_step = spec.get('limbStep', 0.10)
    golden = 2.399963
    shoot_list = []
    twig_list = []
    limb_specs = []
    for i in range(nLimbs):
        f = clamp(limb_start - i * limb_step + rng.uniform(-0.025, 0.025), 0.42, 1.0)
        p, tg = point_tangent(trunk_pts, f)
        az = i * golden + rng.uniform(-0.35, 0.35) + spec.get('azOff', 0.0)
        pol = math.radians(spec['limbAngle'] + (1.0 - f) * spec.get('limbLowerSpread', 14.0) + rng.uniform(-7, 7))
        d = Vector((math.cos(az) * math.sin(pol), math.sin(az) * math.sin(pol), math.cos(pol)))
        limb_len = H * spec['limbLen'] * (0.86 + 0.28 * rng.random()) * (0.88 + 0.22 * f)
        r_at = lerp(trunk_r0, trunk_r1, f) * spec.get('limbR', 0.66)
        bend_t = Vector((math.cos(az) * 0.35, math.sin(az) * 0.35, 1.0) if spec.get('vase', 0.7) > 0.4 else Vector((math.cos(az), math.sin(az), spec.get('limbTipZ', 0.15))))
        pts = make_path(p + d * 0.04, d, limb_len, 6, rng, bend_target=bend_t, bend_amt=spec.get('limbBend', 0.75), wobble=0.05)
        b = {'pts': pts, 'r0': r_at, 'r1': r_at * 0.22, 'level': 1, 'v_off': rng.random() * 3, 'flare': 0.0, 'flare_h': 1}
        branches.append(b); limb_specs.append((pts, limb_len, r_at, az))
        # secondary branches
        nSec = spec['branches']
        for k in range(nSec):
            tt = lerp(0.30, 0.96, (k + rng.uniform(0.15, 0.85)) / nSec)
            sp, stg = point_tangent(pts, tt)
            up = Vector((0, 0, 1))
            side = stg.cross(up)
            if side.length < 1e-3: side = Vector((1, 0, 0))
            side.normalize()
            alt = 1 if k % 2 == 0 else -1
            out = Vector((sp.x, sp.y, 0.0))
            if out.length < 1e-3: out = Vector((math.cos(az), math.sin(az), 0.0))
            out.normalize()
            sec_dir = (stg * spec.get('secFwd', 0.50) + side * alt * spec.get('secSide', 0.85) + up * spec.get('secUp', 0.30) + out * 0.25).normalized()
            sec_len = limb_len * spec['branchLen'] * (0.72 + 0.5 * rng.random()) * (1.0 - 0.30 * tt)
            sec_r = lerp(r_at, r_at * 0.22, tt) * 0.46
            sec_pts = make_path(sp, sec_dir, sec_len, 5, rng, bend_target=(out * 0.55 + up * spec.get('secBendUp', 0.65) + side * alt * 0.25).normalized(), bend_amt=spec.get('secBend', 0.65), wobble=0.075)
            branches.append({'pts': sec_pts, 'r0': sec_r, 'r1': max(0.004, sec_r * 0.22), 'level': 2, 'v_off': rng.random() * 3, 'flare': 0.0, 'flare_h': 1})
            # tertiary twigs
            nTw = spec['twigs']
            for m in range(nTw):
                t2 = lerp(0.24, 0.98, (m + rng.uniform(0.1, 0.9)) / nTw)
                tp, ttg = point_tangent(sec_pts, t2)
                side2 = ttg.cross(up)
                if side2.length < 1e-3: side2 = side.copy()
                side2.normalize()
                alt2 = 1 if (m + k) % 2 == 0 else -1
                tw_dir = (ttg * 0.55 + side2 * alt2 * 0.85 + up * (spec.get('twigUp', 0.22) + rng.uniform(-0.15, 0.25)) + out * 0.30).normalized()
                tw_len = sec_len * spec['twigLen'] * (0.68 + 0.48 * rng.random()) * (1.0 - 0.18 * t2)
                tw_r = lerp(sec_r, max(0.004, sec_r * 0.22), t2) * 0.42
                tw_pts = make_path(tp, tw_dir, tw_len, 4, rng, bend_target=(out * 0.45 + up * spec.get('twigBendUp', 0.35) + side2 * alt2 * 0.35).normalized(), bend_amt=spec.get('twigBend', 0.6), wobble=0.11)
                branches.append({'pts': tw_pts, 'r0': max(0.0045, tw_r), 'r1': 0.0022, 'level': 3, 'v_off': rng.random() * 3, 'flare': 0.0, 'flare_h': 1})
                twig_list.append({'pts': tw_pts, 'rng': rng.random(), 'out': out.copy()})
                # leaf shoots
                nSh = spec['shoots']
                for q in range(nSh):
                    t3 = lerp(0.18, 1.0, (q + rng.uniform(0.1, 0.9)) / nSh)
                    shp, shtg = point_tangent(tw_pts, t3)
                    side3 = shtg.cross(up)
                    if side3.length < 1e-3: side3 = side2.copy()
                    side3.normalize()
                    alt3 = 1 if (q + m) % 2 == 0 else -1
                    sh_dir = (shtg * 0.5 + side3 * alt3 * 0.75 + up * (rng.uniform(0.05, 0.35)) + out * 0.25).normalized()
                    sh_len = rng.uniform(spec.get('shootLenMin', 0.34), spec.get('shootLenMax', 0.62))
                    sh_pts = make_path(shp, sh_dir, sh_len, 3, rng, bend_target=(sh_dir + Vector((0, 0, spec.get('shootDroop', -0.12)))).normalized(), bend_amt=0.3, wobble=0.08)
                    branches.append({'pts': sh_pts, 'r0': 0.0026, 'r1': 0.0010, 'level': 4, 'v_off': 0.0, 'flare': 0.0, 'flare_h': 1})
                    shoot_list.append({'pts': sh_pts, 'rng': rng.random(), 'out': out.copy()})
    return {'branches': branches, 'shoots': shoot_list, 'twigs': twig_list, 'height': H, 'spec': spec}

def _emit_along(geo_leaf, pts, out, spacing, density, detail, spec, rng, t0=0.08, size_scale=1.0, opt=0.0):
    count = 0
    total_len = sum((pts[i + 1] - pts[i]).length for i in range(len(pts) - 1))
    n = max(2, int(total_len / spacing))
    for k in range(n):
        keep = rng.random() < density
        # deterministic draws in fixed order (so LOD subsets are consistent)
        t = lerp(t0, 1.0, (k + rng.uniform(0.0, 0.95)) / n)
        spin = k * 2.399963 + rng.uniform(-0.5, 0.5)
        roll = rng.uniform(-0.6, 0.6); pitch = rng.uniform(-0.45, 0.4)
        size = spec['leafLen'] * size_scale * (1.28 if detail >= 2 else 1.0) * rng.uniform(0.72, 1.18) * (0.82 + 0.25 * (1.0 - t * 0.4))
        tint = leaf_tint(rng, spec.get('leafTint', (1.0, 1.0, 1.0)))
        if not keep: continue
        p, tg = point_tangent(pts, t)
        up = Vector((0, 0, 1))
        side = tg.cross(up)
        if side.length < 1e-3: side = Vector((1, 0, 0))
        side.normalize()
        up2 = side.cross(tg).normalized()
        radial = side * math.cos(spin) + up2 * math.sin(spin)
        # leaves point outward from the shoot, slightly forward, with natural droop
        ydir = (radial * 1.0 + tg * 0.36 + out * (0.20 + opt) + Vector((0, 0, pitch * 0.25 - 0.06))).normalized()
        xdir = ydir.cross(Vector((0, 0, 1)))
        if xdir.length < 1e-3: xdir = side.copy()
        xdir.normalize()
        q = Quaternion(ydir, roll)
        xdir = q @ xdir
        add_leaf_mesh(geo_leaf, p + radial * 0.004, ydir, xdir, size, spec['leafWidth'], tint, rng, detail=detail,
                      fold=spec.get('leafFold', 0.20), arch=spec.get('leafArch', 0.30), droop=spec.get('leafDroop', 0.10))
        count += 1
    return count

def emit_broadleaf_leaves(geo_leaf, tree, density, detail, seed):
    spec = tree['spec']; shoots = tree['shoots']; twigs = tree.get('twigs', [])
    count = 0
    for si, sh in enumerate(shoots):
        rng = random.Random(seed * 9973 + si * 131 + 7)
        count += _emit_along(geo_leaf, sh['pts'], sh['out'], spec['leafSpacing'], density, detail, spec, rng, t0=0.06, size_scale=1.0)
    if twigs:
        for ti, tw in enumerate(twigs):
            rng = random.Random(seed * 4993 + ti * 197 + 17)
            count += _emit_along(geo_leaf, tw['pts'], tw['out'], spec.get('twigSpacing', 0.075), density * 0.85, detail, spec, rng, t0=0.28, size_scale=1.06, opt=0.08)
    return count

# ----------------------------------------------------------------------------- conifers
def add_needle(geo, base, direction, length, width, col, rng):
    d = direction.normalized()
    ref = Vector((0, 0, 1)) if abs(d.z) < 0.92 else Vector((1, 0, 0))
    side = d.cross(ref)
    if side.length < 1e-4: side = Vector((1, 0, 0))
    side.normalize()
    # random roll of the needle blade around its axis
    q = Quaternion(d, rng.uniform(0, TAU)); side = q @ side
    w = width * 0.5
    tip = base + d * length + Vector((0, 0, -length * 0.10))  # slight gravity curve at tip
    mid = base + d * (length * 0.5) + side * (w * 1.1)
    c0 = (col[0] * 0.78, col[1] * 0.80, col[2] * 0.80); c1 = (min(1.25, col[0] * 1.08), min(1.25, col[1] * 1.10), min(1.25, col[2] * 1.06))
    v0 = geo.add_vert(base - side * w, (0.1, 0.0), c0)
    v1 = geo.add_vert(mid + side * w, (0.9, 0.5), c0)
    v2 = geo.add_vert(tip, (0.5, 1.0), c1)
    geo.add_face(v0, v1, v2)

def build_sugi(spec, seed):
    rng = random.Random(seed)
    H = spec['height']; tR = spec['trunkR']
    branches = []; clusters = []
    tpts = make_path(Vector((0, 0, -0.3)), Vector((0.015, 0.0, 1.0)), H + 0.3, 16, rng, bend_target=Vector((0.02, 0.01, 1.0)), bend_amt=0.25, wobble=0.018)
    branches.append({'pts': tpts, 'r0': tR, 'r1': 0.035, 'level': 0, 'v_off': 0.0, 'flare': 0.45, 'flare_h': 0.55})
    y0 = spec['branchStart']; y1 = H - 0.7; step = spec['whorlStep']
    y = y0; wi = 0
    while y < y1:
        frac = (y - y0) / max(0.01, (y1 - y0))
        Lmax = spec['branchMax'] * (1.0 - frac) ** 0.82 + 0.45
        nb = rng.choice([4, 4, 5, 3])
        for k in range(nb):
            az = wi * 2.399 + k * TAU / nb + rng.uniform(-0.25, 0.25)
            L = Lmax * rng.uniform(0.75, 1.15)
            p, tg = point_tangent(tpts, clamp(y / (H + 0.3), 0, 1))
            out = Vector((math.cos(az), math.sin(az), 0.0))
            d = (out + Vector((0, 0, spec.get('branchRise', 0.10) + rng.uniform(-0.08, 0.10)))).normalized()
            bend = (out + Vector((0, 0, spec.get('branchDroop', -0.55)))).normalized()
            bpts = make_path(p + out * 0.02, d, L, 5, rng, bend_target=bend, bend_amt=rng.uniform(0.45, 0.80), wobble=0.05)
            r0 = 0.010 + 0.018 * (L / spec['branchMax'])
            branches.append({'pts': bpts, 'r0': r0, 'r1': 0.0035, 'level': 1, 'v_off': rng.random() * 3, 'flare': 0.0, 'flare_h': 1})
            # foliage cluster attachment sites on the branch (last 65%)
            for tt in [i / spec.get('siteDensity', 11) for i in range(11)]:
                t = lerp(0.30, 1.0, tt)
                cp, ct = point_tangent(bpts, t)
                clusters.append({'p': cp, 'tg': ct, 'out': out, 'size': 1.0, 'seed': rng.random(), 'level': 1})
            # sub-branches
            nSub = 3 if L > 1.5 else 2
            for s in range(nSub):
                ts = lerp(0.25, 0.92, (s + rng.uniform(0.2, 0.8)) / nSub)
                sp, stg = point_tangent(bpts, ts)
                side = stg.cross(Vector((0, 0, 1)))
                if side.length < 1e-4: side = Vector((1, 0, 0))
                side.normalize(); alt = 1 if s % 2 == 0 else -1
                sd = (stg * 0.45 + side * alt * 0.75 + out * 0.25 + Vector((0, 0, -0.28 + rng.uniform(-0.1, 0.12)))).normalized()
                slen = L * spec.get('subLen', 0.36) * rng.uniform(0.65, 1.1)
                spts = make_path(sp, sd, slen, 3, rng, bend_target=(sd + Vector((0, 0, -0.5))).normalized(), bend_amt=0.4, wobble=0.06)
                branches.append({'pts': spts, 'r0': max(0.004, r0 * 0.45), 'r1': 0.0022, 'level': 2, 'v_off': rng.random() * 3, 'flare': 0.0, 'flare_h': 1})
                nSite = max(2, int(slen / 0.16))
                for q in range(nSite):
                    t = lerp(0.25, 1.0, (q + rng.random()) / nSite)
                    cp, ct = point_tangent(spts, t)
                    clusters.append({'p': cp, 'tg': ct, 'out': out, 'size': 0.85, 'seed': rng.random(), 'level': 2})
        y += step * rng.uniform(0.78, 1.22); wi += 1
    return {'branches': branches, 'clusters': clusters, 'height': H, 'spec': spec}

def emit_sugi_needles(geo, tree, density, detail, seed):
    spec = tree['spec']; clusters = tree['clusters']; total = 0
    for ci, cl in enumerate(clusters):
        rng = random.Random(seed * 7919 + ci * 173 + 3)
        if rng.random() > density: continue
        nN = spec['needlesPerCluster'] if detail == 0 else max(2, int(spec['needlesPerCluster'] * 0.55))
        nlen = spec['needleLen'] * cl['size']
        base_tint = leaf_tint(rng, spec.get('leafTint', (1.0, 1.0, 1.0)))
        p = cl['p']; tg = cl['tg']; out = cl['out']
        for k in range(nN):
            a = rng.uniform(0, TAU); rr = rng.uniform(0.025, 0.115) * cl['size']
            base = p + Vector((math.cos(a) * rr, math.sin(a) * rr, rng.uniform(-0.045, 0.035)))
            # direction: outward from shoot + down-drooping, with randomness
            d = (out * 0.35 + tg * rng.uniform(-0.2, 0.5) + Vector((math.cos(a), math.sin(a), -rng.uniform(0.25, 0.85)))).normalized()
            tint = leaf_tint(rng, spec.get('leafTint', (1.0, 1.0, 1.0)))
            add_needle(geo, base, d, nlen * rng.uniform(0.65, 1.25), spec['needleWidth'], tint, rng)
            total += 1
    return total

def build_akamatsu(spec, seed):
    rng = random.Random(seed)
    H = spec['height']; tR = spec['trunkR']
    branches = []; pads = []
    # leaning, S-curved trunk, forking near the top into a flat-topped irregular crown
    lean = Vector((spec.get('leanX', 0.42), spec.get('leanY', 0.08), 1.0)).normalized()
    tlen = H * 0.58
    tpts = make_path(Vector((0, 0, -0.3)), lean, tlen + 0.3, 9, rng, bend_target=Vector((-spec.get('leanX', 0.42) * 0.35, 0.0, 1.0)), bend_amt=0.55, wobble=0.04)
    branches.append({'pts': tpts, 'r0': tR, 'r1': tR * 0.42, 'level': 0, 'v_off': 0.0, 'flare': 0.42, 'flare_h': 0.45})
    # scaffold limbs
    limbs = []
    scaf = spec.get('scaffolds', 4)
    for i in range(scaf):
        f = clamp(0.98 - i * 0.11 + rng.uniform(-0.02, 0.02), 0.55, 1.0)
        p, tg = point_tangent(tpts, f)
        az = i * 2.399 + rng.uniform(-0.3, 0.3) + spec.get('azOff', 0.0)
        pol = math.radians(spec.get('limbAngle', 62.0) + rng.uniform(-10, 10))
        out = Vector((math.cos(az), math.sin(az), 0.0)); d = (out * math.sin(pol) + Vector((0, 0, math.cos(pol)))).normalized()
        L = spec.get('limbLen', 0.44) * H * rng.uniform(0.85, 1.15)
        r0 = lerp(tR, tR * 0.42, f) * 0.62
        bend = (out * 1.0 + Vector((0, 0, spec.get('limbTipZ', 0.05) + rng.uniform(-0.15, 0.15)))).normalized()
        lpts = make_path(p + d * 0.03, d, L, 6, rng, bend_target=bend, bend_amt=rng.uniform(0.55, 0.85), wobble=0.06)
        branches.append({'pts': lpts, 'r0': r0, 'r1': r0 * 0.22, 'level': 1, 'v_off': rng.random() * 3, 'flare': 0.0, 'flare_h': 1})
        limbs.append((lpts, L, r0, out))
        pads.append({'p': lpts[-1] + Vector((0, 0, 0.12)), 'r': rng.uniform(0.42, 0.56) * spec.get('padScale', 1.0), 'seed': rng.random(), 'flat': 0.42})
        # secondary limbs
        nSec = spec.get('secondaries', 3)
        for s in range(nSec):
            ts = lerp(0.42, 0.93, (s + rng.uniform(0.1, 0.9)) / nSec)
            sp, stg = point_tangent(lpts, ts)
            side = stg.cross(Vector((0, 0, 1)))
            if side.length < 1e-4: side = Vector((1, 0, 0))
            side.normalize(); alt = 1 if s % 2 == 0 else -1
            sd = (stg * 0.55 + side * alt * 0.8 + out * 0.2 + Vector((0, 0, 0.10 + rng.uniform(-0.18, 0.22)))).normalized()
            slen = L * rng.uniform(0.36, 0.56)
            sr0 = lerp(r0, r0 * 0.22, ts) * 0.56
            spts = make_path(sp, sd, slen, 4, rng, bend_target=(sd + out * 0.3 + Vector((0, 0, rng.uniform(-0.25, 0.1)))).normalized(), bend_amt=0.4, wobble=0.07)
            branches.append({'pts': spts, 'r0': sr0, 'r1': max(0.006, sr0 * 0.25), 'level': 2, 'v_off': rng.random() * 3, 'flare': 0.0, 'flare_h': 1})
            pads.append({'p': spts[-1] + Vector((0, 0, 0.10)), 'r': rng.uniform(0.32, 0.46) * spec.get('padScale', 1.0), 'seed': rng.random(), 'flat': 0.45})
            # a mid-pad on the secondary
            mp, _ = point_tangent(spts, 0.55)
            pads.append({'p': mp + Vector((0, 0, 0.14)), 'r': rng.uniform(0.24, 0.36) * spec.get('padScale', 1.0), 'seed': rng.random(), 'flat': 0.48})
    return {'branches': branches, 'pads': pads, 'height': H, 'spec': spec}

def emit_pine_needles(geo, tree, density, detail, seed):
    spec = tree['spec']; pads = tree['pads']; total = 0
    for pi, pad in enumerate(pads):
        rng = random.Random(seed * 6151 + pi * 211 + 11)
        if rng.random() > density: continue
        nN = spec['needlesPerPad'] if detail == 0 else int(spec['needlesPerPad'] * 0.50)
        r = pad['r']; flat = pad['flat']; c = pad['p']
        for k in range(nN):
            # sample point in flattened ellipsoid (bias to outer shell)
            while True:
                x = rng.uniform(-1, 1); y = rng.uniform(-1, 1); z = rng.uniform(-1, 1)
                if x * x + y * y + z * z <= 1.0: break
            rad = rng.uniform(0.45, 1.0)
            off = Vector((x * rad, y * rad, z * rad * flat)) * r
            base = c + off
            # needles point outward/upward from the pad surface, with drooping fuzz
            d = (Vector((x, y, z * flat + 0.35)) + Vector((rng.uniform(-0.5, 0.5), rng.uniform(-0.5, 0.5), rng.uniform(-0.6, 0.35)))).normalized()
            tint = leaf_tint(rng, spec.get('leafTint', (1.0, 1.0, 1.0)))
            add_needle(geo, base, d, spec['needleLen'] * rng.uniform(0.7, 1.25), spec['needleWidth'], tint, rng)
            total += 1
    return total

# ----------------------------------------------------------------------------- materials
def load_image(path, colorspace='sRGB'):
    img = bpy.data.images.load(path, check_existing=True)
    try: img.colorspace_settings.name = colorspace
    except Exception: pass
    return img

def make_bark_material(name, tex_id, tile):
    mat = bpy.data.materials.new(name); mat.use_nodes = True
    nt = mat.node_tree; nodes = nt.nodes; links = nt.links
    bsdf = nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value = 0.92
    if 'Specular IOR Level' in bsdf.inputs: bsdf.inputs['Specular IOR Level'].default_value = 0.35
    diff = os.path.join(TEX_ROOT, tex_id, 'diff.jpg')
    if os.path.exists(diff):
        t = nodes.new('ShaderNodeTexImage'); t.image = load_image(diff, 'sRGB'); t.location = (-420, 220)
        links.new(t.outputs['Color'], bsdf.inputs['Base Color'])
    nrm = os.path.join(TEX_ROOT, tex_id, 'nor_gl.jpg')
    if os.path.exists(nrm):
        tn = nodes.new('ShaderNodeTexImage'); tn.image = load_image(nrm, 'Non-Color'); tn.location = (-620, -160)
        nm = nodes.new('ShaderNodeNormalMap'); nm.location = (-300, -160); nm.inputs['Strength'].default_value = 1.0
        links.new(tn.outputs['Color'], nm.inputs['Color']); links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    mat.use_backface_culling = False
    return mat

def make_leaf_material(name, leaf_tex, roughness=0.62, translucency=0.0):
    mat = bpy.data.materials.new(name); mat.use_nodes = True
    nt = mat.node_tree; nodes = nt.nodes; links = nt.links
    bsdf = nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value = roughness
    if 'Specular IOR Level' in bsdf.inputs: bsdf.inputs['Specular IOR Level'].default_value = 0.42
    t = nodes.new('ShaderNodeTexImage'); t.image = load_image(leaf_tex, 'sRGB'); t.location = (-520, 180)
    vc = nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'Col'; vc.location = (-520, -80)
    mix = nodes.new('ShaderNodeMixRGB'); mix.blend_type = 'MULTIPLY'; mix.inputs[0].default_value = 1.0; mix.location = (-230, 120)
    links.new(t.outputs['Color'], mix.inputs[1]); links.new(vc.outputs['Color'], mix.inputs[2])
    links.new(mix.outputs[0], bsdf.inputs['Base Color'])
    mat.use_backface_culling = False
    return mat

# ----------------------------------------------------------------------------- species specs
SPECS = {
    'keyaki': dict(
        species='keyaki', bark_id='japanese_zelkova_bark', bark_tile=(1.8, 1.8), leaf_tex='leaf_keyaki.png',
        height=11.6, trunkH=3.3, trunkR=0.31, trunkPts=7, trunkTaper=0.64, flare=0.52, flareH=0.45, roots=5, rootLen=1.0,
        limbs=6, limbStart=0.92, limbStep=0.10, limbAngle=42, limbLowerSpread=20, limbLen=0.40, limbR=0.56, limbBend=0.85, vase=1.0,
        branches=6, branchLen=0.39, secFwd=0.50, secSide=0.85, secUp=0.32, secBendUp=0.7, secBend=0.72,
        twigs=6, twigLen=0.37, twigUp=0.26, twigBendUp=0.42, twigBend=0.65,
        shoots=7, shootLenMin=0.40, shootLenMax=0.82, shootDroop=-0.10,
        leafSpacing=0.025, twigSpacing=0.055, leafLen=0.125, leafWidth=0.48, leafFold=0.20, leafArch=0.30, leafDroop=0.08, leafTint=(1.0, 1.0, 0.96),
        leaf_rough=0.58, lods={'lod0_density': 1.0, 'lod1_density': 0.34, 'lod2_density': 0.18},
        radial={0: (14, 9, 6), 1: (8, 6, 4), 2: (5, 4, 3), 3: (4, 3, 2), 4: (2, 2, 2)},
    ),
    'sakura': dict(
        species='sakura', bark_id='sakura_bark', bark_tile=(1.6, 1.6), leaf_tex='leaf_sakura.png',
        height=7.9, trunkH=1.75, trunkR=0.19, trunkPts=6, trunkTaper=0.68, flare=0.36, flareH=0.32, roots=5, rootLen=0.8,
        limbs=5, limbStart=0.95, limbStep=0.11, limbAngle=50, limbLowerSpread=10, limbLen=0.46, limbR=0.58, limbBend=0.8, vase=0.2, limbTipZ=0.08,
        branches=6, branchLen=0.44, secFwd=0.55, secSide=0.82, secUp=0.34, secBendUp=0.52, secBend=0.55,
        twigs=6, twigLen=0.42, twigUp=0.20, twigBendUp=0.30, twigBend=0.45,
        shoots=7, shootLenMin=0.34, shootLenMax=0.68, shootDroop=-0.30,
        leafSpacing=0.025, twigSpacing=0.055, leafLen=0.105, leafWidth=0.52, leafFold=0.24, leafArch=0.34, leafDroop=0.12, leafTint=(0.98, 1.02, 0.90),
        leaf_rough=0.50, lods={'lod0_density': 1.0, 'lod1_density': 0.34, 'lod2_density': 0.18},
        radial={0: (13, 8, 6), 1: (7, 5, 4), 2: (5, 4, 3), 3: (4, 3, 2), 4: (2, 2, 2)},
    ),
    'sugi': dict(
        species='sugi', bark_id='japanese_cedar_bark', bark_tile=(1.0, 2.0), leaf_tex='leaf_sugi.png',
        height=16.8, trunkR=0.42, branchStart=1.8, branchMax=3.5, whorlStep=0.50, branchRise=0.08, branchDroop=-0.62,
        subLen=0.52, siteDensity=26, needlesPerCluster=34, needleLen=0.082, needleWidth=0.0125, leafTint=(0.92, 1.0, 0.94),
        leaf_rough=0.70, lods={'lod0_density': 1.0, 'lod1_density': 0.42, 'lod2_density': 0.24},
        radial={0: (14, 8, 6), 1: (9, 6, 4), 2: (5, 4, 3)},
    ),
    'akamatsu': dict(
        species='akamatsu', bark_id='pine_bark', bark_tile=(2.0, 2.0), leaf_tex='leaf_pine.png',
        height=8.8, trunkR=0.27, leanX=0.40, leanY=0.08, scaffolds=4, limbAngle=66, limbLen=0.44, limbTipZ=0.04,
        secondaries=4, padScale=1.42, needlesPerPad=1500, needleLen=0.104, needleWidth=0.0090, leafTint=(0.94, 1.0, 0.92),
        leaf_rough=0.66, lods={'lod0_density': 1.0, 'lod1_density': 0.50, 'lod2_density': 0.26},
        radial={0: (13, 8, 5), 1: (8, 5, 4), 2: (5, 3, 3)},
    ),
}

def build(species, lods, seed):
    spec = SPECS[species]
    t0 = time.time()
    if species == 'sugi': tree = build_sugi(spec, seed)
    elif species == 'akamatsu': tree = build_akamatsu(spec, seed)
    else: tree = build_broadleaf(spec, seed)
    print('skeleton', species, 'branches', len(tree['branches']), 'in', round(time.time() - t0, 2), 's', 'shoots/clusters', len(tree.get('shoots', tree.get('clusters', tree.get('pads', [])))))

    # materials
    for m in list(bpy.data.materials):
        if m.name.startswith(species + '_'): bpy.data.materials.remove(m)
    bark_mat = make_bark_material(species + '_bark', spec['bark_id'], spec['bark_tile'])
    leaf_mat = make_leaf_material(species + '_leaf', os.path.join(LEAF_ROOT, spec['leaf_tex']), spec.get('leaf_rough', 0.6))
    stats = {'species': species, 'seed': seed, 'lods': []}

    # clear scene objects
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)

    for lod in lods:
        t1 = time.time()
        geo_bark = Geo(species + '_bark'); geo_leaf = Geo(species + '_leaf')
        for bi, b in enumerate(tree['branches']):
            level = b['level']
            if level not in spec['radial']: continue
            rad = spec['radial'][level][min(lod, len(spec['radial'][level]) - 1)]
            pts = b['pts']
            if lod >= 2 and level >= 2 and len(pts) > 2:
                pts = [pts[0], pts[-1]]
            elif lod >= 1 and len(pts) > 4 and level >= 1:
                pts = [pts[0], pts[len(pts) // 2], pts[-1]] if lod >= 2 else pts
            tuv = spec['bark_tile']
            tube(geo_bark, pts, b['r0'], b['r1'], rad, tuv[0], tuv[1], v_off=b.get('v_off', 0.0), flare=b.get('flare', 0.0), flare_h=b.get('flare_h', 0.4))
        if species == 'sugi':
            nleaf = emit_sugi_needles(geo_leaf, tree, spec['lods']['lod%d_density' % lod], lod, seed)
        elif species == 'akamatsu':
            nleaf = emit_pine_needles(geo_leaf, tree, spec['lods']['lod%d_density' % lod], lod, seed)
        else:
            nleaf = emit_broadleaf_leaves(geo_leaf, tree, spec['lods']['lod%d_density' % lod], lod, seed)
        # create objects
        objs = []
        for geo, mat in ((geo_bark, bark_mat), (geo_leaf, leaf_mat)):
            if not geo.faces: continue
            mesh = bpy.data.meshes.new(geo.name + '_lod%d' % lod)
            mesh.from_pydata(geo.verts, [], geo.faces)
            mesh.update(calc_edges=True)
            uvl = mesh.uv_layers.new(name='UVMap')
            loops = mesh.loops
            uvs = geo.uv
            for li, l in enumerate(loops):
                vi = l.vertex_index
                uvl.data[li].uv = uvs[vi]
            col = mesh.color_attributes.new(name='Col', type='BYTE_COLOR', domain='CORNER')
            cols = geo.col
            flat = []
            for l in loops:
                c = cols[l.vertex_index]; flat.extend(c)
            col.data.foreach_set('color', flat)
            mesh.color_attributes.active_color = col
            mesh.materials.append(mat)
            for p in mesh.polygons: p.use_smooth = True
            mesh.validate()
            ob = bpy.data.objects.new(geo.name + '_lod%d' % lod, mesh)
            bpy.context.scene.collection.objects.link(ob)
            objs.append(ob)
        tris_bark = sum(len(g.faces) for g in [geo_bark])
        tris_leaf = sum(len(g.faces) for g in [geo_leaf])
        stats['lods'].append({'lod': lod, 'bark_tris': tris_bark, 'leaf_tris': tris_leaf, 'leaves': nleaf, 'verts_bark': len(geo_bark.verts), 'verts_leaf': len(geo_leaf.verts)})
        print('LOD', lod, 'bark tris', tris_bark, 'leaf tris', tris_leaf, 'leaves', nleaf, 'in', round(time.time() - t1, 2), 's')
        # export GLB per LOD
        bpy.ops.object.select_all(action='DESELECT')
        for ob in objs: ob.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        glb_path = os.path.join(OUT_GLB, species + '_lod%d.glb' % lod)
        bpy.ops.export_scene.gltf(filepath=glb_path, export_format='GLB', use_selection=True, export_apply=True,
                                  export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_active_vertex_color_when_no_material=True,
                                  export_image_format='AUTO', export_yup=True, export_normals=True, export_tangents=False)
        print('exported', glb_path, os.path.getsize(glb_path))
        if lod == 0:
            # Save a self-contained .blend project file holding the LOD0 geometry + packed textures
            try:
                bpy.ops.file.pack_all()
            except Exception as e:
                print('pack_all warning', e)
            blend_path = os.path.join(OUT_BLEND, species + '_r4.blend')
            bpy.ops.wm.save_as_mainfile(filepath=blend_path, copy=True)
            print('saved blend', blend_path)
        # remove objects (keep materials) before next lod
        for ob in objs: bpy.data.objects.remove(ob, do_unlink=True)
    # rebuild LOD0 objects for the .blend (kept as project file)
    stats['elapsed_s'] = round(time.time() - t0, 1)
    with open(os.path.join(OUT_GLB, species + '_stats.json'), 'w') as f: json.dump(stats, f, indent=2)
    print('STATS', json.dumps(stats))

if __name__ == '__main__':
    species = ARGS['species']; lods = [int(x) for x in ARGS['lods'].split(',') if x != '']; seed = int(ARGS.get('seed', '0'))
    build(species, lods, seed)
