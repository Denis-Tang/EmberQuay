import * as THREE from 'three';

const HIT_MIST_LIFE = 0.28;

function hitMistTexture() {
  const size = 48;
  const pixels = new Uint8Array(size * size * 4).fill(255);
  // Overlapping soft lobes make one irregular cloud, with no hard outline or drops.
  const lobes = [[.51, .51, .35, .29, .74], [.34, .55, .24, .21, .55],
    [.66, .43, .26, .23, .54], [.57, .69, .24, .18, .37]];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let clear = 1;
    for (const [cx, cy, rx, ry, weight] of lobes) {
      const q = Math.max(0, 1 - ((x / (size - 1) - cx) / rx) ** 2 - ((y / (size - 1) - cy) / ry) ** 2);
      clear *= 1 - weight * q * q;
    }
    pixels[(y * size + x) * 4 + 3] = Math.round((1 - clear) * 255);
  }
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// Fixed-size pools keep firing and impacts allocation-light even under load.
export function createEffects(scene, { reference = false } = {}) {
  const group = new THREE.Group();
  scene.add(group);
  const dummy = new THREE.Object3D();
  const up = new THREE.Vector3(0, 1, 0);
  const forward = new THREE.Vector3(0, 0, 1);
  const temp = new THREE.Vector3();
  const color = new THREE.Color();

  function pool(size, geometry, material) {
    const mesh = new THREE.InstancedMesh(geometry, material, size);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.visible = reference;
    group.add(mesh);
    const items = Array.from({ length: size }, () => ({
      active: false, position: new THREE.Vector3(), velocity: new THREE.Vector3(),
      direction: new THREE.Vector3(), rotation: new THREE.Quaternion(),
    }));
    dummy.scale.setScalar(0);
    dummy.updateMatrix();
    for (let i = 0; i < size; i++) mesh.setMatrixAt(i, dummy.matrix);
    mesh.instanceMatrix.needsUpdate = true;
    return { mesh, items, next: 0, active: 0 };
  }

  const tracers = pool(32, new THREE.CylinderGeometry(0.68, 0.24, 1, 5),
    new THREE.MeshBasicMaterial({ color: 0xffcf91, transparent: true, opacity: 0.64, depthWrite: false, blending: THREE.AdditiveBlending }));
  const dust = pool(128, new THREE.IcosahedronGeometry(1, 1),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.32, depthWrite: false }));
  const chips = pool(160, new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const casings = pool(48, new THREE.CylinderGeometry(0.035, 0.035, 0.15, 6),
    new THREE.MeshStandardMaterial({ color: 0xb99035, metalness: 0.75, roughness: 0.32 }));
  const decals = pool(30, new THREE.CircleGeometry(1, 8),
    new THREE.MeshBasicMaterial({ color: 0x26231f, transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 }));
  const mistMap = hitMistTexture();
  const mistPoint = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3));
  const hitMist = Array.from({ length: 16 }, () => {
    const material = new THREE.PointsMaterial({ color: 0xcb5963, map: mistMap, transparent: true, depthWrite: false });
    const cloud = new THREE.Points(mistPoint, material);
    cloud.visible = false;
    cloud.frustumCulled = false;
    group.add(cloud);
    return { cloud, velocity: new THREE.Vector3(), age: 0 };
  });
  let nextMist = 0;

  function take(p) {
    const index = p.next;
    p.next = (index + 1) % p.items.length;
    const item = p.items[index];
    if (!item.active) p.active++;
    item.active = true;
    p.mesh.visible = true;
    item.index = index;
    return item;
  }

  function deactivate(p, item) {
    item.active = false;
    if (--p.active === 0 && !reference) p.mesh.visible = false;
  }

  function draw(p, item, x, y, z) {
    dummy.position.copy(item.position);
    dummy.quaternion.copy(item.rotation);
    dummy.scale.set(x, y, z);
    dummy.updateMatrix();
    p.mesh.setMatrixAt(item.index, dummy.matrix);
    p.mesh.instanceMatrix.needsUpdate = true;
  }

  function tint(p, item, hex) {
    p.mesh.setColorAt(item.index, color.setHex(hex));
    p.mesh.instanceColor.needsUpdate = true;
  }

  function tracer(from, to, local = false) {
    const item = take(tracers);
    item.position.copy(from);
    item.direction.subVectors(to, from);
    item.distance = item.direction.length();
    if (item.distance < 0.001) {
      deactivate(tracers, item);
      draw(tracers, item, 0, 0, 0);
      return;
    }
    item.direction.multiplyScalar(1 / item.distance);
    item.rotation.setFromUnitVectors(up, item.direction);
    item.travel = 0;
    item.mid = 0;
    item.length = Math.min(item.distance, local ? 1.65 : 2.05);
    item.width = local ? 0.006 : 0.009;
    draw(tracers, item, item.width, 0.001, item.width);
  }

  function impact(position, normal, flesh = false) {
    temp.copy(normal);
    if (temp.lengthSq() < 0.000001) temp.copy(up);
    else temp.normalize();
    if (flesh) {
      const mist = hitMist[nextMist];
      nextMist = (nextMist + 1) % hitMist.length;
      // The hit capsule can lie inside clothing; bias toward the incoming shot.
      mist.cloud.position.copy(position).addScaledVector(temp, 0.14);
      mist.velocity.copy(temp).multiplyScalar(0.38);
      mist.velocity.y += 0.11;
      mist.age = 0;
      mist.cloud.material.size = 0.64;
      mist.cloud.material.opacity = 0.70;
      mist.cloud.visible = true;
      return;
    }
    for (let i = 0; i < 7; i++) {
      const item = take(dust);
      item.position.copy(position).addScaledVector(temp, 0.025);
      item.velocity.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5)
        .multiplyScalar(1.2).addScaledVector(temp, 0.5 + Math.random());
      item.rotation.identity();
      item.life = item.maxLife = 0.3 + Math.random() * 0.3;
      item.size = 0.09 + Math.random() * 0.07;
      tint(dust, item, 0x9c9080);
      draw(dust, item, item.size, item.size, item.size);
    }
    for (let i = 0; i < 8; i++) {
      const item = take(chips);
      item.position.copy(position).addScaledVector(temp, 0.025);
      item.velocity.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5)
        .multiplyScalar(3.5).addScaledVector(temp, 1 + Math.random() * 2);
      item.rotation.setFromEuler(dummy.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3));
      item.life = item.maxLife = 0.2 + Math.random() * 0.35;
      item.size = 0.025 + Math.random() * 0.025;
      tint(chips, item, i % 3 === 0 ? 0xffb958 : 0xafa18d);
      draw(chips, item, item.size, item.size * 1.8, item.size);
    }
    const item = take(decals);
    item.position.copy(position).addScaledVector(temp, 0.008);
    item.rotation.setFromUnitVectors(forward, temp);
    const size = 0.035 + Math.random() * 0.025;
    draw(decals, item, size, size, size);
  }

  function casing(position, velocity) {
    const item = take(casings);
    item.position.copy(position);
    item.velocity.copy(velocity);
    item.rotation.identity();
    item.life = item.maxLife = 1.5;
    item.spin = 8 + Math.random() * 12;
    draw(casings, item, 1, 1, 1);
  }

  function update(dt) {
    if (!(dt > 0)) return;
    for (const mist of hitMist) {
      if (!mist.cloud.visible) continue;
      mist.age += dt;
      const progress = mist.age / HIT_MIST_LIFE;
      if (progress >= 1) {
        mist.cloud.visible = false;
      } else {
        mist.cloud.position.addScaledVector(mist.velocity, dt);
        mist.cloud.material.size = 0.64 + 0.35 * progress;
        mist.cloud.material.opacity = 0.70 * (1 - THREE.MathUtils.smoothstep(progress, 0.18, 1));
      }
    }
    for (const item of tracers.items) {
      if (!item.active) continue;
      item.travel += dt * 180;
      const head = Math.min(item.travel, item.distance);
      const tail = Math.max(0, item.travel - item.length);
      if (tail >= item.distance) {
        deactivate(tracers, item);
        draw(tracers, item, 0, 0, 0);
      } else {
        // The starting point is retained separately from the rendered midpoint.
        item.position.addScaledVector(item.direction, (head + tail) * 0.5 - (item.mid || 0));
        item.mid = (head + tail) * 0.5;
        draw(tracers, item, item.width, Math.max(0.001, head - tail), item.width);
      }
    }
    for (const p of [dust, chips, casings]) {
      for (const item of p.items) {
        if (!item.active) continue;
        item.life -= dt;
        if (item.life <= 0) {
          deactivate(p, item);
          draw(p, item, 0, 0, 0);
          continue;
        }
        item.position.addScaledVector(item.velocity, dt);
        item.velocity.y -= (p === dust ? 0.8 : 9.8) * dt;
        const remaining = item.life / item.maxLife;
        if (p === casings) {
          dummy.rotation.set(item.spin * dt, item.spin * 0.7 * dt, 0);
          item.rotation.multiply(dummy.quaternion);
          draw(p, item, 1, 1, 1);
        } else {
          const size = item.size * (p === dust ? (2 - remaining) * remaining : remaining);
          draw(p, item, size, p === chips ? size * 1.8 : size, size);
        }
      }
    }
  }

  function reset() {
    for (const mist of hitMist) mist.cloud.visible = false;
    nextMist = 0;
    for (const p of [tracers, dust, chips, casings, decals]) {
      p.items.forEach((item, index) => {
        item.active = false;
        item.index = index;
        draw(p, item, 0, 0, 0);
      });
      p.next = 0;
      p.active = 0;
      p.mesh.visible = reference;
    }
  }

  return { tracer, impact, casing, update, reset };
}
