#!/usr/bin/env python3
"""Compile planar land/roads into one exact, non-overlapping color partition.

This is a build-time helper. The viewer only needs the resulting JSON and Three.js.
Use: python scripts/build-rama2-surfaces.py [layout.json] [output.json]
Build dependency: pip install "shapely>=2.0,<3".

All surfaces share y=0. Layer precedence is resolved with polygon booleans BEFORE
rendering, not by tiny depth offsets or render-order tricks. Coordinates share a
5 mm precision grid. Large polygons are split at a shared 512 m grid so earcut
never has to triangulate one city-sized polygon with thousands of holes.
"""
from __future__ import annotations

import json
import hashlib
import math
import sys
import time
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if (ROOT / "deps").exists():
    sys.path.insert(0, str(ROOT / "deps"))

import shapely
from shapely.geometry import GeometryCollection, LineString, Point, Polygon, box
from shapely.ops import substring, polygonize
from shapely.strtree import STRtree

GRID = .005
TILE = 512
EMPTY = GeometryCollection()
COLORS = {
    "ground": "#919689",
    "residential": "#aaa99d",
    "industrial": "#a3aaa7",
    "concrete": "#b7b6ab",
    "field": "#7d946c",
    "park": "#648c65",
    "school": "#b7ad93",
    "temple": "#c4b59b",
    "sport": "#5e897c",
    "water_bank": "#6b8274",
    "water": "#3d7489",
    "pavement": "#aaa99e",
    "parking": "#777f7f",
    "asphalt": "#424d51",
    "median": "#b9b6a4",
    "median_green": "#769269",
    "paint_white": "#d8ddd6",
    "paint_yellow": "#d3b763",
    "sport_paint": "#d3daca",
}


def fixed(g):
    if g.is_empty:
        return EMPTY
    if not g.is_valid:
        g = shapely.make_valid(g)
    g = shapely.set_precision(g, GRID)
    # Overlay can legitimately return a polygon plus a dangling shared edge.
    # The edge carries no surface area and mixed dimensions confuse subsequent
    # precision overlays, so retain only area-bearing pieces here.
    if g.geom_type not in ("Polygon", "MultiPolygon"):
        parts = list(polygon_parts(g))
        return shapely.union_all(parts, grid_size=GRID) if parts else EMPTY
    return g


def union(gs):
    gs = [g for g in gs if not g.is_empty]
    return fixed(shapely.union_all(gs, grid_size=GRID)) if gs else EMPTY


def difference(a, b):
    return fixed(shapely.difference(a, b, grid_size=GRID)) if not a.is_empty else EMPTY


def intersect(a, b):
    return fixed(shapely.intersection(a, b, grid_size=GRID)) if not a.is_empty else EMPTY


def polygon_parts(g):
    if g.is_empty:
        return
    if g.geom_type == "Polygon":
        if g.area > 1e-6:
            yield g
    elif hasattr(g, "geoms"):
        for q in g.geoms:
            yield from polygon_parts(q)


def buffer_line(p, width, cap=2):
    return fixed(LineString(p).buffer(width / 2, cap_style=cap, join_style=2, mitre_limit=2.8))


def offset_line(line, offset):
    if not offset:
        return line
    # GEOS offset_curve preserves direction in the installed GEOS version.
    return line.offset_curve(offset, quad_segs=1, join_style=2, mitre_limit=2.8)


def line_pieces(g):
    if g.is_empty:
        return
    if g.geom_type == "LineString":
        yield g
    elif hasattr(g, "geoms"):
        for q in g.geoms:
            yield from line_pieces(q)


def paint_line(line, offset=0, width=.18, on=0, off=0):
    """Create a narrow solid/dashed strip; each dash follows the actual curve."""
    out = []
    q = offset_line(line, offset)
    for p in line_pieces(q):
        if on > 0:
            for i in range(math.ceil(p.length / (on + off))):
                start = i * (on + off)
                end = min(start + on, p.length)
                if end - start < .2:
                    continue
                s = substring(p, start, end)
                out.append(fixed(s.buffer(width / 2, cap_style=2, join_style=2)))
        else:
            out.append(fixed(p.buffer(width / 2, cap_style=2, join_style=2)))
    return union(out)


def qpoint(p):
    # All coordinates have already been snapped before topology was computed.
    return [round(p[0], 3), round(p[1], 3)]


def serialize_polygon(p):
    return {
        "outer": [qpoint(v) for v in list(p.exterior.coords)[:-1]],
        "holes": [[qpoint(v) for v in list(r.coords)[:-1]] for r in p.interiors],
    }


def build(layout_path, output_path):
    started = time.perf_counter()
    source_bytes = layout_path.read_bytes()
    source_hash = hashlib.sha256(source_bytes).hexdigest()
    data = json.loads(source_bytes)
    bounds = data["bounds"]
    clip = fixed(box(*bounds))
    layers = []

    def add(kind, geom):
        geom = intersect(fixed(geom), clip)
        if not geom.is_empty:
            layers.append((kind, geom))

    add("ground", clip)
    area_buckets = defaultdict(list)
    for a in data.get("areas", []):
        if len(a.get("points", [])) < 3:
            continue
        p = fixed(Polygon(a["points"]))
        if a.get("holes"):
            p = fixed(Polygon(a["points"], a["holes"]))
        area_buckets[a["kind"]].append(p)

    # Explicit precedence avoids translucent grass/water layers over other land.
    area_order = ["residential", "industrial", "concrete", "field", "park", "school", "temple", "sport", "parking"]
    area_union = {kind: union(items) for kind, items in area_buckets.items()}
    for kind in area_order:
        add(kind, area_union.get(kind, EMPTY))
    for kind in area_union.keys() - set(area_order) - {"water"}:
        if kind not in COLORS:
            COLORS[kind] = "#9a9f8e"
        add(kind, area_union[kind])
    water = area_union.get("water", EMPTY)
    if not water.is_empty:
        add("water_bank", fixed(water.buffer(1.35, join_style=2)))
        add("water", water)

    roads = [r for r in data["roads"] if len(r.get("points", [])) > 1]
    lines = [LineString(r["points"]) for r in roads]
    road_shapes = [buffer_line(r["points"], r["width"], cap=2) for r in roads]
    # Junction masks also remove median paint over entrances and side roads.
    masks = [buffer_line(r["points"], r["width"] + 5, cap=3) for r in roads]
    mask_tree = STRtree(masks)
    all_road = union(road_shapes)
    sidewalks = union([buffer_line(r["points"], r["width"] + (2 if r.get("kind") == "service" else 3.2), cap=2) for r in roads])
    add("pavement", sidewalks)
    add("asphalt", all_road)
    # Only ground ribbons are compiled here. Flyover and EXAT decks are separate
    # elevated surfaces with profiles, and do not cut the main highway at grade.

    whites, yellows, medians, median_greens = [], [], [], []
    for i, (r, line, road_shape) in enumerate(zip(roads, lines, road_shapes)):
        kind = r.get("kind", "local")
        width = r["width"]
        if kind not in ("rama", "collector", "arterial", "main", "frontage"):
            continue
        nearby = [masks[int(j)] for j in mask_tree.query(road_shape, predicate="intersects") if int(j) != i and not (kind == "main" and roads[int(j)].get("kind") not in ("main", "merge"))]
        cut = union(nearby)
        white, yellow, median, green = [], [], [], []
        if kind in ("main", "frontage"):
            lanes = r.get("lanes", 3 if kind == "main" else 2)
            for lane in range(1,lanes):
                white.append(paint_line(line,-width/2+width*lane/lanes,.18,4.5,7.5))
            for off in (-width/2+.25,width/2-.25):
                white.append(paint_line(line,off,.18))
        elif kind == "rama":
            # A game-scale 3+3 through-lane main carriageway plus frontage lanes.
            # These markings are reconstructed, not a survey of current lanes.
            scale = width / 54
            median.append(paint_line(line, 0, 2.4 * scale))
            green.append(paint_line(line, 0, 1.25 * scale))
            for off in (-17.5, 17.5):
                median.append(paint_line(line, off * scale, 1.5 * scale))
            for off in (-6.3, -11.5, 6.3, 11.5, -22.5, 22.5):
                white.append(paint_line(line, off * scale, .18, 4.5, 7.5))
            for off in (-26.4, 26.4):
                white.append(paint_line(line, off * scale, .2))
            for off in (-1.35, 1.35):
                yellow.append(paint_line(line, off * scale, .18))
        else:
            lanes = r.get("lanes", 2)
            if width >= 16 and lanes >= 4:
                median.append(paint_line(line, 0, 1.35))
                green.append(paint_line(line, 0, .6))
                for off in (-width / 4, width / 4):
                    white.append(paint_line(line, off, .16, 4, 7))
            else:
                yellow.append(paint_line(line, 0, .16, 3, 6))
            if width >= 10:
                for off in (-width / 2 + .35, width / 2 - .35):
                    white.append(paint_line(line, off, .16))
        whites.append(intersect(difference(union(white), cut), road_shape))
        yellows.append(intersect(difference(union(yellow), cut), road_shape))
        medians.append(intersect(difference(union(median), cut), road_shape))
        median_greens.append(intersect(difference(union(green), cut), road_shape))

    # Parking paint stays inside its parking parcel and out of any road corridor.
    parking_surface = area_union.get("parking", EMPTY)
    parking_marks = []
    for p in data.get("parking", []):
        if not all(k in p for k in ("x", "z", "w", "d")):
            continue
        x, z, w, d = (p[k] for k in ("x", "z", "w", "d"))
        for j in range(max(0, int((w - 4) / 2.8))):
            xx = x - w / 2 + 2 + j * 2.8
            for sign in (-1, 1):
                a = [xx, z + sign * (d / 2 - 1)]
                b = [xx, z + sign * (d / 2 - min(6, d / 3))]
                parking_marks.append(buffer_line([a, b], .14))
    if not parking_surface.is_empty:
        whites.append(difference(intersect(union(parking_marks), parking_surface), sidewalks))

    # Lane priority is explicit and boolean-resolved; no identical-depth draws.
    add("median", union(medians))
    add("median_green", union(median_greens))
    add("paint_white", union(whites))
    add("paint_yellow", union(yellows))

    remaining = clip
    resolved = defaultdict(list)
    for kind, shape in reversed(layers):
        visible = intersect(shape, remaining)
        if not visible.is_empty:
            resolved[kind].append(visible)
            remaining = difference(remaining, shape)
    if remaining.area > 0:
        resolved["ground"].append(remaining)
    groups = {kind: union(polys) for kind, polys in resolved.items()}

    # Split only along a shared grid. Shapely applies the same precision model
    # to all pieces; adjacent categories therefore share matching boundaries.
    tile_boxes = []
    for ix in range(math.floor(bounds[0] / TILE), math.ceil(bounds[2] / TILE)):
        for iz in range(math.floor(bounds[1] / TILE), math.ceil(bounds[3] / TILE)):
            tile_boxes.append((ix, iz, intersect(box(ix * TILE, iz * TILE, (ix + 1) * TILE, (iz + 1) * TILE), clip)))
    # Canonicalize the FINAL planar graph once. Independently snap-rounding
    # polygon/tile intersections can otherwise leave sub-centimetre slivers at
    # T-junctions. One common noded graph assigns every face exactly once, including
    # such tiny faces, so no rendered category has its own mismatched boundary.
    edges = [clip.boundary]
    edges.extend(shape.boundary for shape in groups.values() if not shape.is_empty)
    for _, _, tile in tile_boxes:
        edges.append(tile.boundary)
    graph = shapely.union_all(edges, grid_size=GRID)
    faces = list(polygonize(graph))
    by_kind = defaultdict(list)
    for p in faces:
        rp = p.representative_point()
        if not clip.covers(rp):
            continue
        selected = "ground"
        for kind, shape in reversed(layers):
            if shape.covers(rp):
                selected = kind
                break
        by_kind[selected].append(p)

    output_groups, all_polys = [], []
    vertex_count = triangle_estimate = 0
    for kind in COLORS:
        serialized = []
        for p in by_kind.get(kind, []):
            rp = p.representative_point()
            item = serialize_polygon(p)
            item["tile"] = [math.floor(rp.x / TILE), math.floor(rp.y / TILE)]
            serialized.append(item)
            all_polys.append(p)
            nv = len(item["outer"]) + sum(len(h) for h in item["holes"])
            vertex_count += nv
            triangle_estimate += max(0, nv + 2 * len(item["holes"]) - 2)
        if serialized:
            output_groups.append({"kind": kind, "color": COLORS[kind], "polygons": serialized})

    covered = union(all_polys)
    coverage_error = fixed(covered.symmetric_difference(clip)).area
    area_sum = sum(p.area for p in all_polys)
    overlap_area = max(0, area_sum - covered.area)
    invalid = sum(not p.is_valid for p in all_polys)
    # Pairwise intersection checks are limited to candidates in a spatial tree.
    # Same-color tiled pieces are disjoint too; shared edges have zero area.
    tree = STRtree(all_polys)
    pair_overlap = 0.0
    worst_pair = 0.0
    for i, p in enumerate(all_polys):
        for j in tree.query(p, predicate="intersects"):
            j = int(j)
            if j <= i:
                continue
            a = p.intersection(all_polys[j]).area
            pair_overlap += a
            worst_pair = max(worst_pair, a)

    stats = {
        "polygonCount": len(all_polys),
        "vertexCount": vertex_count,
        "estimatedTriangles": triangle_estimate,
        "surfaceAreaM2": round(clip.area, 3),
        "coverageErrorM2": coverage_error,
        "overlapAreaM2": overlap_area,
        "pairOverlapAreaM2": pair_overlap,
        "worstPairOverlapM2": worst_pair,
        "invalidPolygons": invalid,
        "precisionMeters": GRID,
        "tileSizeMeters": TILE,
        "layerHeightMeters": 0,
        "runtime": "one non-overlapping opaque surface; no layered road planes",
        "sourceSha256": source_hash,
    }
    elapsed = time.perf_counter() - started
    assert coverage_error < .02, f"Coverage error {coverage_error} m²"
    assert overlap_area < .02 and pair_overlap < .02, f"Overlapping surface geometry {overlap_area} / {pair_overlap} m²"
    assert invalid == 0, f"{invalid} invalid polygons"
    result = {
        "version": 1,
        "layoutVersion": data.get("version"),
        "bounds": bounds,
        "groups": output_groups,
        "stats": stats,
    }
    output_path.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")))
    print(json.dumps({"output": str(output_path), "elapsedSeconds": round(elapsed, 2), **stats}, indent=2), flush=True)


if __name__ == "__main__":
    source = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "src/rama2/layout.json"
    destination = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / "src/rama2/surfaces.json"
    destination.parent.mkdir(parents=True, exist_ok=True)
    build(source, destination)
