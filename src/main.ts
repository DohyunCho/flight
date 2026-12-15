import * as THREE from 'three';
import { buildKF21WithHandles } from './game/kf21';
import { buildWorld, buildSky, terrainHeight, WORLD_SIZE } from './game/world';
import { createFlightState, updateFlight, checkTerrainCollision, respawn, bodyAxes, FlightState } from './game/flightModel';
import { spawnTargetField, respawnTarget, Target } from './game/targets';
import { WeaponSystem, ExplosionSystem } from './game/weapons';
import { Input } from './game/input';
import { EngineAudio } from './game/audio';

const app = document.getElementById('app')!;
const overlay = document.getElementById('overlay')!;
const startBtn = document.getElementById('start-btn')!;
const msgEl = document.getElementById('msg')!;

const hudSpeed = document.getElementById('hud-speed')!;
const hudAlt = document.getElementById('hud-alt')!;
const hudThr = document.getElementById('hud-thr')!;
const hudHdg = document.getElementById('hud-hdg')!;
const hudG = document.getElementById('hud-g')!;
const hudMsl = document.getElementById('hud-msl')!;
const hudScore = document.getElementById('hud-score')!;

// --- Renderer / Scene ---
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xa8c4dd, 6000, 32000);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.5, WORLD_SIZE * 1.2);

const sky = buildSky();
scene.add(sky);

const world = buildWorld();
scene.add(world.scene);

const { group: jet, afterburners } = buildKF21WithHandles();
scene.add(jet);

const targetField = spawnTargetField(scene, terrainHeight, 26);
const weapons = new WeaponSystem(scene);
const explosions = new ExplosionSystem(scene);
const input = new Input();
const audio = new EngineAudio();

// --- Game state ---
let flight: FlightState = createFlightState();
let score = 0;
let missilesLeft = 8;
let missileRegen = 0;
let fireCooldown = 0;
let respawnTimer = 0;
let camMode = 0; // 0 chase, 1 close, 2 cinematic
let running = false;
let msgTimer: ReturnType<typeof setTimeout> | null = null;
const camPos = new THREE.Vector3(0, 905, 30);
const camLook = new THREE.Vector3();

function showMsg(text: string, ms = 2200): void {
  msgEl.textContent = text;
  msgEl.style.opacity = '1';
  if (msgTimer) clearTimeout(msgTimer);
  msgTimer = setTimeout(() => { msgEl.style.opacity = '0'; }, ms);
}

function resetGame(): void {
  flight = createFlightState();
  score = 0;
  missilesLeft = 8;
  missileRegen = 0;
  fireCooldown = 0;
  respawnTimer = 0;
  weapons.clear();
  explosions.clear();
  for (const t of targetField.targets) respawnTarget(t, terrainHeight);
  jet.visible = true;
}

function crash(): void {
  if (!flight.alive) return;
  flight.alive = false;
  explosions.spawn(flight.position.clone(), true);
  audio.boom();
  jet.visible = false;
  score = Math.max(0, score - 100);
  showMsg('기체 손실! 재배치 중... (-100점)');
  respawnTimer = 2.5;
}

function destroyTarget(t: Target, pos: THREE.Vector3): void {
  t.alive = false;
  t.group.visible = false;
  explosions.spawn(pos, true);
  audio.boom();
  const pts = t.type === 'tank' ? 100 : t.type === 'sam' ? 150 : 50;
  score += pts;
  showMsg(`표적 격파! +${pts}점`, 1500);
}

function fireMissile(): void {
  if (!flight.alive || fireCooldown > 0) return;
  if (missilesLeft <= 0) { showMsg('미사일 잔탄 없음!'); return; }
  missilesLeft--;
  fireCooldown = 0.6;
  audio.launch();

  const { forward, right, up } = bodyAxes(flight.quaternion);
  const origin = flight.position.clone()
    .addScaledVector(forward, -4)
    .addScaledVector(right, 4.6)
    .addScaledVector(up, -0.3);

  // Find target in forward cone
  let best: Target | null = null;
  let bestDot = 0.75; // ~41 degree cone
  const toTmp = new THREE.Vector3();
  for (const t of targetField.targets) {
    if (!t.alive) continue;
    toTmp.copy(t.basePos).sub(flight.position);
    const dist = toTmp.length();
    if (dist > 7000) continue;
    toTmp.normalize();
    const dot = toTmp.dot(forward);
    if (dot > bestDot) { bestDot = dot; best = t; }
  }

  weapons.fire(
    origin,
    forward.clone(),
    true,
    best ? best.group : null,
    Math.max(flight.speed + 120, 400)
  );
  if (best) showMsg('미사일 발사! 유도 모드', 1200);
  else showMsg('미사일 발사!', 1000);
}

function updateCombat(dt: number): void {
  fireCooldown = Math.max(0, fireCooldown - dt);

  // Missile regen
  missileRegen += dt;
  if (missileRegen > 9 && missilesLeft < 8) {
    missilesLeft++;
    missileRegen = 0;
  }

  // SAM targets fire at player
  if (flight.alive) {
    for (const t of targetField.targets) {
      if (!t.alive || t.type !== 'sam') continue;
      t.cooldown -= dt;
      const dist = t.basePos.distanceTo(flight.position);
      if (t.cooldown <= 0 && dist < 4500 && dist > 300) {
        t.cooldown = 7 + Math.random() * 6;
        const dir = flight.position.clone().sub(t.basePos).add(new THREE.Vector3(0, 60, 0)).normalize();
        weapons.fire(t.basePos.clone().add(new THREE.Vector3(0, 8, 0)), dir, false, jet, 340);
        showMsg('경보! 지대공 미사일 접근!', 1500);
      }
    }
  }

  // Update missiles
  weapons.update(dt, (pos, big) => explosions.spawn(pos, big));

  // Missile collisions
  for (let i = weapons.missiles.length - 1; i >= 0; i--) {
    const m = weapons.missiles[i];
    if (m.fromPlayer) {
      for (const t of targetField.targets) {
        if (!t.alive) continue;
        if (m.mesh.position.distanceTo(t.basePos) < 32) {
          t.hp--;
          if (t.hp <= 0) destroyTarget(t, t.basePos.clone().add(new THREE.Vector3(0, 5, 0)));
          else { explosions.spawn(m.mesh.position.clone(), false); showMsg('명중! 추가 타격 필요', 1000); }
          weapons.remove(i);
          break;
        }
      }
    } else if (flight.alive && m.mesh.position.distanceTo(flight.position) < 24) {
      weapons.remove(i);
      crash();
    }
  }

  // Respawn destroyed targets after a delay (check periodically)
  for (const t of targetField.targets) {
    if (!t.alive && Math.random() < dt * 0.03) respawnTarget(t, terrainHeight);
  }
}

function updateCamera(dt: number): void {
  const { forward, up, right } = bodyAxes(flight.quaternion);
  const pos = flight.position;

  let desiredPos: THREE.Vector3;
  let desiredLook: THREE.Vector3;

  if (camMode === 0) {
    desiredPos = pos.clone().addScaledVector(forward, -26).addScaledVector(up, 7);
    desiredLook = pos.clone().addScaledVector(forward, 30);
  } else if (camMode === 1) {
    desiredPos = pos.clone().addScaledVector(forward, -12).addScaledVector(up, 3.2);
    desiredLook = pos.clone().addScaledVector(forward, 40);
  } else {
    // cinematic side view
    desiredPos = pos.clone().addScaledVector(right, 30).addScaledVector(up, 6).addScaledVector(forward, -8);
    desiredLook = pos.clone();
  }

  // Keep camera above terrain
  const th = terrainHeight(desiredPos.x, desiredPos.z);
  if (desiredPos.y < th + 3) desiredPos.y = th + 3;

  const lerp = Math.min(1, dt * (camMode === 2 ? 3.5 : 6));
  camPos.lerp(desiredPos, lerp);
  camLook.lerp(desiredLook, lerp);
  camera.position.copy(camPos);
  camera.lookAt(camLook);

  // Shadow follows jet
  world.sun.position.copy(pos).add(new THREE.Vector3(800, 1500, -600));
  world.sun.target.position.copy(pos);
  world.sun.target.updateMatrixWorld();
}

function updateHUD(): void {
  const kmh = Math.round(flight.speed * 3.6);
  hudSpeed.textContent = String(kmh);
  hudSpeed.classList.toggle('warn', flight.speed < 90);
  hudAlt.textContent = String(Math.round(flight.position.y));
  hudThr.textContent = Math.round(flight.throttle * 100) + '%';
  const hdg = Math.round(((Math.atan2(-bodyAxes(flight.quaternion).forward.x, -bodyAxes(flight.quaternion).forward.z) * 180 / Math.PI) + 360) % 360);
  hudHdg.textContent = String(hdg).padStart(3, '0') + '°';
  hudG.textContent = flight.gForce.toFixed(1);
  hudMsl.textContent = String(missilesLeft);
  hudScore.textContent = String(score);
}

let lastTime = performance.now();
function loop(now: number): void {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (running) {
    // Restart
    if (input.down('KeyR')) { resetGame(); showMsg('게임 재시작'); }
    // Camera toggle (edge-detect via keydown events not tracked; use simple latch)
    if (input.down('KeyC') && !camLatch) {
      camLatch = true;
      camMode = (camMode + 1) % 3;
      showMsg(`카메라: ${['추적', '밀착', '시네마틱'][camMode]}`);
    }
    if (!input.down('KeyC')) camLatch = false;

    // Fire
    if (input.down('Space')) fireMissile();

    // Respawn countdown
    if (!flight.alive) {
      respawnTimer -= dt;
      if (respawnTimer <= 0) {
        respawn(flight);
        jet.visible = true;
        camPos.copy(flight.position).add(new THREE.Vector3(0, 7, 26));
      }
    } else {
      updateFlight(flight, input, dt);
      if (checkTerrainCollision(flight) === 'terrain') crash();
      // World boundary pushback
      const half = WORLD_SIZE * 0.48;
      flight.position.x = THREE.MathUtils.clamp(flight.position.x, -half, half);
      flight.position.z = THREE.MathUtils.clamp(flight.position.z, -half, half);
    }

    updateCombat(dt);
    explosions.update(dt);
    updateCamera(dt);
    updateHUD();
    audio.update(flight.throttle, flight.speed, flight.alive);

    // Jet transform
    jet.position.copy(flight.position);
    jet.quaternion.copy(flight.quaternion);
    const abOn = flight.throttle > 0.85 && flight.alive;
    for (const ab of afterburners) {
      ab.visible = abOn;
      if (abOn) ab.scale.z = 0.8 + Math.random() * 0.5;
    }

    sky.position.copy(camera.position);
  }

  renderer.render(scene, camera);
}
let camLatch = false;

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

startBtn.addEventListener('click', () => {
  overlay.style.display = 'none';
  running = true;
  input.attach();
  audio.start();
  resetGame();
  showMsg('이륙 허가! 표적 지역으로 향하세요', 3000);
});

// Initial camera placement
camPos.set(flight.position.x, flight.position.y + 7, flight.position.z + 26);
camLook.copy(flight.position);
jet.position.copy(flight.position);

requestAnimationFrame(loop);