# Rama II / Bang Khun Thian bridge — source notes for v3

Research date: 8 December 2026. This note records structural references for a 3D reconstruction. It is not a statement of current construction restrictions, current opening status, or navigation advice.

## Correct junction and topology

The user's local crossing west of Central Rama 2 is the **Bang Khun Thian–Chai Thale bridge over Rama II at approximately km 7+000**. It must not be confused with the farther-west **Bang Khun Thian outer-ring interchange / bridge around km 9+500–10+700**.

The local crossing has four lanes, two in each direction. The official EXAT traffic notice shows northbound traffic toward Ekachai on the western half of the bridge and southbound traffic toward Bang Khun Thian Chai Thale on its eastern half. OSM maps the two directions separately, both at layer 2. Rama II remains continuous underneath; no at-grade crossroads should join this flyover to its main carriageways.

The upper longitudinal structure is the **Rama 3–Dao Khanong–Western Outer Ring Road Expressway**, with six lanes (three per direction), following the Rama II median. OSM places its two mapped directions at layer 3. Do not label the Central Rama 2 stretch “M82”: the Department of Highways M82 project starts farther west at km 11+959.

Local streets should terminate at or connect to Rama II's frontage roads. Connections between frontage roads and the main highway must be discrete merge/diverge links. They must not be created wherever a generated side street crosses a highway polygon. The expressway has its own graph and no direct junction with the local bridge.

## Confirmed inventory dimensions

Bangkok Metropolitan Administration's bridge CSV has the following row:

| Field | Reported value |
| --- | --- |
| Name | สะพานถนนบางขุนเทียน - ถนนพระรามที่ 2 (สะพานบางขุนเทียน - พระราม 2) |
| Year built | 2547 BE |
| Structure type | เหล็ก (steel) |
| District | บางขุนเทียน |
| Number of lanes | 4 |
| Bridge width | 16.55 m |
| Inventory length | 665 m |
| Width per lane | 3.5 m |
| Reported height | 5.00 m |
| Coordinates | 13.656913, 100.430096 |
| “bridge span” field | 34 |

The height column does not distinguish clearance from deck elevation in the retrieved CSV. Do not directly place the top of a one-metre-thick deck at y=5 and claim it reproduces five metres of clearance. The “bridge span” field also needs interpretation before it is used as an engineering dimension. The inventory length can include approaches; the OSM bridge-tagged centerline is shorter.

The BMA coordinate is a facility reference point, not proof of the exact bridge/highway centerline intersection.

## Primary and directly useful sources

### 1. Official EXAT contract 1 project description

- https://exat-rama3c1project.com/Project.asp
- Confirms six expressway lanes, three per direction, alignment along the Rama II median, and prestressed precast box-girder construction.
- Contract 1 ends around Rama II km 6+600 near Central; contract 2 continues toward Dao Khanong.
- Lists designated access around km 11+959 / Rama II Soi 82 (Samae Dam police station area) and km 8+500 / Rama II Soi 60 (Thon Buri housing area). There is no basis here for inventing a ramp at Central or the km 7 bridge.
- The search-indexed project text was readable. Some direct image/PDF asset URLs now return a 114-byte parking-page redirect. Those responses are not usable project drawings.

### 2. Official EXAT local-bridge traffic graphic, republished by FM91

- Article: https://www.fm91bkk.com/newsarticle/30284
- Image: https://www.fm91bkk.com/ckfinder/userfiles/images/444991086_8009097472475324_7960079442280214773_n.jpg
- Local inspected copy: `/tmp/bangkhunthian_km7_notice.jpg`
- The graphic has an EXAT / contract 1 header, an aerial diagram, an oblique bridge photograph, direction labels “เอกชัย” and “บางขุนเทียนชายทะเล”, and a May 2024 temporary-closure notice.
- **Visual inspection:** two adjacent two-lane directions cross above Rama II; a central separator divides northbound from southbound traffic. One northbound lane is marked temporarily closed, with the other retained. This is direct visual evidence for a four-lane local flyover, not a flat intersection.

### 3. MGR report quoting EXAT, May 20, 2024

- https://mgronline.com/business/detail/9670000043354
- Identifies the local Bang Khun Thian–Chai Thale bridge at km 7+000, crossing Rama II toward Ekachai, and describes temporary closure of one of that direction's two lanes.
- Image URL https://mpics.mgronline.com/pics/Images/567000004414301.JPEG returned HTTP 403 to direct downloading. The equivalent official graphic was inspected through FM91 instead.

### 4. Bangkok Metropolitan Administration bridge inventory

- Dataset: https://data.bangkok.go.th/dataset/1a862c49-a870-4d67-a159-b2ceb3c3661f
- Original CSV: https://data.bangkok.go.th/dataset/1a862c49-a870-4d67-a159-b2ceb3c3661f/resource/23073f44-7073-4c03-9c80-b9578355d6dd/download/dpw005.csv
- Downloaded CSV: `/tmp/bma_bridges.csv`
- A discoverable catalog mirror is https://thaigovdata.com/datasets/dpw005; the actual numerical row above was parsed from the original Bangkok CSV, not inferred from the mirror.

### 5. Primary OpenStreetMap API geometry

- https://api.openstreetmap.org/api/0.6/map?bbox=100.4275,13.653,100.4335,13.661
- Local full extract: `/tmp/osm_bridge_map.xml`
- Southbound way JSON: https://api.openstreetmap.org/api/0.6/way/139066403/full.json
- Local copy: `/tmp/osm_bridge_way.json`
- OSM is community map geometry, not a construction survey. Layer tags establish relative road separation; their integer values are not metres of elevation.
- Upper expressway ways had `access=no` in the downloaded map. Do not use that to assert current live opening status or alter it into a claim of open access.
- Attribution for any redistributed derived geometry: © OpenStreetMap contributors, https://www.openstreetmap.org/copyright (ODbL).

### 6. Department of Highways M82 project description

- https://m82.doh-motorway.com/project-overview/project-description/
- Starts at km 11+959. This prevents conflating the Central / km 7 upper expressway with the M82 route farther west.

### 7. Official KMUTT directions (access hierarchy corroboration)

- https://www.kmutt.ac.th/en/about-kmutt/campus/kmutt-bangkhuntien/
- Directions from Route 35 use Rama II's parallel/frontage road before turning onto Bang Khun Thian–Chai Thale. This supports the model's separation of highway movement from local access.

### 8. Official contract traffic-notice indexes

- https://exat-rama3c1project.com/News.asp?id=3
- Distinguishes local works around km 6+350–7+500 from the outer-ring bridge works around km 9+500–10+700. A U-turn bridge near Saeng Chan at km 7+500 also appears in construction notices.
- https://www.exat-rama3c2project.com/News.asp?id=3
- Search-indexed 2025 notices describe specific main-to-frontage exits used for Central, Big C, and Tha Kham detours. These are evidence of controlled merge/diverge locations, not arbitrary junctions. Historical detours should not be modeled as a claim about today's open routes.

## Exact local-bridge centerlines from OSM

Coordinates below are `[latitude, longitude]`. Keep the ordering for one-way traffic.

### Northbound toward Ekachai — way 97549477

Tags include `highway=secondary`, `name=ถนนบางขุนเทียนชายทะเล`, `oneway=yes`, `bridge=yes`, `layer=2`, `maxspeed=60`, `foot=no`, `sidewalk:both=no`.

```json
[
  [13.6542440, 100.4303976],
  [13.6564526, 100.4301182],
  [13.6571833, 100.4300200],
  [13.6581406, 100.4298703],
  [13.6590845, 100.4297127]
]
```

### Southbound toward Chai Thale — way 139066403

Tags match the bridge above, with the centerline ordered in the opposite direction.

```json
[
  [13.6590931, 100.4297967],
  [13.6581536, 100.4299414],
  [13.6572052, 100.4300841],
  [13.6564392, 100.4301949],
  [13.6553531, 100.4303277],
  [13.6548083, 100.4303947],
  [13.6545334, 100.4304282],
  [13.6542635, 100.4304675]
]
```

### Conversion into the existing model coordinates

Existing layout origin and rotation:

```js
const lat0 = 13.6622, lon0 = 100.438;
const e = (lon - lon0) * 108100;
const s = (lat0 - lat) * 110650;
const x = 0.8351647 * e - 0.55 * s;
const z = 0.55 * e + 0.8351647 * s;
```

Northbound model `[x,z]`:

```json
[[-1170.537,283.221],[-1061.352,62.510],[-1025.749,-10.853],[-981.005,-108.218],[-937.790,-204.815]]
```

Southbound model `[x,z]`:

```json
[[-929.683,-200.616],[-973.795,-105.192],[-1018.629,-9.066],[-1055.242,68.309],[-1109.350,176.572],[-1136.457,230.901],[-1150.162,258.297],[-1163.039,285.575]]
```

The BMA facility point becomes `[-1035.337,18.644]`. The older v2 fictional junction at `[-940,-30]` is about 100 metres away. The actual crossing is oblique in these model coordinates; it must not be treated as a straight constant-x road. Rama II's median is around z=31 at this crossing, rather than v2's z=-30.

## Other useful OSM ways

| Way ID | Meaning / treatment |
| --- | --- |
| 97644079 | Surveyed one-way U-turn bridge, `secondary_link`, `bridge=yes`, `layer=1`; tight loop east of the local north–south bridge |
| 793890894 | Upper EXAT westbound, `motorway`, `bridge=yes`, `layer=3`, `oneway=yes`, mapped `access=no` |
| 865032189 | Upper EXAT eastbound, same level and access tags |
| 139066402, 139066406 | Ground-level local Chai Thale parallel/service lanes |
| 1042245384, 1042245394 | Local bridge approach extensions without bridge tags |
| 627684168, 627684169, 1136400022 | Northern Bang Khun Thian approaches |
| 101896560, 101896565 | Rama II main-road segments, `trunk`, `ref=35`, low canal crossings tagged layer 1 |
| 101896557, 101896558 | Rama II frontage-road segments, `secondary`, `ref=35`, low canal crossings tagged layer 1 |
| 627719811 | Nearby Rama II main-road segment tagged `lanes=5`; avoid asserting a uniform three surface lanes per direction |

Most nearby surface-road segments do not report lane counts. The six-lane upper expressway and four-lane local bridge are well supported; exact surface main/frontage widths and lane counts need separate survey evidence and should be presented as schematic if estimated.

OSM U-turn bridge 97644079, model `[x,z]`:

```json
[[-1074.888,5.449],[-909.068,8.633],[-897.958,9.550],[-891.217,11.579],[-885.068,15.548],[-880.314,21.793],[-878.946,27.145],[-878.809,35.092],[-881.059,41.811],[-884.329,47.170],[-888.955,50.774],[-898.619,52.969],[-910.724,52.973],[-926.401,51.089],[-943.242,50.226],[-1063.219,49.661]]
```

Layer 1 is relative ordering, not a one-metre bridge height. This loop should be incorporated only with adequate vertical separation and actual approach connectivity; its existence is not permission to put repeated fictional U-turns across the corridor.

## Modeling recommendations and explicit assumptions

1. Use the measured local bridge centerlines, two lanes in each direction, continuous parapets, and proper ramps back to local ground roads. Four lanes fit within the BMA 16.55 m overall width.
2. Keep Rama II's two main directions and two frontage directions as separate surfaces/traffic paths. Use a road exclusion corridor when generating alleys/buildings so buildings cannot occupy the highway or ramps.
3. Keep the local bridge above Rama II and the lower U-turn bridge, and the upper expressway above the local bridge. The final reconstruction uses maximum deck-top elevations of **5.8 m for the U-turn bridge, 11.8 m for the local Bang Khun Thian flyover, and 20.3 m for the upper EXAT expressway**, with smooth ramp profiles returning the local bridge and U-turn to ground. These are explicit visualization assumptions chosen to provide separation between the modeled structures; they are **not verified survey elevations**. The BMA height field of 5 m must not be cited as verification of any of these deck-top elevations.
4. The user's supplied road photographs support precast box-girder styling and Y/V-shaped concrete pier forms for the upper expressway. Span spacing, pier dimensions, and local clearances remain approximations unless design drawings are obtained.
5. Place piers to avoid local bridge decks and ground lanes; use a longer support-free span across the local flyover. Do not let an instanced default pier series pass through the bridge.
6. Do not add expressway access at the local bridge or Central without evidence. The officially listed km 8+500 access is west of the bridge and likely near/outside the old model's western boundary; check geographic extent before including it.
7. Construction opening/closure information in the sources is historical and can change. A completed-state game scene can be made without claiming that every depicted movement is currently legal or open.
8. Flicker fixes are independent from road correctness: eliminate coplanar duplicate road surfaces, separate elevation layers physically, use reasonable camera near/far planes, and avoid repeated translucent overlays. A visually stable but topologically wrong flat crossroads is still wrong.
