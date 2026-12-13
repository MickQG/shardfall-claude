/**
 * Spreads sound starts over frames (PERF-11). The simulation's events arrive about 20 times a second, so every third frame
 * would build the node graphs of all of a tick's sounds at once; starting a sound costs the main thread most of a
 * millisecond. Queued here, at most `perFrame` start in a frame and the rest a frame or two later, which no ear notices.
 * A queue that still holds more than `keep` (a burst far beyond what can start soon) lets its oldest go: they would only
 * sound late. Render-side only.
 */
export const SOUND_STARTS_PER_FRAME = 2;
/** Sounds kept waiting at most: about four frames' worth. */
export const SOUND_QUEUE_KEEP = 8;

export class StartQueue<T> {
  private items: T[] = [];
  /** How many were let go because the queue was full, for tests and the debug hook. */
  dropped = 0;

  constructor(
    readonly perFrame = SOUND_STARTS_PER_FRAME,
    readonly keep = SOUND_QUEUE_KEEP,
  ) {}

  get length(): number {
    return this.items.length;
  }

  push(item: T): void {
    this.items.push(item);
    const over = this.items.length - this.keep;
    if (over > 0) {
      this.items.splice(0, over);
      this.dropped += over;
    }
  }

  /** Start this frame's share, oldest first. */
  drain(start: (item: T) => void): void {
    const n = Math.min(this.perFrame, this.items.length);
    if (n === 0) return;
    const now = this.items.splice(0, n);
    for (const it of now) start(it);
  }
}
