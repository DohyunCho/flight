import * as THREE from 'three';
import { Input } from './input';
import { terrainHeight } from './world';

export interface FlightState {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  speed: number;       // m/s
  throttle: number;    // 0..1
  pitchRate: number;   // current rad/s
  rollRate: number;
  yawRate: number;
  gForce: number;
  alive: boolean;
}

const MIN_SPEED = 70;    // m/s (~250 km/h) stall-ish
const MAX_SPEED = 680;   // m/s (~Mach 2 equivalent, arcade)
const PITCH_RATE = 1.1;  // rad/s
const ROLL_RATE = 2.6;
const YAW_RATE = 0.5;
const ACCEL = 55;        // m/s^2 throttle response
const DECCEL = 20;

export function createFlightState(): FlightState {
  return {
    position: new THREE.Vector3(0, 900, 0),
    quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0)),
    speed: 180,
    throttle: 0.7,
    pitchRate: 0,
    rollRate: 0,
    yawRate: 0,
    gForce: 1,
    alive: true,
  };
}

const forward = new THREE.Vector3();
const up = new THREE.Vector3();
const right = new THREE.Vector3();

export function bodyAxes(q: THREE.Quaternion) {
  forward.set(0, 0, -1).applyQuaternion(q);
  up.set(0, 1, 0).applyQuaternion(q);
  right.set(1, 0, 0).applyQuaternion(q);
  return { forward, up, right };
}

export function updateFlight(state: FlightState, input: Input, dt: number): void {
  if (!state.alive) return;

  // Throttle
  if (input.down('ShiftLeft') || input.down('ShiftRight')) state.throttle = Math.min(1, state.throttle + dt * 0.5);
  if (input.down('ControlLeft') || input.down('ControlRight')) state.throttle = Math.max(0, state.throttle - dt * 0.5);

  // Speed relaxes toward throttle target
  const targetSpeed = MIN_SPEED + state.throttle * (MAX_SPEED - MIN_SPEED);
  if (state.speed < targetSpeed) state.speed = Math.min(targetSpeed, state.speed + ACCEL * dt * (1 - state.speed / (MAX_SPEED * 1.15)));
  else state.speed = Math.max(targetSpeed, state.speed - DECCEL * dt);

  // Control effectiveness scales with airspeed
  const speedFactor = THREE.MathUtils.clamp(state.speed / 220, 0.15, 1);

  const inPitch = input.pitch();
  const inRoll = input.roll();
  const inYaw = input.yaw();

  // Smooth rates
  const rateLerp = Math.min(1, dt * 6);
  state.pitchRate += (inPitch * PITCH_RATE * speedFactor - state.pitchRate) * rateLerp;
  state.rollRate += (inRoll * ROLL_RATE * speedFactor - state.rollRate) * rateLerp;
  state.yawRate += (inYaw * YAW_RATE * speedFactor - state.yawRate) * rateLerp;

  // Apply rotations in local space
  const qPitch = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), state.pitchRate * dt);
  const qYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), state.yawRate * dt);
  const qRoll = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), state.rollRate * dt);
  state.quaternion.multiply(qPitch).multiply(qYaw).multiply(qRoll);
  state.quaternion.normalize();

  // Coordinated turn assist: banking produces turn (arcade feel)
  const { right: rx, forward: fw } = bodyAxes(state.quaternion);
  const bankTurn = -rx.y * state.rollRate * 0.55;
  if (Math.abs(bankTurn) > 0.001) {
    const qBank = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), bankTurn * dt);
    state.quaternion.premultiply(qBank);
    state.quaternion.normalize();
  }

  // G-force estimate from turn rate + pull
  const effPitchRate = Math.abs(state.pitchRate) + Math.abs(bankTurn);
  state.gForce = 1 + (state.speed * effPitchRate) / 9.81 * 0.12;

  // Speed bleed in hard turns
  state.speed = Math.max(MIN_SPEED * 0.8, state.speed - effPitchRate * state.speed * 0.008 * dt * 10);

  // Gravity sink when slow
  const sink = Math.max(0, (MIN_SPEED * 1.2 - state.speed)) * 0.35;

  // Move
  state.position.addScaledVector(fw, state.speed * dt);
  state.position.y -= sink * dt;

  // Soft ceiling
  if (state.position.y > 9000) state.position.y = 9000;
}

export function checkTerrainCollision(state: FlightState): 'none' | 'terrain' {
  if (!state.alive) return 'none';
  const th = terrainHeight(state.position.x, state.position.z);
  if (state.position.y < th + 1.5) return 'terrain';
  if (state.position.y < -6) return 'terrain'; // water
  return 'none';
}

export function respawn(state: FlightState): void {
  state.position.set(
    (Math.random() - 0.5) * 4000,
    1200,
    (Math.random() - 0.5) * 4000
  );
  state.quaternion.identity();
  state.speed = 220;
  state.throttle = 0.75;
  state.pitchRate = state.rollRate = state.yawRate = 0;
  state.alive = true;
}