// Sample consecutive rendered frames only. A parked car can sleep for minutes.
export function frameMeter(initial = 2) {
  let last = null,
    total = 0,
    count = 0,
    slow = 0,
    fast = 0;
  const stats = { tier: initial, fps: 0, ms: 0, calls: 0, lastDraw: 0, slowAtMinimum: 0 };
  return {
    stats,
    idle() {
      last = null;
      stats.slowAtMinimum = 0;
    },
    sample(now, calls, adaptive = true) {
      stats.calls = calls;
      stats.lastDraw = now;
      const interval = last === null ? 0 : (now - last) * 1000;
      last = now;
      if (interval <= 0 || interval > 1000) return false;
      total += interval;
      count++;
      if (total < 800 || count < 4) return false;
      stats.ms = total / count;
      stats.slowAtMinimum = stats.tier === 0 && stats.ms > 85 ? stats.slowAtMinimum + total : 0;
      stats.fps = 1000 / stats.ms;
      total = count = 0;
      slow = stats.ms > 24 ? slow + 1 : 0;
      fast = stats.ms < 17.8 ? fast + 1 : 0;
      const previous = stats.tier;
      if (adaptive && slow >= 2 && stats.tier > 0) {
        stats.tier--;
        slow = fast = 0;
      }
      if (adaptive && fast >= 9 && stats.tier < 2) {
        stats.tier++;
        slow = fast = 0;
      }
      return stats.tier !== previous;
    },
  };
}
