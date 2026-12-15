import * as THREE from 'three';

export interface Missile {
  mesh: THREE.Group;
  velocity: THREE.Vector3;
  life: number;
  fromPlayer: boolean;
  target: THREE.Object3D | null;
  trail: THREE.Line;
  trailPositions: Float32Array;
  trailCount: number;
}

const missileBodyMat = new THREE.MeshStandardMaterial({ color: 0xf0f0e8, roughness: 0.35 });
const missileTipMat = new THREE.MeshStandardMaterial({ color: 0x555a62, roughness: 0.5 });

function makeMissileMesh(): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 3.2, 8), missileBodyMat);
  body.rotation.x = Math.PI / 2;
  g.add(body);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.5, 8), missileTipMat);
  tip.rotation.x = -Math.PI / 2;
  tip.position.z = -1.85;
  g.add(tip);
  const finMat = new THREE.MeshStandardMaterial({ color: 0x999ea6 });
  for (let i = 0; i < 4; i++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.38, 0.4), finMat);
    const a = (i * Math.PI) / 2;
    fin.position.set(Math.sin(a) * 0.17, Math.cos(a) * 0.17, 1.3);
    fin.rotation.z = -a;
    g.add(fin);
  }
  // Engine glow
  const glow = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xffaa44, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  glow.position.z = 1.75;
  glow.scale.z = 2.2;
  g.add(glow);
  return g;
}

const TRAIL_LEN = 40;

function makeTrail(): { mesh: THREE.Line; positions: Float32Array } {
  const positions = new Float32Array(TRAIL_LEN * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mesh = new THREE.Line(geo, new THREE.LineBasicMaterial({
    color: 0xdddddd, transparent: true, opacity: 0.5,
  }));
  mesh.frustumCulled = false;
  return { mesh, positions };
}

export class WeaponSystem {
  root = new THREE.Group();
  missiles: Missile[] = [];

  constructor(private scene: THREE.Object3D) {
    scene.add(this.root);
  }

  fire(
    from: THREE.Vector3,
    dir: THREE.Vector3,
    fromPlayer: boolean,
    target: THREE.Object3D | null,
    speed: number
  ): void {
    const mesh = makeMissileMesh();
    mesh.position.copy(from);
    mesh.lookAt(from.clone().add(dir));
    this.root.add(mesh);

    const { mesh: trail, positions } = makeTrail();
    for (let i = 0; i < TRAIL_LEN; i++) {
      positions[i * 3] = from.x;
      positions[i * 3 + 1] = from.y;
      positions[i * 3 + 2] = from.z;
    }
    this.root.add(trail);

    this.missiles.push({
      mesh,
      velocity: dir.clone().multiplyScalar(speed),
      life: fromPlayer ? 12 : 8,
      fromPlayer,
      target,
      trail,
      trailPositions: positions,
      trailCount: 0,
    });
  }

  update(dt: number, onExplosion: (pos: THREE.Vector3, big: boolean) => void): void {
    for (let i = this.missiles.length - 1; i >= 0; i--) {
      const m = this.missiles[i];
      m.life -= dt;

      const speed = m.velocity.length();
      if (m.target) {
        // Proportional guidance
        const toTarget = m.target.position.clone().sub(m.mesh.position).normalize();
        const curDir = m.velocity.clone().normalize();
        const newDir = curDir.lerp(toTarget, Math.min(1, dt * (m.fromPlayer ? 3.2 : 1.6))).normalize();
        m.velocity.copy(newDir).multiplyScalar(speed);
      }

      m.mesh.position.addScaledVector(m.velocity, dt);
      m.mesh.lookAt(m.mesh.position.clone().add(m.velocity));

      // Trail shift
      const p = m.trailPositions;
      p.copyWithin(3, 0, (TRAIL_LEN - 1) * 3);
      p[0] = m.mesh.position.x; p[1] = m.mesh.position.y; p[2] = m.mesh.position.z;
      (m.trail.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;

      if (m.life <= 0) {
        onExplosion(m.mesh.position.clone(), false);
        this.remove(i);
      }
    }
  }

  remove(index: number): void {
    const m = this.missiles[index];
    this.root.remove(m.mesh);
    this.root.remove(m.trail);
    m.mesh.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    m.trail.geometry.dispose();
    this.missiles.splice(index, 1);
  }

  clear(): void {
    while (this.missiles.length) this.remove(0);
  }
}

// --- Explosion particle system ---
interface Explosion {
  points: THREE.Points;
  velocities: Float32Array;
  life: number;
  maxLife: number;
  light: THREE.PointLight | null;
}

export class ExplosionSystem {
  root = new THREE.Group();
  explosions: Explosion[] = [];

  constructor(private scene: THREE.Object3D) {
    scene.add(this.root);
  }

  spawn(pos: THREE.Vector3, big: boolean): void {
    const count = big ? 90 : 35;
    const spread = big ? 55 : 22;
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = pos.x;
      positions[i * 3 + 1] = pos.y;
      positions[i * 3 + 2] = pos.z;
      const dir = new THREE.Vector3(
        Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5
      ).normalize().multiplyScalar(spread * (0.4 + Math.random()));
      velocities[i * 3] = dir.x;
      velocities[i * 3 + 1] = Math.abs(dir.y) * 0.8 + spread * 0.15;
      velocities[i * 3 + 2] = dir.z;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: big ? 0xff8830 : 0xffbb55,
      size: big ? 9 : 5,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const points = new THREE.Points(geo, mat);
    this.root.add(points);

    let light: THREE.PointLight | null = null;
    if (big) {
      light = new THREE.PointLight(0xff7722, 4000, 600, 2);
      light.position.copy(pos);
      this.root.add(light);
    }

    this.explosions.push({ points, velocities, life: big ? 1.4 : 0.8, maxLife: big ? 1.4 : 0.8, light });
  }

  update(dt: number): void {
    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const e = this.explosions[i];
      e.life -= dt;
      const pos = e.points.geometry.attributes.position as THREE.BufferAttribute;
      const arr = pos.array as Float32Array;
      for (let j = 0; j < arr.length; j += 3) {
        arr[j] += e.velocities[j] * dt;
        arr[j + 1] += e.velocities[j + 1] * dt;
        arr[j + 2] += e.velocities[j + 2] * dt;
        e.velocities[j + 1] -= 18 * dt; // gravity on debris
      }
      pos.needsUpdate = true;
      const t = Math.max(0, e.life / e.maxLife);
      (e.points.material as THREE.PointsMaterial).opacity = t;
      if (e.light) e.light.intensity = 4000 * t;
      if (e.life <= 0) {
        this.root.remove(e.points);
        e.points.geometry.dispose();
        (e.points.material as THREE.Material).dispose();
        if (e.light) this.root.remove(e.light);
        this.explosions.splice(i, 1);
      }
    }
  }

  clear(): void {
    for (const e of this.explosions) {
      this.root.remove(e.points);
      e.points.geometry.dispose();
      if (e.light) this.root.remove(e.light);
    }
    this.explosions = [];
  }
}