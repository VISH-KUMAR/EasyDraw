# Import — supported inputs & fidelity limits

Stage 9 adds file import: toolbar **Import** button (file picker) or
**drag & drop** onto the canvas. Content centers on the drop point
(picker → viewport center). Import is a single undo step per file
(`AddShapesCommand` for multi-shape SVGs).

## Raster (PNG / JPEG / GIF / WebP / …)

- Any `image/*` type → `ImageShape`. Bytes stored as a `data:` URL inside
  the shape → serializable, undoable, survives IndexedDB (Stage 11).
- Drawn via `drawImage` from an `ImageCache` (async decode → repaint on
  ready). Aspect ratio kept; large images capped to 600 world units on
  the longest side.
- Hit-test = the image's own rect.

## SVG

Parsed with `DOMParser`, walked element-by-element into our shape model.

**Supported elements:** `rect`, `circle`, `ellipse`, `line`, `polyline`,
`polygon`, `path`, containers (`svg`, `g`, `a`, `switch`).

**Supported attributes:** `transform` (`matrix`, `translate`, `scale`,
`rotate` — composed down the tree), `fill`, `stroke`, `stroke-width`,
`opacity` (inherited like SVG does), `viewBox` (uniform scale to fit,
capped at 600 world units).

**The big trade-off — `<path>` flattening:** `d` strings (arbitrary
Béziers/arcs) are **sampled into polylines** via `getPointAtLength`
(~1.5-user-unit step, min 24 / max 2000 points per subpath). Visually
near-identical; internally our whole pipeline — bbox, transforms, hit
test, undo — works unchanged with zero new shape variants. Subpaths
(multiple `M`) become separate shapes.

**Deliberately not supported (fidelity limits):**

- `<text>` in SVGs (font stack variance), `<image>` elements inside SVGs
- CSS inside SVGs: `<style>` blocks, classes, `!important` — only
  presentation attributes + inline `style` fill/stroke/stroke-width are read
- Gradients, patterns, masks, filters, clip paths → flattened away or
  ignored (fills become solid or default black)
- `fill-opacity`/`stroke-opacity` (only whole-shape `opacity`)
- SVG animation, scripts, external refs (`use`/`href` external)
- Rotated/skewed ellipses become sampled paths (no EllipseShape for them)

**Undoable:** yes — every import is a command; Cmd+Z removes it.
