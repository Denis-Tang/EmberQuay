// Street-level comparisons. Keep these independent of menu and gameplay cameras.
// Each row looks from an open lane toward the face or corner of an actual obstacle.
const views = {
  arcade: [
    ['crossing', -.6, 14.8, 1.8, 8.7],
    ['west', -15.8, .2, -21, -5.9],
    ['records', 1.2, -5.35, 10, -6.7],
    ['dispatch', 21.5, -17.9, 15.2, -13],
  ],
  cyber: [
    ['gates', 1.2, 25.35, .9, 19.4],
    ['dock', -11.3, 24.8, -16.8, 20.25],
    ['market', 22, 23, 16.9, 19.7],
    ['link', -2.7, -10.5, 1, -15.6],
  ],
  harbor: [
    ['market', 1.9, 18.3, -1.4, 12.2],
    ['pier', -5.4, 26.8, -11.4, 24.2],
    ['marina', 4.1, 25.5, 9.14, 23.6],
    ['north', -4.3, -24, -11.2, -23.6],
  ],
  ridge: [
    ['south', -.1, 19.7, -3.8, 13.8],
    ['array', 1, 9.1, 6.6, 3.6],
    ['pass', -18.8, 18.8, -22.2, 11.6],
    ['north', 1.1, -21, 9.4, -20.6],
  ],
  ruins: [
    ['sun', -.6, 19.2, 3.6, 13.4],
    ['court', .25, 8, -5.6, 4.8],
    ['oasis', -18.8, 18.8, -22.2, 12],
    ['gallery', 23.7, -18.4, 22.2, -12],
  ],
  garden: [
    ['orchids', -.4, 24.8, -5.2, 20.2],
    ['citrus', 1.35, 15.4, 4.8, 9.8],
    ['ferns', -10.7, -4.4, -13.6, -12.3],
    ['palms', 18.4, -10.7, 21.2, -5.6],
  ],
  vespera: [
    ['canal-quay', -9.8, 24.5, -16.0, 16.5],
    ['bazaar-lane', 22.8, -11.5, 16.5, -16.5],
    ['drydock-yard', -22.5, 22.0, -33.0, 16.5],
    ['north-ridge', 11.2, -31.5, 15.5, -27.5],
  ],
};

function streetViews(poses) {
  return poses.map(([name, x, z, targetX, targetZ, pitch = .015]) => [name, false, {
    x, z, y: 1.626, yaw: Math.atan2(x - targetX, z - targetZ), pitch, fov: 65,
  }]);
}

export function coverViews(id) {
  return streetViews(views[id]);
}

// Extra art comparisons, independent of the fixed gameplay and gate cameras.
export function gardenTour() {
  return streetViews([
    ['north', -2.9, -3.6, 0, -26, .13],
    ['south', 2.9, 3.6, 0, 26, .13],
    ['east', 5, 2, 26, 0, .085],
    ['west', -5, -2, -26, 0, .085],
    ['fern-bed', -2.7, -6.2, -4.8, -9.8],
    ['lotus', -2.6, 13.2, 0, 0, .31],
    ['sunwheel', 10.7, 2, 11.6, 12.2, .40],
    ['jelly', -11.2, .2, -11.6, -12.2, .39],
  ]);
}
