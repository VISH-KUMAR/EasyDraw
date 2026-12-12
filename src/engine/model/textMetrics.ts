/**
 * model/textMetrics.ts — measure text with a shared scratch context.
 *
 * Results are baked into TextShape.w/h at commit time so everything
 * downstream (bbox, hit test, serialization, undo) treats text like any
 * other rect-ish shape — no canvas needed.
 */

let scratch: CanvasRenderingContext2D | null = null;

export function measureText(
  text: string,
  fontSize: number,
  fontFamily: string,
): { w: number; h: number } {
  scratch ??= document.createElement("canvas").getContext("2d");
  if (!scratch) {
    // No DOM (unit tests): approximate — half-em width, 1.2em height.
    return { w: text.length * fontSize * 0.5, h: fontSize * 1.2 };
  }
  scratch.font = `${fontSize}px ${fontFamily}`;
  const m = scratch.measureText(text);
  // Width is exact; height uses the common 1.2em line box (ascent+descent
  // from the metrics would drift per font — keep it predictable).
  return { w: Math.max(m.width, 1), h: fontSize * 1.2 };
}
