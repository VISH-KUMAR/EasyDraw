/**
 * import/importFiles.ts — file → shapes (Stage 9).
 *
 * Raster: FileReader data URL → ImageShape (bytes inside the shape →
 * serializable, undoable, survives IndexedDB persistence in Stage 11).
 *
 * SVG: DOMParser → walk shape elements → our model. THE big fidelity
 * decision: <path> `d` is flattened to a polyline via getPointAtLength
 * sampling rather than adding a "raw path data" variant to the Shape
 * union. Sampling keeps every downstream system (bbox, transforms, hit
 * testing, serialization) working unchanged — the cost is curves become
 * dense polylines. Limits are documented in docs/IMPORT.md.
 */
import type { Pt, Shape, Style } from "../types";
import {
  imageShape,
  rectShape,
  ellipseShape,
  lineShape,
  pathShape,
} from "../model/shapes";

/** Cap imported content at this size on its largest side (world units). */
const IMPORT_MAX_SIZE = 600;

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

export async function fileToShapes(file: File, at: Pt): Promise<Shape[]> {
  const isSvg = file.type === "image/svg+xml" || /\.svg$/i.test(file.name);
  if (isSvg) return svgToShapes(await file.text(), at);
  if (file.type.startsWith("image/")) return [await rasterToShape(file, at)];
  return [];
}

// ---------------------------------------------------------------------------
// Raster
// ---------------------------------------------------------------------------

async function rasterToShape(file: File, at: Pt): Promise<Shape> {
  const src = await readAsDataURL(file);
  const { w, h } = await imageSize(src);
  const s = Math.min(1, IMPORT_MAX_SIZE / Math.max(w, h));
  const dw = w * s;
  const dh = h * s;
  return imageShape(at.x - dw / 2, at.y - dh / 2, dw, dh, src);
}

function readAsDataURL(file: File): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result as string);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(file);
  });
}

function imageSize(src: string): Promise<{ w: number; h: number }> {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res({ w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => rej(new Error("image decode failed"));
    img.src = src;
  });
}

// ---------------------------------------------------------------------------
// SVG
// ---------------------------------------------------------------------------

/** 2×3 affine {a,b,c,d,e,f}: x' = ax+cy+e, y' = bx+dy+f. */
interface Mat {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
}
const IDENT: Mat = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
const mul = (m: Mat, n: Mat): Mat => ({
  a: m.a * n.a + m.c * n.b,
  b: m.b * n.a + m.d * n.b,
  c: m.a * n.c + m.c * n.d,
  d: m.b * n.c + m.d * n.d,
  e: m.a * n.e + m.c * n.f + m.e,
  f: m.b * n.e + m.d * n.f + m.f,
});
const apply = (m: Mat, x: number, y: number): Pt => ({
  x: m.a * x + m.c * y + m.e,
  y: m.b * x + m.d * y + m.f,
});

function parseTransform(attr: string | null): Mat {
  if (!attr) return IDENT;
  let m = IDENT;
  const re = /(matrix|translate|scale|rotate)\s*\(([^)]*)\)/g;
  for (const [, fn, argStr] of attr.matchAll(re)) {
    const n = argStr!.trim().split(/[\s,]+/).map(Number);
    let t = IDENT;
    if (fn === "matrix" && n.length === 6) {
      t = { a: n[0]!, b: n[1]!, c: n[2]!, d: n[3]!, e: n[4]!, f: n[5]! };
    } else if (fn === "translate") {
      t = { ...IDENT, e: n[0] ?? 0, f: n[1] ?? 0 };
    } else if (fn === "scale") {
      t = { ...IDENT, a: n[0] ?? 1, d: n[1] ?? n[0] ?? 1 };
    } else if (fn === "rotate") {
      const rad = ((n[0] ?? 0) * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const [cx, cy] = n.length >= 3 ? [n[1]!, n[2]!] : [0, 0];
      // rotate(cx,cy) = T(cx,cy)·R·T(−cx,−cy)
      t = mul(
        { ...IDENT, e: cx, f: cy },
        mul({ a: cos, b: sin, c: -sin, d: cos, e: 0, f: 0 }, { ...IDENT, e: -cx, f: -cy }),
      );
    }
    m = mul(m, t);
  }
  return m;
}

/** Presentation attrs, inherited down the tree like SVG does. */
interface Paint {
  fill: string | null;
  stroke: string | null;
  strokeWidth: number;
  opacity: number;
}

function readPaint(el: Element, parent: Paint): Paint {
  const attr = (k: string) =>
    el.getAttribute(k) ??
    ((el as SVGElement).style?.getPropertyValue(k) || undefined);
  const color = (k: string, fallback: string | null) => {
    const v = attr(k);
    if (v === undefined) return fallback;
    if (v === "none" || v === "transparent") return null;
    return v;
  };
  const sw = attr("stroke-width");
  const op = attr("opacity");
  return {
    // SVG default: black fill, no stroke.
    fill: color("fill", parent.fill),
    stroke: color("stroke", parent.stroke),
    strokeWidth: sw !== undefined ? parseFloat(sw) || 0 : parent.strokeWidth,
    opacity: op !== undefined ? parseFloat(op) : parent.opacity,
  };
}

const DEFAULT_PAINT: Paint = { fill: "#000000", stroke: null, strokeWidth: 0, opacity: 1 };

function styleOf(p: Paint): Partial<Style> {
  return {
    stroke: p.stroke ?? "#000000",
    strokeWidth: p.stroke ? Math.max(p.strokeWidth, 0.5) : 0,
    fill: p.fill,
    opacity: p.opacity,
  };
}

/** Sample a <path> element into a polyline. `d` may hold several subpaths
 *  (M commands) — split first so sampling never stitches across them. */
function flattenPath(el: SVGPathElement, m: Mat): { pts: Pt[]; closed: boolean }[] {
  const d = el.getAttribute("d") ?? "";
  const subs = d.match(/[Mm][^Mm]*/g) ?? [];
  const out: { pts: Pt[]; closed: boolean }[] = [];
  for (const sub of subs) {
    const probe = document.createElementNS("http://www.w3.org/2000/svg", "path");
    probe.setAttribute("d", sub);
    const len = probe.getTotalLength();
    if (len <= 0) continue;
    const steps = Math.min(Math.max(Math.ceil(len / 1.5), 24), 2000);
    const pts: Pt[] = [];
    for (let i = 0; i <= steps; i++) {
      const p = probe.getPointAtLength((len * i) / steps);
      pts.push(apply(m, p.x, p.y));
    }
    out.push({ pts, closed: /[zZ]\s*$/.test(sub) });
  }
  return out;
}

function ptsFromAttr(v: string | null, m: Mat): Pt[] {
  if (!v) return [];
  const n = v.trim().split(/[\s,]+/).map(Number);
  const pts: Pt[] = [];
  for (let i = 0; i + 1 < n.length; i += 2) pts.push(apply(m, n[i]!, n[i + 1]!));
  return pts;
}

/** Depth-first element walk producing shapes, composing transforms and
 *  inheriting paint — mirrors how SVG itself resolves them. */
function walk(el: Element, m: Mat, paint: Paint, out: Shape[]): void {
  const p = readPaint(el, paint);
  const mat = mul(m, parseTransform(el.getAttribute("transform")));
  const st = styleOf(p);
  const num = (k: string) => parseFloat(el.getAttribute(k) ?? "0") || 0;

  switch (el.tagName) {
    case "rect": {
      const a = apply(mat, num("x"), num("y"));
      const b = apply(mat, num("x") + num("width"), num("y") + num("height"));
      out.push(rectShape(a.x, a.y, b.x - a.x, b.y - a.y, st));
      return;
    }
    case "circle":
    case "ellipse": {
      const cx = num("cx");
      const cy = num("cy");
      const rx = el.tagName === "circle" ? num("r") : num("rx");
      const ry = el.tagName === "circle" ? num("r") : num("ry");
      if (mat.b === 0 && mat.c === 0) {
        // Axis-aligned transform → stay an EllipseShape (better fidelity
        // + resizable radii). Rotation/skew → fall through to sampling.
        const c = apply(mat, cx, cy);
        out.push(ellipseShape(c.x, c.y, rx * Math.abs(mat.a), ry * Math.abs(mat.d), st));
        return;
      }
      // Rotated/skewed ellipse: express it as two arc commands and sample.
      const probe = document.createElementNS("http://www.w3.org/2000/svg", "path");
      probe.setAttribute(
        "d",
        `M ${cx - rx} ${cy} a ${rx} ${ry} 0 1 0 ${2 * rx} 0 a ${rx} ${ry} 0 1 0 ${-2 * rx} 0 z`,
      );
      const len = probe.getTotalLength();
      const steps = Math.min(Math.max(Math.ceil(len / 1.5), 32), 2000);
      const pts: Pt[] = [];
      for (let i = 0; i <= steps; i++) {
        const q = probe.getPointAtLength((len * i) / steps);
        pts.push(apply(mat, q.x, q.y));
      }
      out.push(pathShape(pts, true, st));
      return;
    }
    case "line": {
      const a = apply(mat, num("x1"), num("y1"));
      const b = apply(mat, num("x2"), num("y2"));
      out.push(lineShape(a.x, a.y, b.x, b.y, st));
      return;
    }
    case "polyline":
      out.push(pathShape(ptsFromAttr(el.getAttribute("points"), mat), false, st));
      return;
    case "polygon":
      out.push(pathShape(ptsFromAttr(el.getAttribute("points"), mat), true, st));
      return;
    case "path":
      for (const s of flattenPath(el as SVGPathElement, mat)) {
        out.push(pathShape(s.pts, s.closed, st));
      }
      return;
    case "g":
    case "svg":
    case "a":
    case "switch":
      break; // containers — recurse below
    default:
      return; // text/image/defs/clipPath/… — documented non-goals
  }
  for (const child of el.children) walk(child, mat, p, out);
}

export function svgToShapes(svgText: string, at: Pt): Shape[] {
  const dom = new DOMParser().parseFromString(svgText, "image/svg+xml");
  const root = dom.documentElement;
  if (root.tagName !== "svg") throw new Error("not an SVG document");

  // viewBox → local uniform scale (preserve aspect, cap to IMPORT_MAX_SIZE).
  const vb = (root.getAttribute("viewBox") ?? "").trim().split(/[\s,]+/).map(Number);
  const [vx, vy, vw, vh] =
    vb.length === 4 && vb[2]! > 0 && vb[3]! > 0
      ? (vb as [number, number, number, number])
      : [0, 0, parseFloat(root.getAttribute("width") ?? "100") || 100, parseFloat(root.getAttribute("height") ?? "100") || 100];
  const toLocal: Mat = {
    a: 1, b: 0, c: 0, d: 1,
    e: -vx, f: -vy,
  };
  const localScale = Math.min(1, IMPORT_MAX_SIZE / Math.max(vw, vh));

  const raw: Shape[] = [];
  walk(root, mul({ ...IDENT, a: localScale, d: localScale }, toLocal), DEFAULT_PAINT, raw);
  if (raw.length === 0) return [];

  // Center the imported content's bbox on the drop/picker point.
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const s of raw) {
    const pts = s.type === "rect" || s.type === "image" || s.type === "text"
      ? [{ x: s.x, y: s.y }, { x: s.x + s.w, y: s.y + s.h }]
      : s.type === "ellipse"
        ? [{ x: s.cx - s.rx, y: s.cy - s.ry }, { x: s.cx + s.rx, y: s.cy + s.ry }]
        : s.type === "line"
          ? [{ x: s.x1, y: s.y1 }, { x: s.x2, y: s.y2 }]
          : s.points;
    for (const p of pts) {
      minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
    }
  }
  const dx = at.x - (minX + maxX) / 2;
  const dy = at.y - (minY + maxY) / 2;
  if (dx === 0 && dy === 0) return raw;
  // Offset every shape by the same delta — reuse the command transform.
  return raw.map((s) => offsetShape(s, dx, dy));
}

function offsetShape(s: Shape, dx: number, dy: number): Shape {
  switch (s.type) {
    case "rect":
    case "text":
    case "image":
      return { ...s, x: s.x + dx, y: s.y + dy };
    case "ellipse":
      return { ...s, cx: s.cx + dx, cy: s.cy + dy };
    case "line":
      return { ...s, x1: s.x1 + dx, y1: s.y1 + dy, x2: s.x2 + dx, y2: s.y2 + dy };
    case "path":
      return { ...s, points: s.points.map((p) => ({ x: p.x + dx, y: p.y + dy })) };
  }
}
