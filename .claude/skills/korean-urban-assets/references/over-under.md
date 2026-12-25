# Over, under and in the ground: what is there, and how to build what comes next
True for the project's files of 2026-12-25 with 육교, 하천, 회전교차로 and raised lots in them. A place is a file and a name or text in it: search for it. **[P]** was run. **[N]** is advice, not built.
Millimetres everywhere, height 0 is the street. KIT = the folder of this file. Tiles, artwork and size tables: see the asset guide.
Owner's rules: ground never lies on ground, it is cut. Land goes up or down only in flat steps with upright walls, never in slopes. Drawing must just work.

## 1. What is there [P]

| Thing | Files | What it does |
|---|---|---|
| 육교 | `app/overpass.js`, on map streets `app/mapbridge.js` | five widths, stairs that look for room, a lift on each side, lamps in the rails, moves with its street, steps down onto raised lots |
| 하천 | `app/streams.js` shape and floors, `app/streamplan.js` its neighbours, `app/streamart.js` picture | cut in the ground with stone walls, water, walk, stairs down, rails, stepping stones; every street and sidewalk across it is a bridge |
| 회전교차로 | `app/roundabout.js` | see Route E of the asset guide |
| raised lots | `app/terraces.js`, `app/plots.js` | flat tops with upright walls, along round kerbs too |
| shared by all | `app/levels.js` volumes, floors, painting order; `app/openings.js` what is seen through a cut in the ground | |

What they still lack: 육교 has no non-slip edges (seen only from about 60 px per metre) and needs a sidewalk of 4.1 m for a lift. 하천 has no bends, no 둔치 of a big river, no boats, and does not stand on an imported map or on hills.

## 2. How a structure over the street works [P]

**Volumes decide what is painted over what.** `expand(o)`, called in `app/ground.js`, returns parts `{...o,instanceId:o.instanceId+'/deck',owner:o.instanceId,solid,art}`:
- `solid`: `L.box(x0,x1,y0,y1,z0,z1)` or `L.prism([[x,z],…],y0,y1)` (`L` = `AtlasLevels`), in local coordinates, always convex and at least 40 thick: thinner than 5 is sorted wrongly.
- `art`: `{kind:'solid',top:'sidewalkFill',pieces:[{profile:[[x,z],…],y0,y1}]}` or `{kind:'rail',floor:[[x,y,z],[x,y,z]],high,hand,bulbs}`. `draw()` of `app/overpass.js` paints them from every angle; no build, no artwork file.
- `location()` in `app/editor.js` draws every part with a `solid`, `order()` of `app/levels.js` sorts it against people, vehicles and trees, `app/suncast.js` casts its shadow. While the view turns `app/massing.js` draws stairs, steps and rails as they are and anything else as its box, in the colour `tone` that `draw()` returns; without `tone` the darkest colour wins.
- Cut a long part only where another part joins it, and let the pieces overlap by 40, or the street shines through as a hairline, brightest at night. Thin slices with a depth each are wrong: people sink into the deck.

**Floors decide who stands where.** `L.register(code,build)`, and `build(o,objects,layout)` returns `{levels,at,reach}`: `levels` = all heights from the top down, `at([x,y])` = `{z,under,label}` or null, `under` = the underside of that floor, `reach` = how far from the middle its floors can ever be. `label` is what the hint calls the place, for example 육교 위.
- People stay on the highest floor within one step (600) of where they are. Where the room under a floor is less than 1.9 m they stand on top.
- `L.pick` finds the floor under the pointer, `L.riders` who goes along when the structure moves. `L.concerns` in `settleSurfaces` of `app/ground.js` names everyone who has to look for the ground again; that list also takes structures whose stairs changed because of a neighbour.
- Only people, bicycles, benches, planters and bins use floors. Stairs are one height per step.

**What keeps out of it.** `solids(o)` returns its boxes. `stands`, `inBridge` and `bridgeOverlap` in `app/constraints.js`, `taken` in `app/freespot.js` and `firm` in `app/carry.js` ask it. A piece marked `solid` is closed to people too, `lift` marks the lift and the ground before its door. `roadsideIssue` leaves alone what stands on a registered floor. A ready-made set has no `design.dimensions`: take its height from `AtlasGround.expand(o).parts`.

**When its neighbours change** it fits itself again in `settleSurfaces` (`AtlasOverpass.refresh`). Put new entries into the list and never change the old ones, or undo breaks. After a map edit give old and new entries to `G.settleMany`, or people beside it end up inside.
- On raised lots: `attach()` reads `ledges()` and `descend()`. Each stair and lift ends on the highest lot that is flat below all of its last steps and high enough under the deck, or on the street in front of the wall. `stuck()` names those without a place, `refit()` turns only them.
- Rules never read a bare bridge: `AtlasOverpass.among(objects)(bridge)` gives it as it stands beside raised lots, also for a bridge that is not in the list yet. Trees and water keep off BOTH places, its own and the moved one, because the stairs come back when the lot is lowered, moved or deleted. A new height is asked with `AtlasOverpass.struck(objects,changes)`, a street that comes to lie under the stairs with `AtlasOverpass.ran(before,after)`.
- A part that comes back by itself (the second stairs of a wide bridge that lost its lifts) first asks for room. `adapt` compares both ways and keeps `options.oneWay` until there is some; never remove what stands there.
- A part that comes or goes by itself (a lift, second stairs) has to be asked about water and asphalt at that moment, not only when the thing is placed.
- Everything read from the scene (`feet`, `shift`) stays out of the saved file, except the height of a map's two sidewalks.

**What lies below must not notice it.** These places ask `AtlasOverpass.supports(o)` or `AtlasLevels.has(o)`; a second thing that spans a street belongs in `app/overpass.js`, where a wider `supports` makes them hold for it too:
`app/alignment.js` (streets below snap to the deck), `app/setfit.js` (a junction set deletes it), `app/paving.js` (a gap below cannot be filled), `app/assembly.js` and `app/constraints.js` (it stays behind when the street moves), `app/snapping.js` and `snapBridge` in `app/editor.js` (it stands where there is no street), `app/handles.js` (grips), `giveWay` in `app/editor.js` (small things go away for it).
`Rules.bounds` covers only the deck; the ground under stairs, lifts and piers is `AtlasOverpass.legs(o)`.

**On streets of a map**: straight places from `AtlasMapZebra.measure` and `gaps` with `AtlasMapJoins.cached(shapes)`, angles from `AtlasMapOrient.split`, ground from `AtlasMapOrient.surface`, houses from `AtlasMapRoom.issue`. The hook after every map edit is `commit` in the `mapTools` block of `app/editor.js`. `app/scene.js` must allow `mapAngleDeg` and `mapRoadId` for the code.

## 3. The one cutter for ground [P]

`AtlasGround.context(objects)` is the only source of ground: streets, paving, and `plots`, every 대지 as the pieces that are left of it. They come from `split()` in `app/plots.js`, which cuts out whatever `covers()` names there. The 대지 then opens along the thing, gets its edge, and closes again when it moves. Never write a second cutter and never store holes.
- Shape: `takes(o)` gives one rectangle, `AtlasConstraints.bounds(o)`. A bent stream would return one per leg there.
- Height: only what lies at the same height is cut, so `position[2]` is the street's height, never the water's.
- A strip of 대지 under 1 m beside it disappears (`SLIVER`). Streets and sidewalks are not cut: what crosses is a bridge.

## 4. An opening: what lies below the street [P]

`app/openings.js` paints it, called by `arrange()` in `app/editor.js`. A part has one of these marks:

| Mark | Meaning |
|---|---|
| `bed` | the picture of walls, water and walk, on the ground before all streets; `bed.pits` are its open rectangles |
| `pit` | stands down there (its own `position[2]` is below 0): painted right after the bed, clipped to it. What of it reaches above the street comes once more as `…/above` |
| `opening` | the cut itself, for the pointer and for the simple drawing |
| `sunk` | a part of the structure below the street, such as the body of a bridge or stairs |

- Give all walls. Faces that look away from the eye are dropped. Where a stream leaves the drawing it has no wall and no rail, or it looks like a pool.
- `Levels.order` must leave out ground (`ground` below 5), or the parts in the pit come in the wrong order.
- Clip names differ between card, hand and scene. Clip rectangles larger than about 1e6 fail in Chrome.
- A crown above the wall is clipped with its own outline, not with a flat ellipse at street height.
- Shadows down there have a path of their own at their own height (`level` in `draw()` of `app/suncast.js`), clipped to the opening.
- Levels: walk -3.0, water -3.4, underside of a bridge -0.5, so 2.5 m stay free for bicycles (KDS 51 90 10). A narrow opening needs shallower water, or nothing of the water is seen.
- Two openings become one only if line, width, levels and walk are the same. Otherwise each keeps its own wall, with one rail between them.
- What has a walk on one side only gets it on the far side of the view in which it is drawn: at 45 degrees the near wall hides everything at its foot. A choice in the panel (반대쪽) turns it.

A new structure below the street also has to be known by: `giveWay`, `remove`, `planSet` and `isFloor` in `app/editor.js`; `streamIssue` and `streetPlan` in `app/constraints.js`; the heights in `AtlasModuleRow.plan`; `AtlasDaylight.lighting`; `app/massing.js`; `plan` in `app/walkstroke.js`; `dock` in `app/roadstroke.js`; `taken` in `app/freespot.js`; `app/carry.js`. `grep -n "AtlasStreams\|Streams\." app/*.js` shows how each one asks.

**A bridge may be several streets or sidewalks in line.** When one of them is deleted, moved or cut, the rest must end at the bank and not hang over the water: `retreat` in `app/streamplan.js`, at the end of `planEdit` in `app/editor.js`. A plan that cuts something hands the cut scene on as `plan.base`; whatever changes the plan later has to start from that base. When a bridge moves, the stairs down beside it move too: tell `G.settleMany` about the opening as well.

## 5. What comes next

**지하보도 입구** [drawing P, `show.py entrance`; rest N]
A second code in `app/overpass.js` or beside it. `frame()` puts `top` at -2400 and the steps rise outwards; one opening on each side of the street, rails on three sides. 17 steps show, below that it is dark. It lies on a sidewalk that nothing crosses, so its bed comes after the paving, not before all ground. Leave the 지하철 계단 alone: its one size is also written in `app/ground.js` and `app/shelter.js`, and it carries a station sign.

**고가도로, no ramps** [drawing P, `show.py viaduct`; rest N]: a `road.straight` with `position[2]` 6200.
- Right already [P]: it joins no street below, traffic follows the street of its own height, 대지 below stays whole, a sidewalk can be drawn under it, the height is saved.
- Wrong [P]: whatever is below gets height 6200. Tried and right: give `surface()` in `app/ground.js` only `objects.filter(o=>o.code!==road||o.position[2]<=item.position[2]+600)`.
- Wrong [P]: houses and trees below are refused. Compare heights in `check()` and `roadsideIssue()` of `app/constraints.js`; `sameLevel` is there.
- Then: `location()` gives a raised street its volumes, girder, walls and asphalt, as `trials/raised.js` does. A new `viaduct.js` has the tile and the piers, clear of the lanes. `app/levels.js` needs floors for vehicles, but `has()` goes by code and would make every street a structure: let it look at the height too.

**고가역** [drawing P, `show.py station`; rest N]: one code, all floors in one `levels`. Stairs and lifts are those of `app/overpass.js`, piers those of the 고가도로. Needs a train; mostly artwork.

**지하차도** [drawing P, `show.py underpass`; rest N]: an opening with a sloping floor and a code of its own in place of the middle of a street, because `road.straight` is painted over every opening. `covers()` cuts the 대지. Vehicles lean by one SVG skew (`spikeRamps` in `trials/raised.js`). Both ends must count as street ends in `app/roadjoins.js` and `app/snapping.js`.

**Big river, boats** [drawing P, `show.py river`, `show.py boat`; rest N]: 둔치 is a wide walk at -2.7, a boat is a volume with a floor at water level.

Order: 지하보도 입구 (small now), 고가도로, 고가역, 지하차도 and all ramps last: long, sloping, most rules.
- Name what lies in the water `water.…`. Sets delete `crossing.…`, and `road.…` is refused by houses and sidewalks.
- A raised street hides half of what is behind it. Legal ramps are longer than most scenes: end the road at the edge of the drawing.

## 6. Sizes that matter

| Thing | Sizes in metres |
|---|---|
| Room above a street | 4.5; with a later layer of asphalt 4.7 (used); 4.2 on local streets if unavoidable; 3 for small cars only |
| 육교 | wide 1.5, 2.25, 3, 3.75 or 4.5 between the rails, by people per minute; rails 0.1 thick, at least 1 high (built 1.1), handrail on the stairs 0.8 to 0.9 (built 0.85); steps 0.15 × 0.3; a landing above 3. Stairs as wide as the deck, at least 1.5, but never so wide that less than 2 of sidewalk is left: a sidewalk of 4.1. With no crosswalk within 30 m it has to suit people who cannot climb (교통약자법 시행규칙 별표 1 제3호나목1)): lift car at least 1.1 × 1.4, door 0.8, free ground 1.5 × 1.5 before it. A 1:18 ramp would be 92 long |
| 하천 | no rule names a width. Built: 16 (산책로 하천), 10 (동네 개천), 5 (좁은 물길), 40 (넓은 하천). Big river: 둔치 -2.7, water -3.7 |
| 지하보도 입구 | at least 2 wide, 3 of sidewalk left free (2 where few walk), so the sidewalk needs 4.5 to 5.5; roof and sill against rain |
| 고가도로 | street at 6.2 = 4.7 + girder 1.5; piers every 18; a ramp at 8 % is 78 long |
| 지하차도 | floor -5.6 = 4.7 + deck 0.9; each ramp 70 at 8 %, 37 at 15 % (local, 40 km/h), 26 for small cars only |
| 고가역 | hall 5.5, track 9.6, platform 4 wide and 1.135 above the rail, outside stairs 3 wide, rails 1.2. Six cars are 125 long: show 30 to 40 |

`rule.py` names: 도시 하천 `river_channel`, 덮인 하천 `stream`, 승강기 `footbridge_elevator`.

## 7. Checks

- `python3 -B KIT/trials/show.py NAME --project . --out DIR --views 45,135,225,315`, then `--views 75 --pitch 24`. NAME: river, boat, entrance, viaduct, underpass, station. Look at every view. `trials/missing-structures.jpg` shows how they should look.
- `node tools/run-tests.mjs overpass streams roundabout terrace plots carry --jobs=2`; with the mouse `python3 -B tools/test_overpass.py`, `test_streams.py`. Then all Node tests, and `python3 -B tools/run_browser_tests.py`, which repeats a failure alone.
- Look at pictures from 45, 135, 225, 315, one angle between them and one low view, by day and by night, in the coloured and in a plain style.
