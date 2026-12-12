/**
 * demoDoc.ts — hardcoded scene used to verify the Stage 3 renderer before
 * drawing tools exist. Deleted/replaced once tools land in Stage 4.
 */
import type { Doc } from "./types";
import {
  addShape,
  createDoc,
  ellipseShape,
  lineShape,
  pathShape,
  rectShape,
} from "./model/shapes";

export function buildDemoDoc(): Doc {
  const doc = createDoc("Demo");

  addShape(
    doc,
    rectShape(80, 80, 220, 140, { stroke: "#1a73e8", strokeWidth: 2, fill: "#e8f0fe" }),
  );
  addShape(
    doc,
    ellipseShape(430, 150, 90, 60, { stroke: "#188038", strokeWidth: 2, fill: "#e6f4ea" }),
  );
  addShape(
    doc,
    lineShape(80, 300, 520, 300, { stroke: "#d93025", strokeWidth: 3 }),
  );
  addShape(
    doc,
    pathShape(
      [
        { x: 100, y: 380 },
        { x: 160, y: 340 },
        { x: 220, y: 420 },
        { x: 280, y: 360 },
        { x: 340, y: 430 },
        { x: 400, y: 370 },
      ],
      false,
      { stroke: "#9334e6", strokeWidth: 3 },
    ),
  );
  addShape(
    doc,
    pathShape(
      [
        { x: 560, y: 90 },
        { x: 660, y: 90 },
        { x: 700, y: 170 },
        { x: 610, y: 230 },
        { x: 540, y: 160 },
      ],
      true,
      { stroke: "#e8710a", strokeWidth: 2, fill: "#fef7e0" },
    ),
  );

  // Pre-select one shape so the overlay's dashed chrome is visible on boot.
  const firstId = doc.order[0];
  if (firstId) doc.selection = new Set([firstId]);

  return doc;
}
