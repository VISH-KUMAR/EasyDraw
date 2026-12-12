/**
 * export/exportFiles.ts — PNG / SVG / JSON export (Stage 11).
 *
 * - PNG: re-render the doc into an offscreen canvas sized to the union
 *   bbox × scale — reuses `drawScene` with a fresh PathCache/ImageCache,
 *   so export can't diverge from on-screen rendering.
 * - SVG: hand serialization back to SVG elements (the inverse of
 *   importFiles' parse — arrowheads become a triangle subpath the same
 *   way the canvas renderer draws them).
 * - JSON: the StoredDoc record, pretty-printed — the same bytes
 *   autosave writes to IndexedDB.
 *
 * `Path2D`/`Image` are DOM APIs — this module is UI-side, not
 * Node-testable, same as scene.ts.
 */
import type { Doc, Shape, Style } from "../types";
import type { BBox } from "../geometry/bbox";
import { bboxInflate } from "../geometry/bbox";
import { unionBBox } from "../geometry/transform";
import { ViewTransform } from "../render/viewTransform";
import { drawScene } from "../render/scene";
import { CullIndex } from "../render/cullIndex";
import { PathCache } from "../model/pathCache";
import { ImageCache } from "../model/imageCache";
import { arrowHeadTriangle } from "../model/shapes";
import { serializeDoc, deserializeDoc, docMeta } from "../persist/db";
import type { DocMeta } from "../persist/db";

const PAD = 12; // world units of padding around the exported bbox

function docBBox(doc: Doc): BBox {
  const bb = unionBBox([...doc.shapes.values()]);
  return bb ?? { minX: 0, minY: 0, maxX: 100, maxY: 100 }; // empty doc
}

// -- PNG ---------------------------------------------------------------------

/** Wait until every image shape's data URL is decoded (bounded — a
 *  failed decode just exports without that image). */
async function ensureImages(cache: ImageCache, doc: Doc): Promise<void> {
  const srcs = [...doc.shapes.values()]
    .filter((s): s is Shape & { type: "image" } => s.type === "image")
    .map((s) => s.src);
  for (let i = 0; i < 100; i++) {
    if (srcs.every((s) => cache.get(s))) return;
    await new Promise((r) => setTimeout(r, 50));
  }
}

export async function docToPngBlob(doc: Doc, scale = 2): Promise<Blob> {
  const bb = bboxInflate(docBBox(doc), PAD);
  const w = Math.max(1, Math.ceil((bb.maxX - bb.minX) * scale));
  const h = Math.max(1, Math.ceil((bb.maxY - bb.minY) * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  // White backing — the scene canvas paints a background too.
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);

  const view = new ViewTransform();
  view.scale = 1;
  view.tx = -bb.minX;
  view.ty = -bb.minY;
  const pathCache = new PathCache();
  const imageCache = new ImageCache(() => {});
  await ensureImages(imageCache, doc);
  const cull = new CullIndex();
  // dpr=scale folds our export scale into drawScene's transform fold.
  drawScene(ctx, doc, view, pathCache, imageCache, cull, w / scale, h / scale, scale);

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG encode failed"))), "image/png"),
  );
}

// -- SVG ---------------------------------------------------------------------

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function styleAttrs(st: Style, forText = false): string {
  const fill = forText ? st.stroke : (st.fill ?? "none");
  const stroke = forText ? "none" : st.stroke;
  let s = ` fill="${fill}" stroke="${stroke}" stroke-width="${st.strokeWidth}"`;
  if (st.opacity !== 1) s += ` opacity="${st.opacity}"`;
  return s;
}

function shapeToSvg(shape: Shape): string {
  const st = styleAttrs(shape.style);
  switch (shape.type) {
    case "rect": {
      const x = Math.min(shape.x, shape.x + shape.w);
      const y = Math.min(shape.y, shape.y + shape.h);
      return `<rect x="${x}" y="${y}" width="${Math.abs(shape.w)}" height="${Math.abs(shape.h)}"${st}/>`;
    }
    case "ellipse":
      return `<ellipse cx="${shape.cx}" cy="${shape.cy}" rx="${shape.rx}" ry="${shape.ry}"${st}/>`;
    case "line": {
      let s = `<line x1="${shape.x1}" y1="${shape.y1}" x2="${shape.x2}" y2="${shape.y2}"${st}/>`;
      if (shape.head === "arrow") {
        const tri = arrowHeadTriangle(shape);
        if (tri) {
          const [a, b, c] = tri;
          s += `<path d="M${a.x} ${a.y}L${b.x} ${b.y}L${c.x} ${c.y}Z" fill="${shape.style.stroke}" stroke="none"/>`;
        }
      }
      return s;
    }
    case "path": {
      const d = shape.points
        .map((p, i) => `${i === 0 ? "M" : "L"}${p.x} ${p.y}`)
        .join("") + (shape.closed ? "Z" : "");
      return `<path d="${d}"${st}/>`;
    }
    case "text":
      return `<text x="${shape.x}" y="${shape.y}" font-size="${shape.fontSize}" font-family="${esc(shape.fontFamily)}"${styleAttrs(shape.style, true)}>${esc(shape.text)}</text>`;
    case "image":
      return `<image x="${shape.x}" y="${shape.y}" width="${shape.w}" height="${shape.h}" href="${shape.src}"/>`;
  }
}

export function docToSvgString(doc: Doc): string {
  const bb = bboxInflate(docBBox(doc), PAD);
  const body = doc.order
    .map((id) => doc.shapes.get(id))
    .filter((s): s is Shape => !!s)
    .map(shapeToSvg)
    .join("\n  ");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${bb.minX} ${bb.minY} ${bb.maxX - bb.minX} ${bb.maxY - bb.minY}">\n  ${body}\n</svg>\n`;
}

// -- JSON --------------------------------------------------------------------

export const docToJsonString = (doc: Doc) => JSON.stringify(serializeDoc(doc), null, 2);

export function jsonToDoc(json: string): { doc: Doc; meta: DocMeta } {
  const doc = deserializeDoc(JSON.parse(json));
  return { doc, meta: docMeta(doc) };
}

// -- download ----------------------------------------------------------------

export function downloadBlob(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export const downloadText = (name: string, text: string, type = "application/json") =>
  downloadBlob(name, new Blob([text], { type }));
