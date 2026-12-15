import * as THREE from 'three';

export interface Target {
  group: THREE.Group;
  type: 'tank' | 'sam' | 'depot';
  hp: number;
  alive: boolean;
  cooldown: number; // SAM fire timer
  basePos: THREE.Vector3;
}

const tankBodyMat = new THREE.MeshStandardMaterial({ color: 0x4a5d3a, roughness: 0.8 });
const tankDarkMat = new THREE.MeshStandardMaterial({ color: 0x35452a, roughness: 0.8 });
const samMat = new THREE.MeshStandardMaterial({ color: 0x5a5f52, roughness: 0.7 });
const depotMat = new THREE.MeshStandardMaterial({ color: 0x7a6a4a, roughness: 0.9 });

function makeTank(): THREE.Group {
  const g = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.BoxGeometry(6, 2, 10), tankBodyMat);
  hull.position.y = 1.6;
  g.add(hull);
  const turret = new THREE.Mesh(new THREE.BoxGeometry(4, 1.6, 5), tankDarkMat);
  turret.position.y = 3.2;
  g.add(turret);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 6, 8), tankDarkMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 3.3, -4.5);
  g.add(barrel);
  const trackGeo = new THREE.BoxGeometry(1.4, 1.4, 10.4);
  const t1 = new THREE.Mesh(trackGeo, tankDarkMat);
  t1.position.set(-3, 0.9, 0);
  g.add(t1);
  const t2 = new THREE.Mesh(trackGeo, tankDarkMat);
  t2.position.set(3, 0.9, 0);
  g.add(t2);
  return g;
}

function makeSAM(): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(5, 1.6, 9), samMat);
  base.position.y = 1.4;
  g.add(base);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2, 2.6), tankDarkMat);
  cab.position.set(0, 3.1, -2.8);
  g.add(cab);
  // Launcher rack
  const rack = new THREE.Group();
  rack.position.set(0, 3.4, 1.6);
  rack.rotation.x = -0.5;
  for (let i = 0; i < 4; i++) {
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 4.5, 8), samMat);
    tube.rotation.x = Math.PI / 2;
    tube.position.set((i % 2) * 1.1 - 0.55, Math.floor(i / 2) * 1.0, 0);
    rack.add(tube);
  }
  g.add(rack);
  const wGeo = new THREE.CylinderGeometry(0.8, 0.8, 0.6, 10);
  wGeo.rotateZ(Math.PI / 2);
  for (const [x, z] of [[-2.4, -2.6], [2.4, -2.6], [-2.4, 2.8], [2.4, 2.8]] as const) {
    const w = new THREE.Mesh(wGeo, tankDarkMat);
    w.position.set(x, 0.8, z);
    g.add(w);
  }
  return g;
}

function makeDepot(): THREE.Group {
  const g = new THREE.Group();
  const b1 = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.5, 6, 12), depotMat);
  b1.position.set(-3, 3, 0);
  g.add(b1);
  const b2 = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.5, 6, 12), depotMat);
  b2.position.set(3, 3, 2);
  g.add(b2);
  const tent = new THREE.Mesh(new THREE.BoxGeometry(8, 3, 5), new THREE.MeshStandardMaterial({ color: 0x6a6f5a, roughness: 1 }));
  tent.position.set(0, 1.5, -6);
  g.add(tent);
  return g;
}

export interface TargetField {
  group: THREE.Group;
  targets: Target[];
}

export function spawnTargetField(
  root: THREE.Object3D,
  heightFn: (x: number, z: number) => number,
  count: number
): TargetField {
  const group = new THREE.Group();
  root.add(group);
  const targets: Target[] = [];

  for (let i = 0; i < count; i++) {
    let x = 0, z = 0, h = 0, tries = 0;
    do {
      // Keep targets within a playable band around origin
      x = (Math.random() - 0.5) * 16000;
      z = (Math.random() - 0.5) * 16000;
      h = heightFn(x, z);
      tries++;
    } while ((h < 20 || h > 1400) && tries < 20);
    if (h < 5) h = 5;

    const roll = Math.random();
    const type: Target['type'] = roll < 0.45 ? 'tank' : roll < 0.75 ? 'sam' : 'depot';
    const model = type === 'tank' ? makeTank() : type === 'sam' ? makeSAM() : makeDepot();
    model.position.set(x, h, z);
    model.rotation.y = Math.random() * Math.PI * 2;
    model.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; } });
    group.add(model);

    targets.push({
      group: model,
      type,
      hp: type === 'depot' ? 1 : 2,
      alive: true,
      cooldown: 3 + Math.random() * 5,
      basePos: new THREE.Vector3(x, h, z),
    });
  }

  return { group, targets };
}

export function respawnTarget(t: Target, heightFn: (x: number, z: number) => number): void {
  let x = 0, z = 0, h = 0, tries = 0;
  do {
    x = (Math.random() - 0.5) * 16000;
    z = (Math.random() - 0.5) * 16000;
    h = heightFn(x, z);
    tries++;
  } while ((h < 20 || h > 1400) && tries < 20);
  if (h < 5) h = 5;
  t.basePos.set(x, h, z);
  t.group.position.set(x, h, z);
  t.group.rotation.y = Math.random() * Math.PI * 2;
  t.group.visible = true;
  t.hp = t.type === 'depot' ? 1 : 2;
  t.alive = true;
  t.cooldown = 4 + Math.random() * 6;
}