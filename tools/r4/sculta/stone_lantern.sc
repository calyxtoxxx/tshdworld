# R4 Japanese stone lantern (toro) — hard-surface architecture kit via Sculta-Pipe (headless CSG, Z-up, metres).
_base = cyl(0.30, 0.10, 24) | move(0, 0, 0.050) | bevel(edges=top_rim, w=0.018, segs=2);
_plinth = cyl(0.245, 0.075, 24) | move(0, 0, 0.1375) | bevel(edges=top_rim, w=0.014, segs=2);
_shaft = cone(0.098, 0.082, 0.70, 20) | move(0, 0, 0.525);
_collar = cyl(0.125, 0.05, 20) | move(0, 0, 0.900) | bevel(edges=top_rim, w=0.012, segs=2);
_platform = cyl(0.265, 0.085, 24) | move(0, 0, 0.9675) | bevel(edges=top_rim, w=0.02, segs=2);
_box0 = cyl(0.205, 0.30, 6) | move(0, 0, 1.160);
_cut1 = box(0.62, 0.155, 0.17) | move(0, 0, 1.170);
_cut2 = box(0.155, 0.62, 0.17) | move(0, 0, 1.170);
_box = _box0 | cut(_cut1) | cut(_cut2);
_roofcore = cyl(0.405, 0.045, 6) | move(0, 0, 1.3325) | bevel(edges=top_rim, w=0.01, segs=1);
_roofshell = revolve([(0.415, 1.355), (0.43, 1.38), (0.395, 1.415), (0.30, 1.468), (0.19, 1.54), (0.10, 1.615), (0.058, 1.685), (0.0, 1.70)], 6);
_neck = cyl(0.05, 0.035, 12) | move(0, 0, 1.70);
_lotus = revolve([(0.0, 1.715), (0.075, 1.735), (0.09, 1.76), (0.06, 1.785), (0.02, 1.80), (0.0, 1.80)], 12);
_finial = revolve([(0.0, 1.795), (0.045, 1.815), (0.062, 1.85), (0.045, 1.885), (0.016, 1.915), (0.0, 1.955)], 12);
body = union([_base, _plinth, _shaft, _collar, _platform, _box, _roofcore, _roofshell, _neck, _lotus, _finial]) | mat("lantern_stone", color=(0.40, 0.415, 0.39), roughness=0.93) | smooth(angle=35);
_mossring = revolve([(0.305, 0.0), (0.365, 0.010), (0.35, 0.050), (0.30, 0.075)], 18) | deform("noise", amount=0.010, scale=6, seed=4) | mat("lantern_moss", color=(0.19, 0.27, 0.12), roughness=1.0) | smooth(angle=50);
lantern = union([body, _mossring]);
lantern
