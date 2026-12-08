// Count presentation intervals only between consecutive frames that actually draw.
export class FrameMeter {
  constructor(level = 2) {
    this.level = level;
    this.lastDraw = 0;
    this.count = 0;
    this.elapsed = 0;
    this.fast = 0;
    this.slow = 0;
    this.ms = null;
  }
  sample(now, drew) {
    const delta = this.lastDraw ? now - this.lastDraw : 0;
    this.lastDraw = drew ? now : 0;
    if (!drew || delta <= 0 || delta > 1000) return false;
    this.count++;
    this.elapsed += delta;
    if (this.elapsed < 800 || this.count < 3) return false;
    this.ms = this.elapsed / this.count;
    this.slow = this.ms > 22 ? this.slow + 1 : 0;
    this.fast = this.ms < 17.6 ? this.fast + 1 : 0;
    this.elapsed = this.count = 0;
    const before = this.level;
    if (this.slow >= 2 && this.level > 0) this.level--;
    if (this.fast >= 8 && this.level < 2) this.level++;
    if (before !== this.level) this.slow = this.fast = 0;
    return before !== this.level;
  }
}
export const qualityLevels = [
  { name: "ประหยัด", dpr: 0.75, maxWidth: 800, feedWidth: 160, mirrorHz: 6 },
  { name: "สมดุล", dpr: 1.15, maxWidth: 1180, feedWidth: 256, mirrorHz: 10 },
  { name: "สูง", dpr: 1.65, maxWidth: 1640, feedWidth: 384, mirrorHz: 15 },
];
