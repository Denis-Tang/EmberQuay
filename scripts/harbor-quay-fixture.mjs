// harbor/prop/west-quay-barrels: large barrel, using the wineBarrels transform.
const yaw = .09, dx = -.458, dz = .095;
export const quayBarrelCenter = {
  x: -23.15 + Math.cos(yaw) * dx + Math.sin(yaw) * dz,
  z: 28.07 - Math.sin(yaw) * dx + Math.cos(yaw) * dz,
};

export function quayBarrelColliders({ blocks }) {
  const { x, z } = quayBarrelCenter;
  const boxes = blocks.filter(b => b.minX <= x && x <= b.maxX && b.minZ <= z && z <= b.maxZ &&
    b.bottom >= -1e-7 && b.top > 0 && b.top < 2);
  const sides = boxes.filter(b => b.bottom <= 1e-7);
  if (sides.length !== 1) throw Error(`Expected one ground-level box at quay barrel center, found ${sides.length}`);
  return { side: sides[0], surface: boxes.reduce((a, b) => b.top > a.top ? b : a) };
}
