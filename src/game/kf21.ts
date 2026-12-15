import * as THREE from 'three';

// KF-21 Boramae model built from primitives.
// Aircraft nose points toward -Z (three.js forward convention).
export function buildKF21(): THREE.Group {
  const jet = new THREE.Group();

  const grayBody = new THREE.MeshStandardMaterial({ color: 0x8a929c, roughness: 0.55, metalness: 0.5 });
  const grayDark = new THREE.MeshStandardMaterial({ color: 0x5a626c, roughness: 0.6, metalness: 0.45 });
  const grayLight = new THREE.MeshStandardMaterial({ color: 0xa8b0ba, roughness: 0.5, metalness: 0.5 });
  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0x2a3a52, roughness: 0.1, metalness: 0.9,
    transparent: true, opacity: 0.85,
  });
  const nozzleMat = new THREE.MeshStandardMaterial({ color: 0x3a3f46, roughness: 0.4, metalness: 0.8 });
  const exhaustMat = new THREE.MeshBasicMaterial({ color: 0xff7733 });

  // --- Fuselage (tapered box-ish body with nose cone) ---
  const fuseLen = 16.5;
  const fuselage = new THREE.Group();

  // Nose cone
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.55, 3.4, 12), grayBody);
  nose.rotation.x = -Math.PI / 2;
  nose.position.z = -fuseLen / 2 + 1.7;
  nose.scale.y = 0.72;
  fuselage.add(nose);

  // Radar nose tip (KF-21A AESA radome is pointed)
  const radome = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1.4, 10), grayDark);
  radome.rotation.x = -Math.PI / 2;
  radome.position.z = -fuseLen / 2 - 0.45;
  radome.position.y = 0.02;
  fuselage.add(radome);

  // Main body: extruded profile along Z
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-0.95, 0.28);   // left top
  bodyShape.lineTo(-0.7, 0.62);
  bodyShape.lineTo(0.7, 0.62);
  bodyShape.lineTo(0.95, 0.28);
  bodyShape.lineTo(0.85, -0.32);
  bodyShape.lineTo(-0.85, -0.32);
  bodyShape.closePath();
  const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: 10.5, bevelEnabled: true, bevelThickness: 0.9, bevelSize: 0.35, bevelSegments: 3,
  });
  bodyGeo.translate(0, 0, -5.25 - 0.9);
  const body = new THREE.Mesh(bodyGeo, grayBody);
  body.position.z = 1.15;
  fuselage.add(body);

  // Rear fuselage taper
  const rearGeo = new THREE.CylinderGeometry(0.62, 0.42, 5.4, 10, 1);
  rearGeo.rotateX(Math.PI / 2);
  const rear = new THREE.Mesh(rearGeo, grayBody);
  rear.position.set(0, 0.05, 6.2);
  rear.scale.x = 1.35;
  fuselage.add(rear);

  jet.add(fuselage);

  // --- Canopy (bubble, tandem two-seat KF-21A) ---
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.52, 16, 12), canopyMat);
  canopy.scale.set(0.85, 0.8, 3.4);
  canopy.position.set(0, 0.82, -4.6);
  jet.add(canopy);
  const canopyRear = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10), canopyMat);
  canopyRear.scale.set(0.8, 0.72, 2.6);
  canopyRear.position.set(0, 0.78, -1.9);
  jet.add(canopyRear);

  // --- Wings (double delta, trapezoid with LERX strakes) ---
  // Shape (x=spanwise, y=chord); rotateX(-PI/2) maps shape-y to world -z (nose dir) and thickness to +y.
  function makeWing(): THREE.BufferGeometry {
    const s = new THREE.Shape();
    // root chord at x=0, tip at x=4.6
    s.moveTo(0, 2.4);            // root leading edge (front)
    s.lineTo(4.6, -0.9);         // tip leading edge (swept back)
    s.lineTo(4.6, -1.5);         // tip trailing edge
    s.lineTo(0, -2.9);           // root trailing edge
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.14, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.06, bevelSegments: 1 });
    g.rotateX(-Math.PI / 2);
    return g;
  }
  const wingR = new THREE.Mesh(makeWing(), grayBody);
  wingR.position.set(0.55, -0.02, 1.4);
  jet.add(wingR);
  const wingL = new THREE.Mesh(makeWing(), grayBody);
  wingL.scale.x = -1;
  wingL.position.set(-0.55, -0.02, 1.4);
  jet.add(wingL);

  // LERX (leading-edge root extensions / strakes)
  // Shape (x=spanwise, y maps to -z): strake runs forward from wing root toward nose.
  function makeLERX(): THREE.BufferGeometry {
    const s = new THREE.Shape();
    s.moveTo(0, 1.0);            // root leading edge
    s.lineTo(1.3, 4.5);          // tip leading edge (forward)
    s.lineTo(1.3, 3.0);          // tip trailing edge
    s.lineTo(0, -1.0);           // root trailing edge
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: false });
    g.rotateX(-Math.PI / 2);
    return g;
  }
  const lerxR = new THREE.Mesh(makeLERX(), grayDark);
  lerxR.position.set(0.7, -0.1, 0);
  lerxR.rotation.z = -0.1;
  jet.add(lerxR);
  const lerxL = new THREE.Mesh(makeLERX(), grayDark);
  lerxL.scale.x = -1;
  lerxL.position.set(-0.7, -0.1, 0);
  lerxL.rotation.z = 0.1;
  jet.add(lerxL);

  // --- All-moving horizontal tail fins ---
  function makeHTail(): THREE.BufferGeometry {
    const s = new THREE.Shape();
    s.moveTo(0, 1.3);            // root leading edge
    s.lineTo(2.1, -0.55);        // tip leading edge (swept)
    s.lineTo(2.1, -0.95);
    s.lineTo(0, -1.1);           // root trailing edge
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: false });
    g.rotateX(-Math.PI / 2);
    return g;
  }
  const htR = new THREE.Mesh(makeHTail(), grayLight);
  htR.position.set(0.55, 0.0, 6.9);
  htR.rotation.z = -0.06;
  jet.add(htR);
  const htL = new THREE.Mesh(makeHTail(), grayLight);
  htL.scale.x = -1;
  htL.position.set(-0.55, 0.0, 6.9);
  htL.rotation.z = 0.06;
  jet.add(htL);

  // --- Twin canted vertical tails (X-shaped) ---
  // Shape (x=spanwise up, y=chord); rotateZ(PI/2)+rotateY(PI/2) maps span to +y, chord to +z, thickness to +x.
  function makeVTail(): THREE.BufferGeometry {
    const s = new THREE.Shape();
    s.moveTo(0, 0);              // root leading edge (span 0, chord 0)
    s.lineTo(1.9, 1.3);          // tip leading edge (swept back)
    s.lineTo(1.9, 1.9);          // tip trailing edge
    s.lineTo(0, 2.2);            // root trailing edge
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: false });
    g.rotateZ(Math.PI / 2);
    g.rotateY(Math.PI / 2);
    return g;
  }
  const vtR = new THREE.Mesh(makeVTail(), grayBody);
  vtR.position.set(0.62, 0.45, 5.2);
  vtR.rotation.z = -0.42; // canted outward
  jet.add(vtR);
  const vtL = new THREE.Mesh(makeVTail(), grayBody);
  vtL.position.set(-0.62, 0.45, 5.2);
  vtL.rotation.z = 0.42;
  jet.add(vtL);

  // --- Air intakes (DSI-style bumps on sides) ---
  function makeIntake(): THREE.Mesh {
    const g = new THREE.SphereGeometry(0.5, 12, 10);
    const m = new THREE.Mesh(g, grayDark);
    m.scale.set(0.75, 1.0, 2.6);
    return m;
  }
  const intakeR = makeIntake();
  intakeR.position.set(0.95, -0.28, -1.6);
  jet.add(intakeR);
  const intakeL = makeIntake();
  intakeL.position.set(-0.95, -0.28, -1.6);
  jet.add(intakeL);

  // Intake openings
  const inletGeo = new THREE.BoxGeometry(0.55, 0.6, 0.3);
  const inletMat = new THREE.MeshBasicMaterial({ color: 0x0a0c10 });
  const inletR = new THREE.Mesh(inletGeo, inletMat);
  inletR.position.set(1.0, -0.28, -3.55);
  jet.add(inletR);
  const inletL = new THREE.Mesh(inletGeo, inletMat);
  inletL.position.set(-1.0, -0.28, -3.55);
  jet.add(inletL);

  // --- Twin canted exhaust nozzles ---
  function makeNozzle(): THREE.Mesh {
    const g = new THREE.CylinderGeometry(0.34, 0.4, 1.3, 12, 1, true);
    g.rotateX(Math.PI / 2);
    const m = new THREE.Mesh(g, nozzleMat);
    const glow = new THREE.Mesh(new THREE.CircleGeometry(0.32, 12), exhaustMat);
    glow.position.z = 0.66;
    m.add(glow);
    return m;
  }
  const nozzleR = makeNozzle();
  nozzleR.position.set(0.42, 0.02, 9.2);
  nozzleR.rotation.y = -0.08;
  nozzleR.rotation.x = 0.05;
  jet.add(nozzleR);
  const nozzleL = makeNozzle();
  nozzleL.position.set(-0.42, 0.02, 9.2);
  nozzleL.rotation.y = 0.08;
  nozzleL.rotation.x = 0.05;
  jet.add(nozzleL);

  // Afterburner glow cones (hidden by default), apex pointing aft (+z)
  function makeAfterburner(): THREE.Mesh {
    const g = new THREE.ConeGeometry(0.26, 2.2, 10, 1, true);
    g.rotateX(Math.PI / 2);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
      color: 0x66aaff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    return m;
  }
  const abR = makeAfterburner();
  abR.position.set(0.42, 0.02, 10.6);
  abR.visible = false;
  abR.name = 'afterburnerR';
  jet.add(abR);
  const abL = makeAfterburner();
  abL.position.set(-0.42, 0.02, 10.6);
  abL.visible = false;
  abL.name = 'afterburnerL';
  jet.add(abL);

  // --- Wingtip missiles (AIM-200X style practice rounds) ---
  function makeMissile(): THREE.Group {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 2.6, 8), new THREE.MeshStandardMaterial({ color: 0xe8e8e0, roughness: 0.4 }));
    body.rotation.x = Math.PI / 2;
    g.add(body);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.4, 8), new THREE.MeshStandardMaterial({ color: 0x444a52 }));
    tip.rotation.x = -Math.PI / 2;
    tip.position.z = -1.5;
    g.add(tip);
    const finMat = new THREE.MeshStandardMaterial({ color: 0x888e96 });
    for (let i = 0; i < 4; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.3, 0.35), finMat);
      fin.position.z = 1.0;
      fin.rotation.z = (i * Math.PI) / 2;
      fin.position.x = Math.sin((i * Math.PI) / 2) * 0.14;
      fin.position.y = Math.cos((i * Math.PI) / 2) * 0.14;
      g.add(fin);
    }
    return g;
  }
  const wpmR = makeMissile();
  wpmR.position.set(5.0, -0.18, 0.4);
  jet.add(wpmR);
  const wpmL = makeMissile();
  wpmL.position.set(-5.0, -0.18, 0.4);
  jet.add(wpmL);

  // --- Landing gear (simple, retracted look) ---
  const gearMat = new THREE.MeshStandardMaterial({ color: 0x2a2e34, roughness: 0.7 });
  const wheelGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.16, 10);
  wheelGeo.rotateZ(Math.PI / 2);
  const noseGear = new THREE.Mesh(wheelGeo, gearMat);
  noseGear.position.set(0, -1.05, -5.6);
  jet.add(noseGear);
  const mainGearR = new THREE.Mesh(wheelGeo, gearMat);
  mainGearR.position.set(1.1, -1.05, 1.2);
  jet.add(mainGearR);
  const mainGearL = new THREE.Mesh(wheelGeo, gearMat);
  mainGearL.position.set(-1.1, -1.05, 1.2);
  jet.add(mainGearL);

  jet.traverse((o) => {
    if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = false; }
  });

  return jet;
}

export interface KF21Handles {
  group: THREE.Group;
  afterburners: THREE.Mesh[];
}

export function buildKF21WithHandles(): KF21Handles {
  const group = buildKF21();
  const afterburners: THREE.Mesh[] = [];
  group.traverse((o) => {
    if (o.name === 'afterburnerR' || o.name === 'afterburnerL') afterburners.push(o as THREE.Mesh);
  });
  return { group, afterburners };
}