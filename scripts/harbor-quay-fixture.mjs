import { wineBarrelLayout } from '../src/props.js';

// harbor/prop/west-quay-barrels: large barrel.
export const quayBarrelCenter = wineBarrelLayout(-23.15, 28.07, .09)[0];

export function quayBarrelColliders({ blocks }) {
  const { x, z } = quayBarrelCenter;
  const boxes = blocks.filter(b => b.minX <= x && x <= b.maxX && b.minZ <= z && z <= b.maxZ &&
    b.bottom >= -1e-7 && b.top > 0 && b.top < 2);
  const sides = boxes.filter(b => b.bottom <= 1e-7);
  if (sides.length !== 1) throw Error(`Expected one ground-level box at quay barrel center, found ${sides.length}`);
  return { side: sides[0], surface: boxes.reduce((a, b) => b.top > a.top ? b : a) };
}
