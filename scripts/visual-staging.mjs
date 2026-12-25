// Preserved camera and actor coordinates for existing image comparisons.
const original = {
  cyber: {
    camClose: { x: 0.9, y: 1.52, z: 19.6, yaw: 0, pitch: -0.05 },
    botClose: { x: 0.9, z: 16.0, yaw: 0 },
    camMid: { x: 0.9, y: 1.58, z: 22.8, yaw: 0, pitch: -0.02 },
    botMid: { x: 0.9, z: 11.2, yaw: 0 },
  },
  harbor: {
    camClose: { x: -1.75, y: 1.52, z: 25.05, yaw: Math.PI / 2, pitch: -0.05 },
    botClose: { x: -5.4, z: 25.05, yaw: Math.PI / 2 },
    camMid: { x: -1.75, y: 1.58, z: 25.05, yaw: Math.PI / 2, pitch: -0.02 },
    botMid: { x: -12.5, z: 25.05, yaw: Math.PI / 2 },
  },
};

export function visualStaging(id, shots) {
  const legacy = original[id];
  if (legacy) {
    const side = (bot, offset, turn) => ({
      x: bot.x + (bot.yaw ? 0 : offset), z: bot.z + (bot.yaw ? offset : 0), yaw: bot.yaw + turn,
    });
    return { ...legacy, sideClose: side(legacy.botClose, 1.05, .75), sideMid: side(legacy.botMid, 1.4, -.5),
      parkSpots: [[-16, -16], [16, -16], [-16, 16], [16, 16], [0, -18], [-12, 0], [12, 0]] };
  }

  // Drop the authored shot to eye height. From ridge's vista look straight down
  // -Z at the telescope support. Ruins frames the shrine, garden the glasshouse.
  const anchor = {
    arcade: { ...shots.vista, yaw: 0 },
    ridge: { ...shots.vista, yaw: 0 },
    ruins: shots.facade,
    garden: shots.quay,
    vespera: shots.facade,
  }[id];
  if (!anchor) throw new Error(`No character staging for ${id}`);
  const { x, z, yaw } = anchor;
  const s = Math.sin(yaw), c = Math.cos(yaw);
  // Match cyber's distances and actor spacing in the camera's local axes.
  const actor = (forward, right = 0, turn = 0) => ({
    x: x - s * forward + c * right, z: z - c * forward - s * right, yaw: yaw + turn,
  });
  return {
    camClose: { x, y: 1.52, z, yaw, pitch: -.05 },
    camMid: { x, y: 1.58, z, yaw, pitch: -.02 },
    botClose: actor(3.6), sideClose: actor(3.6, 1.05, .75),
    botMid: actor(11.6), sideMid: actor(11.6, 1.4, -.5),
    parkSpots: [[x + 2 * s, z + 2 * c]],
  };
}
