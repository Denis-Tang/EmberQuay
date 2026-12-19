import * as T from 'three';

// Closest point on the opaque geometry in world space, including indexed meshes.
export function surfaceDistance(group, point) {
  group.updateWorldMatrix(true, true);
  const triangle = new T.Triangle(), closest = new T.Vector3();
  let min = Infinity;
  group.traverse(o => {
    if (!o.isMesh || o.material.transparent) return;
    const { index, attributes: { position } } = o.geometry;
    for (let i = 0; i < (index ? index.count : position.count); i += 3) {
      triangle.a.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(o.matrixWorld);
      triangle.b.fromBufferAttribute(position, index ? index.getX(i + 1) : i + 1).applyMatrix4(o.matrixWorld);
      triangle.c.fromBufferAttribute(position, index ? index.getX(i + 2) : i + 2).applyMatrix4(o.matrixWorld);
      triangle.closestPointToPoint(point, closest);
      min = Math.min(min, closest.distanceToSquared(point));
    }
  });
  return Math.sqrt(min);
}
