import * as THREE from 'three';

export const WORLD_SIZE = 40000;

// Simple deterministic value noise for terrain
function hash(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function smoothNoise(x: number, y: number): number {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi);
  const c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function fbm(x: number, y: number, octaves: number): number {
  let total = 0, amp = 1, freq = 1, norm = 0;
  for (let i = 0; i < octaves; i++) {
    total += smoothNoise(x * freq, y * freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.1;
  }
  return total / norm;
}

// Terrain height at world position (meters). Sea level is 0; negative = below water.
export function terrainHeight(x: number, z: number): number {
  const s = 0.00018;
  const e = fbm(x * s, z * s, 5) - 0.42;
  let h: number;
  if (e > 0) {
    h = Math.pow(e, 1.25) * 3000;
    const ridge = 1 - Math.abs(fbm(x * s * 0.5 + 13.7, z * s * 0.5 - 4.2, 3) * 2 - 1);
    h += Math.pow(ridge, 3) * 800 * Math.min(1, e * 3);
  } else {
    h = e * 400; // seabed down to ~-170m
  }
  return h;
}

export interface World {
  scene: THREE.Group;
  sun: THREE.DirectionalLight;
  water: THREE.Mesh;
}

export function buildWorld(): World {
  const scene = new THREE.Group();

  // Terrain mesh
  const segs = 256;
  const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, segs, segs);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const cSea = new THREE.Color(0x2a4d6e);
  const cLow = new THREE.Color(0x3e6b35);
  const cMid = new THREE.Color(0x6e7a4e);
  const cHigh = new THREE.Color(0x8d8577);
  const cSnow = new THREE.Color(0xe8ecf0);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = terrainHeight(x, z);
    pos.setY(i, h);
    const t = h;
    if (t < 1) tmp.copy(cSea).lerp(cLow, Math.max(0, t));
    else if (t < 350) tmp.copy(cLow).lerp(cMid, t / 350);
    else if (t < 900) tmp.copy(cMid).lerp(cHigh, (t - 350) / 550);
    else tmp.copy(cHigh).lerp(cSnow, Math.min(1, (t - 900) / 500));
    colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const terrain = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }));
  terrain.receiveShadow = true;
  scene.add(terrain);

  // Water plane for low areas / sea
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(WORLD_SIZE * 1.5, WORLD_SIZE * 1.5),
    new THREE.MeshStandardMaterial({ color: 0x1d5f8a, roughness: 0.15, metalness: 0.6, transparent: true, opacity: 0.9 })
  );
  water.rotation.x = -Math.PI / 2;
  water.position.y = -6;
  scene.add(water);

  // Clouds: instanced sprite-like puffs
  const cloudGroup = new THREE.Group();
  const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, depthWrite: false });
  const puffGeo = new THREE.SphereGeometry(1, 8, 6);
  for (let i = 0; i < 60; i++) {
    const cloud = new THREE.Group();
    const scale = 180 + Math.random() * 320;
    const puffs = 4 + Math.floor(Math.random() * 5);
    for (let p = 0; p < puffs; p++) {
      const puff = new THREE.Mesh(puffGeo, cloudMat);
      puff.position.set((Math.random() - 0.5) * scale * 1.6, (Math.random() - 0.5) * scale * 0.25, (Math.random() - 0.5) * scale);
      const s = scale * (0.35 + Math.random() * 0.4);
      puff.scale.set(s, s * 0.45, s * 0.8);
      cloud.add(puff);
    }
    cloud.position.set((Math.random() - 0.5) * WORLD_SIZE, 1400 + Math.random() * 2200, (Math.random() - 0.5) * WORLD_SIZE);
    cloudGroup.add(cloud);
  }
  scene.add(cloudGroup);

  // Sun
  const sun = new THREE.DirectionalLight(0xfff2dd, 2.2);
  sun.position.set(800, 1500, -600);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -60;
  sun.shadow.camera.right = 60;
  sun.shadow.camera.top = 60;
  sun.shadow.camera.bottom = -60;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 4000;
  scene.add(sun);
  scene.add(sun.target);

  const ambient = new THREE.HemisphereLight(0x9db8d8, 0x3a4a35, 0.9);
  scene.add(ambient);

  return { scene, sun, water };
}

export function buildSky(): THREE.Mesh {
  const skyGeo = new THREE.SphereGeometry(WORLD_SIZE * 0.9, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x1a4d8f) },
      midColor: { value: new THREE.Color(0x6fa8dc) },
      bottomColor: { value: new THREE.Color(0xcfe4f5) },
      sunDir: { value: new THREE.Vector3(0.4, 0.55, -0.35).normalize() },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_Position.z = gl_Position.w;
      }
    `,
    fragmentShader: `
      varying vec3 vDir;
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 bottomColor;
      uniform vec3 sunDir;
      void main() {
        float h = clamp(vDir.y, -1.0, 1.0);
        vec3 col;
        if (h > 0.0) col = mix(midColor, topColor, pow(h, 0.6));
        else col = mix(midColor, bottomColor, pow(-h, 0.5));
        float sunDot = max(dot(normalize(vDir), sunDir), 0.0);
        col += vec3(1.0, 0.95, 0.8) * pow(sunDot, 350.0) * 2.0;
        col += vec3(1.0, 0.85, 0.6) * pow(sunDot, 8.0) * 0.12;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return new THREE.Mesh(skyGeo, skyMat);
}