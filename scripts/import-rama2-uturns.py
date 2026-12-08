#!/usr/bin/env python3
"""Add the sourced Central / Soi 50 U-turns to the supplied v3 Rama II map.

Run: python scripts/import-rama2-uturns.py
Build dependency: pip install 'shapely>=2.0,<3'

No live network is required: docs/rama2/uturn-source.json preserves the relevant
OSM node coordinates, way direction, revision and original EXAT notice links.
The original source coordinates remain immutable. Ground joins are projected
onto the pack's regularized carriageways, and low ramp clearance adjustments
are recorded. Deck heights, widths, grades and lane counts are game assumptions.
Re-running replaces these additions without duplicating roads or connections.
"""
from __future__ import annotations
import argparse
import json
import math
import subprocess
import sys
from pathlib import Path
from shapely.geometry import LineString, Point
from shapely.ops import substring, unary_union

ROOT = Path(__file__).resolve().parents[1]
PREFIX = "source-uturn-"
NEW_BRIDGES = {"central-uturn-west", "thakham-uturn-east"}
WIDTH = 5.5
HEIGHT = 5.8
THICKNESS = .9


def rounded(points):
    return [[round(float(x), 3), round(float(z), 3)] for x, z in points]


def line_parts(shape):
    if shape.is_empty:
        return []
    if shape.geom_type == "LineString":
        return [shape]
    return [p for child in getattr(shape, "geoms", []) for p in line_parts(child)]


def smooth(t):
    t = min(1, max(0, t))
    edge = .15
    if t < edge:
        return .5 * t * t / edge / (1 - edge)
    if t > 1 - edge:
        return 1 - .5 * (1 - t) ** 2 / edge / (1 - edge)
    return (t - edge / 2) / (1 - edge)


def build(layout_path, source_path, surfaces_path, build_surfaces=True):
    data = json.loads(layout_path.read_text())
    source = json.loads(source_path.read_text())
    origin = data["origin"]
    ways = {}
    for way in source["ways"]:
        points = []
        for lon, lat in way["lonLat"]:
            e = (lon - origin["lon"]) * origin["metersPerLon"]
            s = (origin["lat"] - lat) * origin["metersPerLat"]
            points.append([origin["cos"] * e - origin["sin"] * s,
                           origin["sin"] * e + origin["cos"] * s])
        ways[way["id"]] = {**way, "points": rounded(points)}
    transport = data["transport"]
    data["roads"] = [r for r in data["roads"] if not r["id"].startswith(PREFIX)]
    transport["elevatedRoutes"] = [r for r in transport["elevatedRoutes"] if r["id"] not in NEW_BRIDGES]
    existing = {r["id"]: r for r in data["roads"]}
    additions = []
    connections = []
    adjustments = []
    main_access = []

    # These baseline separators were generated from this same unchanged median
    # by the supplied v3 importer. Regenerating permits idempotent gap cutting.
    centerline = LineString(transport["centerline"])
    base_separators = []
    for sign in [-1, 1]:
        path = centerline.offset_curve(sign * 17.95, quad_segs=1, join_style=2)
        assert path.geom_type == "LineString"
        base_separators.append({"id": "main_frontage_" + str(sign), "points": rounded(path.coords),
            "width": .55, "height": .9, "baseHeight": 0, "kind": "concrete",
            "reason": "separates main from frontage; openings only at sourced access links"})
    north_separator = LineString(base_separators[0]["points"])

    def insert_join(road_id, point):
        road = existing[road_id]
        line = LineString(road["points"])
        distance = line.project(Point(point))
        projected = rounded([line.interpolate(distance).coords[0]])[0]
        # A millimetre-rounded split node is already the canonical join. Reuse
        # it on later imports instead of projecting onto the slightly rounded
        # neighbouring segment and drifting another millimetre each run.
        nearest_vertex = min(road["points"], key=lambda p: math.dist(projected, p))
        if math.dist(projected, nearest_vertex) < .003:
            projected = list(nearest_vertex)
        shift = math.dist(point, projected)
        assert shift < 6, (road_id, "Source join too far from original road", shift)
        # Retain every original vertex and segment, inserting only a split node.
        if not any(math.dist(projected, p) < .003 for p in road["points"]):
            split = [(line.project(Point(p)), p) for p in road["points"]] + [(distance, projected)]
            road["points"] = [p for _, p in sorted(split, key=lambda item: item[0])]
        adjustments.append({"kind": "ground_join", "roadId": road_id, "source": point,
            "modeled": projected, "shiftMeters": round(shift, 4)})
        return projected

    def connect(from_id, to_id, point, kind="sourced_ground_access"):
        connections.append({"fromRoad": from_id, "toRoad": to_id,
            "at": [point[0], 0, point[1]], "kind": kind, "grade": 0,
            "provenance": "OSM shared node / short projection onto regularized pack road",
            "sourceRevision": source["retrieved"]})

    def ground(wid, name, start_road=None, end_road=None, points=None, kind="merge"):
        p = [list(q) for q in (points if points is not None else ways[wid]["points"])]
        if start_road:
            p[0] = insert_join(start_road, p[0])
        if end_road:
            p[-1] = insert_join(end_road, p[-1])
        rid = PREFIX + wid
        record = {"id": rid, "name": name, "points": p, "width": WIDTH,
            "kind": kind, "tier": "uturn_approach", "lanes": 1, "level": 0,
            "oneway": True, "direction": 1, "sourceWays": [wid],
            "geometrySource": "OSM 2026-12-08 with recorded short ties/clearance adjustments",
            "provenance": "sourced_uturn_connection", "widthSource": "modeled single-lane game width"}
        additions.append(record)
        if start_road:
            connect(start_road, rid, p[0])
        if end_road:
            connect(rid, end_road, p[-1])
        if start_road and existing[start_road]["kind"] == "main":
            main_access.append({"fromRoad": start_road, "toRoad": rid, "at": [p[0][0], 0, p[0][1]], "sourceWay": wid})
        if end_road and existing[end_road]["kind"] == "main":
            main_access.append({"fromRoad": rid, "toRoad": end_road, "at": [p[-1][0], 0, p[-1][1]], "sourceWay": wid})
        return record

    def north_clearance(points, ramp_end=False):
        """Keep the narrow low return lane north of the modeled separator.

        The old source map's central return sits ~3m too far south after the
        supplied pack widened/regularized its main lanes. Only this parallel
        low portion is nudged; the surveyed U-turn bow remains unchanged.
        """
        out = []
        line = LineString(points)
        for p in points:
            along = line.project(Point(p))
            blend = smooth((along - (line.length - 135)) / 65) if ramp_end else 1
            separator = north_separator.interpolate(north_separator.project(Point(p)))
            ceiling = separator.y - WIDTH / 2 - .55 / 2 - .2
            new_z = p[1] - max(0, p[1] - ceiling) * blend
            q = [p[0], round(new_z, 3)]
            if math.dist(p, q) > .001:
                adjustments.append({"kind": "low_return_clearance", "source": p, "modeled": q,
                    "shiftMeters": round(math.dist(p, q), 4),
                    "reason": "keep modeled low return ramp clear of existing main-lane separator"})
            out.append(q)
        return out

    def elevated(rid, name, points, way_ids, ramp, source_layer, entry, exit):
        line = LineString(points)
        ds = [0.0]
        for a, b in zip(points, points[1:]):
            ds.append(ds[-1] + math.dist(a, b))
        stations = sorted(set(ds + [ramp, line.length-ramp] +
            [min(line.length, i * 2) for i in range(math.ceil(line.length / 2) + 1)]))
        sampled, heights = [], []
        for distance in stations:
            p = rounded([line.interpolate(distance).coords[0]])[0]
            h = round(HEIGHT * min(smooth(distance / ramp), smooth((line.length-distance) / ramp)), 4)
            if sampled and math.dist(p, sampled[-1]) < .001:
                sampled[-1], heights[-1] = p, h
            else:
                sampled.append(p); heights.append(h)
        grade = max(abs(b-a)/math.dist(p,q) for a,b,p,q in zip(heights,heights[1:],sampled,sampled[1:]))
        assert grade < .065, (rid, "Ramp exceeds modeled 6.5% grade", grade)
        record = {"id": rid, "name": name, "points": sampled, "heights": heights,
            "width": WIDTH, "lanes": 1, "level": 1, "direction": 1, "oneway": True,
            "lengthMeters": round(line.length, 3), "kind": "uturn", "centerDividerWidth": 0,
            "deckThickness": THICKNESS, "barrierHeight": .9, "sourceWays": way_ids,
            "sourceLayer": source_layer, "geometrySource": "OSM 2026-12-08 shared-node geometry",
            "heightSource": "5.8m modeled deck and smooth ramps; not surveyed engineering elevations",
            "widthSource": "5.5m / one driveable lane is a gameplay approximation, not verified lane inventory",
            "maxGradePercent": round(grade * 100, 3),
            "connections": [{"end":"start","roadId":entry["id"],"roadEnd":"end","height":0},
                            {"end":"end","roadId":exit["id"],"roadEnd":"start","height":0}]}
        transport["elevatedRoutes"].append(record)
        connect(entry["id"], rid, sampled[0], "ramp_to_ground")
        connect(rid, exit["id"], sampled[-1], "ramp_to_ground")
        return record

    # Existing Central U-turn: outbound/south frontage -> inbound/north frontage.
    old_points = north_clearance(ways["97646115"]["points"], ramp_end=True)
    entry = ground("97646114", "ทางขึ้นสะพานกลับรถเซ็นทรัล พระราม 2", start_road="rama2_frontage_south", kind="service")
    exit_points = north_clearance(ways["97646116"]["points"])
    exit_points[0] = old_points[-1]
    exit = ground("97646116", "ทางลงสะพานกลับรถเซ็นทรัล พระราม 2", end_road="rama2_frontage_north", points=exit_points, kind="service")
    old_bridge = elevated("central-uturn-west", "สะพานกลับรถเซ็นทรัล พระราม 2 · ขาออกไปขาเข้า",
        old_points, ["97646115"], 125, 1, entry, exit)

    # Newly opened Ramp 3: two source entries merge; both source exits remain.
    merge = ground("1458285683", "ทางขึ้นสะพานกลับรถท่าข้าม–ซอย 50")
    in_main = ground("1458285684", "ช่องเข้ากลับรถท่าข้ามจากทางหลัก", start_road="rama2_main_in")
    in_front = ground("1458285685", "ช่องเข้ากลับรถท่าข้ามจากคู่ขนาน", start_road="rama2_frontage_north")
    connect(in_main["id"], merge["id"], merge["points"][0])
    connect(in_front["id"], merge["id"], merge["points"][0])
    exit = ground("1458285686", "ทางลงสะพานกลับรถท่าข้าม–ซอย 50")
    out_front = ground("1458285687", "ช่องออกกลับรถท่าข้ามไปคู่ขนาน", end_road="rama2_frontage_south")
    out_main = ground("1458285688", "ช่องออกกลับรถท่าข้ามไปทางหลัก", end_road="rama2_main_out")
    connect(exit["id"], out_front["id"], exit["points"][-1])
    connect(exit["id"], out_main["id"], exit["points"][-1])
    new_points = ways["1581868574"]["points"] + ways["1458285682"]["points"][1:] + ways["1581868573"]["points"][1:]
    new_bridge = elevated("thakham-uturn-east", "สะพานกลับรถท่าข้าม · พระราม 2 ซอย 50",
        new_points, ["1581868574", "1458285682", "1581868573"], 155, 2, merge, exit)
    new_bridge["officialNotice"] = source["officialNotice"]
    new_bridge["sourceOpeningDate"] = "2026-11-19"
    new_bridge["accessInterpretation"] = "EXAT November 2026 notice confirms inbound-to-outbound U-turn only; no modeled connection to upper motorway"

    # Nearby surveyed main-to-frontage exit, kept distinct from the U-turn.
    ground("97646125", "ช่องออกทางคู่ขนานบริเวณท่าข้าม", start_road="rama2_main_out", end_road="rama2_frontage_south")
    data["roads"].extend(additions)
    remove = lambda c: c.get("fromRoad", "").startswith(PREFIX) or c.get("toRoad", "").startswith(PREFIX) or c.get("fromRoad") in NEW_BRIDGES or c.get("toRoad") in NEW_BRIDGES
    transport["groundConnections"] = [c for c in transport.get("groundConnections", []) if not remove(c)] + connections
    transport["connections"] = [c for c in transport.get("connections", []) if not remove(c)] + connections
    transport["mainAccessPoints"] = [c for c in transport.get("mainAccessPoints", []) if not remove(c)] + main_access

    # Cut concrete only where these surveyed ground access corridors cross it.
    # Narrow buffer covers lane body and barrier thickness, not arbitrary road
    # intersections. The central opposed-traffic median is never cut.
    openings = unary_union([LineString(r["points"]).buffer(r["width"]/2 + .45,
        cap_style=2, join_style=2) for r in additions])
    original_other = [b for b in transport["barriers"] if not b["id"].startswith("main_frontage_")]
    separators = []
    for b in base_separators:
        for i, piece in enumerate(line_parts(LineString(b["points"]).difference(openings))):
            if piece.length < .1:
                continue
            separators.append({**b, "id": b["id"] + "_" + str(i), "points": rounded(piece.coords)})
    transport["barriers"] = original_other + separators
    for crossing in transport["gradeSeparatedCrossings"]:
        if crossing["upper"] == "rama3-expressway":
            crossing["lower"] = list(dict.fromkeys(crossing["lower"] + sorted(NEW_BRIDGES)))
    transport["gradeSeparatedCrossings"] = [c for c in transport["gradeSeparatedCrossings"] if c["upper"] not in NEW_BRIDGES]
    transport["gradeSeparatedCrossings"].extend({"upper": rid,
        "lower": ["rama2_main_in", "rama2_main_out"], "connect": False} for rid in sorted(NEW_BRIDGES))
    transport["uturnImport"] = {"sourceSnapshot": "docs/rama2/uturn-source.json", "retrieved": source["retrieved"],
        "addedGroundRoads": [r["id"] for r in additions], "addedElevatedRoutes": sorted(NEW_BRIDGES),
        "adjustments": adjustments, "mainAccessCount": len(main_access), "upperExpresswayAccessCount": 0,
        "modelingNotes": ["Deck tops 5.8m, widths 5.5m, single driveable lane and smooth profiles are modeled; source layer integers are not heights.",
            "Original OSM path is preserved except recorded ground join projections and old Central north-return clearance shifts caused by the pack's widened cross-section.",
            "The open U-turn and closed/incomplete upper motorway ramp branches are distinct: no upper motorway links are added."]}
    data["version"] = "3.1"
    data["stats"]["groundRoads"] = len(data["roads"])
    data["stats"]["elevatedRoutes"] = len(transport["elevatedRoutes"])
    data["provenance"]["uturnRevision"] = "2026-12-08 OSM node-linked Central and Soi 50 U-turns; original EXAT November 2026 opening graphic"
    for url in [source["source"], source["officialNotice"], source["officialPlanImage"]]:
        if url not in data["sources"]:
            data["sources"].append(url)
    layout_path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n")
    summary = {"groundRoads": len(data["roads"]), "elevatedRoutes": len(transport["elevatedRoutes"]),
        "addedGroundRoads": len(additions), "newConnections": len(connections), "newMainAccessPoints": len(main_access),
        "maxJoinShiftMeters": max(a["shiftMeters"] for a in adjustments if a["kind"] == "ground_join"),
        "maxClearanceShiftMeters": max((a["shiftMeters"] for a in adjustments if a["kind"] == "low_return_clearance"), default=0),
        "barrierPieces": len(transport["barriers"]), "bridgeGrades": {r["id"]: r["maxGradePercent"] for r in [old_bridge,new_bridge]}}
    print(json.dumps(summary, indent=2), flush=True)
    if build_surfaces:
        subprocess.run([sys.executable, str(ROOT / "scripts/build-rama2-surfaces.py"),
            str(layout_path), str(surfaces_path)], check=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--layout", type=Path, default=ROOT / "src/rama2/layout.json")
    parser.add_argument("--source", type=Path, default=ROOT / "docs/rama2/uturn-source.json")
    parser.add_argument("--surfaces", type=Path, default=ROOT / "src/rama2/surfaces.json")
    parser.add_argument("--no-surfaces", action="store_true", help="Only inspect/stage layout; rebuild surfaces before use")
    args = parser.parse_args()
    build(args.layout, args.source, args.surfaces, not args.no_surfaces)
