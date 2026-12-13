// Each camera starts at 1080p. Keep motion at 60 Hz while reducing pixels
// first, then reduce the number of draws on persistently slow machines.
const levels = [
  {width: 960, fps: 30, mbps: 4},
  {width: 1280, fps: 45, mbps: 9},
  {width: 1280, fps: 60, mbps: 14},
  {width: 1600, fps: 60, mbps: 21},
  {width: 1920, fps: 60, mbps: 32},
  {width: 2560, fps: 60, mbps: 48},
];
const hd = levels.findIndex(level => level.width === 1920);

export function createVideoBudget() {
  let index = hd, slow = 0, stable = 0;
  return {
    get profile() { return levels[index]; },
    // One sample per second. Never infer congestion from a low byte count
    // alone: a stationary camera needs very little bandwidth.
    sample({hostRatio, encodedFps, encodeMs, queueMs, availableMbps, limited, playback}) {
      const current = levels[index];
      const target = current.fps;
      const fps = Math.min(encodedFps, playback?.fps ?? Infinity);
      const ceiling = playback?.qhd ? levels.length - 1 : hd;
      // When WebRTC is ramping back up after loss it can report no quality
      // limitation, even with too little capacity for the current tier.
      const bandwidth = (availableMbps ?? Infinity) / current.mbps;
      const overloaded = hostRatio < .76 || fps < target * .78 || bandwidth < .35 ||
        limited || encodeMs > 850 / target || queueMs > 25;
      const headroom = hostRatio >= .92 && fps >= target * .9 && bandwidth >= .75 &&
        !limited && encodeMs < 600 / target && queueMs < 8;
      slow = overloaded ? slow + 1 : 0;
      stable = headroom && playback && index < ceiling ? stable + 1 : 0;
      if (slow >= 2 || (playback && index > ceiling)) index = Math.max(0, index - 1);
      else if (stable >= 5) index++;
      if (current !== levels[index]) slow = stable = 0;
    },
  };
}
