/**
 * model/imageCache.ts — src → HTMLImageElement, same pattern as PathCache:
 * shapes stay plain serializable data; the DOM object lives in a side
 * cache. `get(src)` returns the loaded image or null while loading — the
 * renderer skips it for that frame and `onReady` triggers a repaint.
 */
export class ImageCache {
  private readonly map = new Map<
    string,
    { img: HTMLImageElement; ready: boolean; failed: boolean }
  >();

  constructor(private readonly onReady: () => void) {}

  /** Loaded image, or null (still loading / failed). */
  get(src: string): HTMLImageElement | null {
    let e = this.map.get(src);
    if (!e) {
      const img = new Image();
      e = { img, ready: false, failed: false };
      img.onload = () => {
        e!.ready = true;
        this.onReady();
      };
      img.onerror = () => {
        e!.failed = true;
      };
      img.src = src;
      this.map.set(src, e);
    }
    return e.ready && !e.failed ? e.img : null;
  }
}
