# Cabinet Planner

A cabinet design and cut list tool that runs in the browser. **Live:** https://boyestrous.github.io/cabinet_planner/

 Open `index.html` directly; there is
no build step and nothing to install. Your project is saved in the browser automatically.
Use **Save file** / **Open…** to keep projects as JSON files.

## What it does

- **Cabinets**: base, drawer base, sink, wall, tall and open-box presets. You can edit everything:
  - overall width / height / depth and quantity
  - face frame or frameless construction
  - toe kick: none, notched sides, or a separate base platform (height and setback)
  - back: none, inset in rabbets, or applied, plus optional hanging rails
  - top: full panel, stretchers, or none; butt or dado joinery
  - adjustable or fixed shelves
  - face frame stile/rail widths, center stile, scribe overhang, overlay or inset fronts
  - front layout: a stack of door / drawer / false front / open sections (blank height = auto)
- **Drawings**: a front elevation and a side section of every cabinet, so you can check the geometry.
- **3D view**: every cabinet lined up along a wall, with face frames, shelves, doors, drawer fronts,
  pulls and an optional countertop. You can orbit, pan and zoom, and click a cabinet to select it.
  You can hide the fronts to see inside, set the wall-cabinet height and colours, and save a PNG.
  Layout follows the cabinet list order: base cabinets fill the lower row, wall cabinets fill the
  upper row, and a tall cabinet starts after whichever row is longer, then both rows continue past it.
  `Quantity` places that many copies side by side.
- **Cut list**: parts grouped by material with actual thicknesses. Identical parts are merged
  across cabinets. Includes a CSV export and print view.
- **Shopping list**: sheet counts, lumber boards and board feet, edge banding, cost estimate, and
  hardware (hinges, slides, shelf pins, pulls).
- **Sheet layout**: guillotine nesting (every layout can be cut with a table saw or track saw) that
  respects grain and kerf. Face frame and door lumber is laid out on stock-length sticks.
- **Materials & settings**: your own material library with prices; which material each part uses;
  slab or shaker doors; gaps, overlay and reveal; drawer slide clearances; kerf.

Inputs accept `34 1/2`, `34-1/2`, `34.5`, `23/32`, `18mm` or `1.8cm`. You can switch the display
between inches (rounded to 1/16, 1/32 or 1/64) and millimetres.

## Construction rules used

- Height includes the toe kick and excludes the countertop.
- Face frame depth includes the frame (there is a toggle for this). Frameless depth is the box only.
- With a face frame, the top of the bottom panel is flush with the top of the bottom rail.
- Sides run full height. Bottom, top, stretchers and shelves fit between them, plus dado depth if used.
- An inset back sits in rabbets in the sides and covers the back edges of the bottom and top.
- Doors and drawer fronts: overlay = opening + 2 × overlay; inset = opening − 2 × reveal;
  frameless = zone − gap. Pairs of doors are split with the front gap.
- Drawer boxes: width = opening − slide clearance; height = opening − height clearance;
  depth = the longest listed slide that fits. Front and back fit between the sides, and the bottom
  sits in a groove.
- Shaker: rails = door width − 2 stiles + 2 tenons; panel = frame opening + 2 × (groove − clearance).

Sheet parts list **Length along the grain**.

## Development

```
js/units.js      parsing & formatting
js/defaults.js   materials, settings, presets, example project
js/engine.js     cabinet → parts, fronts, drawer boxes, hardware
js/optimizer.js  sheet nesting & linear stock cutting
js/render.js     SVG drawings
js/scene.js      cabinet run → positioned 3D boxes (pure, tested)
js/view3d.js     three.js viewer (loaded on demand)
vendor/three/    three.js r147 + OrbitControls (MIT), vendored so it works offline and on Pages
js/app.js        UI
```

Run tests with `node --test tests/`.
