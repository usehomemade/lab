import { useEffect, useRef } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

// A small live 3D model of each console for its card on the home page: brushed
// metal, knurled knobs, lit pads and faders, lit by an environment map. Renders
// only while the card is on screen, and one still frame for reduced motion.

type Model = { group: THREE.Group; tick: (t: number) => void; lights: THREE.Light[] };

const metal = (color: number, roughness = 0.38) =>
  new THREE.MeshPhysicalMaterial({ color, metalness: 0.88, roughness, anisotropy: 0.7, clearcoat: 0.08 });
const plastic = (color: number, roughness = 0.6) => new THREE.MeshStandardMaterial({ color, metalness: 0.05, roughness });
const glow = (color: THREE.Color, intensity = 2.2) =>
  new THREE.MeshStandardMaterial({ color: color.clone().multiplyScalar(0.4), emissive: color, emissiveIntensity: intensity, roughness: 0.4 });

function knurledKnob(accent: THREE.Color, radius = 0.26) {
  const knob = new THREE.Group();
  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.32, radius * 1.4, 0.07, 64), plastic(0x0e0f11, 0.85));
  skirt.position.y = 0.035;
  const body = new THREE.CylinderGeometry(radius, radius * 1.04, 0.26, 192, 1);
  const pos = body.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r < radius * 0.9) continue;
    const a = Math.atan2(z, x);
    const k = 1 + 0.035 * Math.sign(Math.sin(a * 36));
    pos.setX(i, x * k);
    pos.setZ(i, z * k);
  }
  body.computeVertexNormals();
  const bodyMesh = new THREE.Mesh(body, plastic(0x1a1b1e, 0.55));
  bodyMesh.position.y = 0.2;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.92, radius * 0.92, 0.03, 64), metal(0x9fa2a8, 0.22));
  cap.position.y = 0.345;
  const mark = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.012, radius * 0.75), glow(accent, 3));
  mark.position.set(0, 0.365, -radius * 0.45);
  knob.add(skirt, bodyMesh, cap, mark);
  for (const m of [skirt, bodyMesh, cap]) m.castShadow = true;
  return knob;
}

function fader(accent: THREE.Color, length = 1.5) {
  const g = new THREE.Group();
  const slot = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.02, length), plastic(0x050506, 0.9));
  slot.position.y = 0.01;
  const cap = new THREE.Group();
  const capBody = new THREE.Mesh(new RoundedBoxGeometry(0.34, 0.2, 0.2, 3, 0.04), plastic(0xe8e8ec, 0.32));
  capBody.position.y = 0.12;
  capBody.castShadow = true;
  const capLine = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.012, 0.025), glow(accent, 1.6));
  capLine.position.y = 0.225;
  cap.add(capBody, capLine);
  g.add(slot, cap);
  return { group: g, set: (v: number) => (cap.position.z = (0.5 - v) * (length - 0.2)) };
}

function chassis(width: number, depth: number) {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new RoundedBoxGeometry(width, 0.55, depth, 6, 0.18), metal(0x3a3b41, 0.34));
  base.position.y = -0.27;
  base.castShadow = true;
  base.receiveShadow = true;
  const plate = new THREE.Mesh(new RoundedBoxGeometry(width - 0.3, 0.04, depth - 0.3, 3, 0.03), metal(0x1d1e22, 0.55));
  plate.position.y = 0.005;
  plate.receiveShadow = true;
  g.add(base, plate);
  const screw = new THREE.CylinderGeometry(0.06, 0.06, 0.02, 24);
  const screwMat = metal(0x6a6c72, 0.3);
  for (const [sx, sz] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ]) {
    const s = new THREE.Mesh(screw, screwMat);
    s.position.set(sx * (width / 2 - 0.12), 0.01, sz * (depth / 2 - 0.12));
    g.add(s);
  }
  return g;
}

function screen(w: number, d: number, accent: THREE.Color) {
  const g = new THREE.Group();
  const bezel = new THREE.Mesh(new RoundedBoxGeometry(w + 0.08, 0.05, d + 0.08, 2, 0.02), plastic(0x050506, 0.3));
  bezel.position.y = 0.03;
  const lcd = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ color: 0x050608, emissive: accent, emissiveIntensity: 0.18, roughness: 0.15, metalness: 0.2 }));
  lcd.rotation.x = -Math.PI / 2;
  lcd.position.y = 0.058;
  g.add(bezel, lcd);
  return g;
}

function drumMachine(accent: THREE.Color): Model {
  const group = new THREE.Group();
  group.add(chassis(6.2, 3.9));
  const pads: THREE.MeshStandardMaterial[] = [];
  const padGeo = new RoundedBoxGeometry(0.6, 0.14, 0.6, 3, 0.06);
  for (let i = 0; i < 16; i++) {
    const mat = new THREE.MeshStandardMaterial({ color: 0x1e1f23, emissive: accent, emissiveIntensity: 0, roughness: 0.5 });
    pads.push(mat);
    const pad = new THREE.Mesh(padGeo, mat);
    pad.position.set(-2.35 + (i % 4) * 0.74, 0.07, -0.9 + Math.floor(i / 4) * 0.74);
    pad.castShadow = true;
    group.add(pad);
  }
  const knobs = [0, 1, 2, 3].map((i) => {
    const k = knurledKnob(accent, 0.24);
    k.position.set(1.05 + (i % 2) * 0.95, 0, -0.55 + Math.floor(i / 2) * 1.0);
    group.add(k);
    return k;
  });
  const lcd = screen(1.6, 0.5, accent);
  lcd.position.set(1.5, 0, -1.45);
  group.add(lcd);
  const pattern = [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0, 0, 1, 0, 1];
  const light = new THREE.PointLight(accent, 3, 4, 2);
  light.position.set(-1.25, 0.9, 0.2);
  return {
    group,
    lights: [light],
    tick: (t) => {
      const step = Math.floor(t * 4.2) % 16;
      pads.forEach((m, i) => {
        const target = i === step ? 3.2 : pattern[i] ? 0.55 : 0.04;
        m.emissiveIntensity += (target - m.emissiveIntensity) * 0.35;
      });
      light.intensity = pattern[step] ? 4 : 1.6;
      knobs.forEach((k, i) => (k.rotation.y = Math.sin(t * 0.6 + i * 1.7) * 1.8));
    },
  };
}

function lightingDesk(accent: THREE.Color): Model {
  const group = new THREE.Group();
  group.add(chassis(6.4, 3.8));
  const faders = Array.from({ length: 8 }, (_, i) => {
    const f = fader(accent, 1.7);
    f.group.position.set(-2.55 + i * 0.73, 0.02, 0.55);
    group.add(f.group);
    return f;
  });
  const hue = new THREE.Color();
  const lamps = Array.from({ length: 8 }, (_, i) => {
    hue.setHSL(i / 8, 0.85, 0.55);
    const mat = glow(hue.clone(), 2.5);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.14, 32, 16), mat);
    lamp.position.set(-2.55 + i * 0.73, 0.12, -0.75);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.035, 12, 40), metal(0x9a9da3, 0.25));
    ring.rotation.x = Math.PI / 2;
    ring.position.copy(lamp.position).setY(0.06);
    group.add(lamp, ring);
    return mat;
  });
  const knobs = [0, 1, 2].map((i) => {
    const k = knurledKnob(accent, 0.2);
    k.position.set(-1.2 + i * 1.2, 0, -1.45);
    group.add(k);
    return k;
  });
  const l1 = new THREE.PointLight(0xff4fd8, 2.5, 5, 2);
  l1.position.set(-1.8, 1, -0.7);
  const l2 = new THREE.PointLight(0x4fd2ff, 2.5, 5, 2);
  l2.position.set(1.8, 1, -0.7);
  return {
    group,
    lights: [l1, l2],
    tick: (t) => {
      faders.forEach((f, i) => f.set(0.5 + 0.42 * Math.sin(t * 1.1 + i * 0.7)));
      lamps.forEach((m, i) => (m.emissiveIntensity = 0.6 + 2.6 * Math.max(0, Math.sin(t * 2.2 - i * 0.6))));
      knobs.forEach((k, i) => (k.rotation.y = Math.sin(t * 0.5 + i) * 2));
      l1.intensity = 1.5 + Math.sin(t * 2.2) * 1.5;
      l2.intensity = 1.5 + Math.cos(t * 1.7) * 1.5;
    },
  };
}

function gauge(accent: THREE.Color, radius = 0.62) {
  const g = new THREE.Group();
  const bezel = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.07, 16, 64), metal(0x8d9096, 0.25));
  bezel.rotation.x = Math.PI / 2;
  bezel.position.y = 0.06;
  bezel.castShadow = true;
  const face = new THREE.Mesh(new THREE.CircleGeometry(radius, 64), plastic(0x070809, 0.7));
  face.rotation.x = -Math.PI / 2;
  face.position.y = 0.04;
  g.add(bezel, face);
  const tickGeo = new THREE.BoxGeometry(0.02, 0.01, 0.1);
  const tickMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xdfe6ff, emissiveIntensity: 0.6 });
  for (let i = 0; i <= 12; i++) {
    const a = -Math.PI * 0.75 + (i / 12) * Math.PI * 1.5;
    const tick = new THREE.Mesh(tickGeo, tickMat);
    tick.position.set(Math.sin(a) * radius * 0.8, 0.05, -Math.cos(a) * radius * 0.8);
    tick.rotation.y = -a;
    g.add(tick);
  }
  const needle = new THREE.Group();
  const n = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.02, radius * 0.75), glow(accent, 2.4));
  n.position.set(0, 0.07, -radius * 0.32);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 24), metal(0x3a3c41));
  hub.position.y = 0.07;
  needle.add(n, hub);
  g.add(needle);
  return { group: g, set: (v: number) => (needle.rotation.y = -(-Math.PI * 0.75 + v * Math.PI * 1.5)) };
}

function flightDeck(accent: THREE.Color): Model {
  const group = new THREE.Group();
  group.add(chassis(6.4, 3.8));
  const gauges = [-2, -0.5, 1].map((x, i) => {
    const g = gauge(accent, i === 1 ? 0.7 : 0.58);
    g.group.position.set(x, 0, -0.35);
    group.add(g.group);
    return g;
  });
  // attitude ball
  const ballMat = new THREE.ShaderMaterial({
    uniforms: { sky: { value: new THREE.Color(0x2a6fd6) }, ground: { value: new THREE.Color(0x7a4a22) } },
    vertexShader: "varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader:
      "uniform vec3 sky; uniform vec3 ground; varying vec3 vP; void main(){ float h = smoothstep(-0.01,0.01,vP.y); vec3 c = mix(ground, sky, h); float line = 1.0 - smoothstep(0.0,0.012,abs(vP.y)); gl_FragColor = vec4(mix(c, vec3(1.0), line)*0.9,1.0); }",
  });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.5, 48, 24), ballMat);
  ball.position.set(-0.5, -0.05, 1.1);
  const ballBezel = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.06, 16, 64), metal(0x8d9096, 0.25));
  ballBezel.rotation.x = Math.PI / 2;
  ballBezel.position.set(-0.5, 0.06, 1.1);
  group.add(ball, ballBezel);
  // throttle
  const throttle = new THREE.Group();
  const slot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.02, 2.2), plastic(0x050506, 0.9));
  const lever = new THREE.Group();
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.6, 16), metal(0xa3a6ac, 0.2));
  rod.position.y = 0.3;
  const grip = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.22, 0.26, 3, 0.08), plastic(0x16171a, 0.45));
  grip.position.y = 0.66;
  grip.castShadow = true;
  const gripLed = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.02, 0.04), glow(accent, 2));
  gripLed.position.set(0, 0.78, 0);
  lever.add(rod, grip, gripLed);
  throttle.add(slot, lever);
  throttle.position.set(2.45, 0.02, 0.1);
  group.add(throttle);
  const switches = [0, 1, 2, 3].map((i) => {
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.3, 12), metal(0xc9ccd2, 0.2));
    s.position.set(0.6 + i * 0.35, 0.15, 1.3);
    s.castShadow = true;
    group.add(s);
    return s;
  });
  const light = new THREE.PointLight(accent, 2, 4, 2);
  light.position.set(-0.5, 1, -0.3);
  return {
    group,
    lights: [light],
    tick: (t) => {
      gauges[0].set(0.5 + 0.3 * Math.sin(t * 0.7));
      gauges[1].set(0.55 + 0.35 * Math.sin(t * 0.45 + 1));
      gauges[2].set(0.4 + 0.25 * Math.sin(t * 1.3 + 2));
      ball.rotation.z = Math.sin(t * 0.5) * 0.35;
      ball.rotation.x = -0.73 + Math.sin(t * 0.37) * 0.15;
      lever.position.z = -0.5 + 0.4 * Math.sin(t * 0.4);
      switches.forEach((s, i) => (s.rotation.x = Math.sin(t * 0.8 + i * 2) > 0 ? 0.45 : -0.45));
    },
  };
}

function reel(accent: THREE.Color) {
  const g = new THREE.Group();
  const flange = new THREE.Mesh(
    new THREE.CylinderGeometry(0.95, 0.95, 0.03, 96),
    new THREE.MeshPhysicalMaterial({ color: 0xb8bcc4, metalness: 0.95, roughness: 0.18, anisotropy: 0.9, transparent: true, opacity: 0.92 }),
  );
  flange.position.y = 0.3;
  flange.castShadow = true;
  const pack = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.18, 96), plastic(0x2a1d14, 0.35));
  pack.position.y = 0.2;
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.34, 32), metal(0x5d6066, 0.3));
  hub.position.y = 0.2;
  g.add(pack, hub, flange);
  const holeMat = plastic(0x0c0d0f, 0.8);
  for (let i = 0; i < 3; i++) {
    const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.035, 32), holeMat);
    const a = (i / 3) * Math.PI * 2;
    hole.position.set(Math.cos(a) * 0.55, 0.305, Math.sin(a) * 0.55);
    g.add(hole);
  }
  const dot = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 16), glow(accent, 2));
  dot.position.y = 0.39;
  g.add(dot);
  return { group: g, pack };
}

function tapeMixer(accent: THREE.Color): Model {
  const group = new THREE.Group();
  group.add(chassis(6.4, 3.9));
  const left = reel(accent);
  const right = reel(accent);
  left.group.position.set(-1.9, 0, -0.75);
  right.group.position.set(0.1, 0, -0.75);
  group.add(left.group, right.group);
  const tape = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.12, 0.02), plastic(0x2a1d14, 0.35));
  tape.position.set(-0.9, 0.2, 0.0);
  group.add(tape);
  const faders = Array.from({ length: 4 }, (_, i) => {
    const f = fader(accent, 1.3);
    f.group.position.set(1.5 + i * 0.5, 0.02, 0.7);
    group.add(f.group);
    return f;
  });
  const vu = [0, 1].map((i) => {
    const g = gauge(accent, 0.36);
    g.group.position.set(1.7 + i * 1.0, 0, -0.85);
    group.add(g.group);
    return g;
  });
  const knobs = [0, 1, 2, 3].map((i) => {
    const k = knurledKnob(accent, 0.17);
    k.position.set(-2.3 + i * 0.75, 0, 1.15);
    group.add(k);
    return k;
  });
  const light = new THREE.PointLight(accent, 2, 4, 2);
  light.position.set(2, 1, -0.8);
  return {
    group,
    lights: [light],
    tick: (t) => {
      left.group.rotation.y = -t * 1.6;
      right.group.rotation.y = -t * 2.1;
      const s = 0.85 + 0.15 * Math.sin(t * 0.1);
      left.pack.scale.set(s, 1, s);
      right.pack.scale.set(1.7 - s, 1, 1.7 - s);
      faders.forEach((f, i) => f.set(0.55 + 0.3 * Math.sin(t * 0.7 + i)));
      vu.forEach((g, i) => g.set(0.35 + 0.35 * Math.abs(Math.sin(t * 3.1 + i * 0.9)) + 0.1 * Math.sin(t * 17 + i)));
      knobs.forEach((k, i) => (k.rotation.y = Math.sin(t * 0.4 + i * 1.3) * 1.5));
    },
  };
}

function generic(accent: THREE.Color): Model {
  const group = new THREE.Group();
  group.add(chassis(6, 3.6));
  const knobs = [0, 1, 2, 3].map((i) => {
    const k = knurledKnob(accent);
    k.position.set(-2 + i * 1.3, 0, -0.6);
    group.add(k);
    return k;
  });
  const faders = [0, 1, 2].map((i) => {
    const f = fader(accent, 1.2);
    f.group.position.set(-1.3 + i * 1.3, 0.02, 0.8);
    group.add(f.group);
    return f;
  });
  return {
    group,
    lights: [],
    tick: (t) => {
      knobs.forEach((k, i) => (k.rotation.y = Math.sin(t * 0.6 + i) * 2));
      faders.forEach((f, i) => f.set(0.5 + 0.4 * Math.sin(t * 0.8 + i)));
    },
  };
}

const builders: Record<string, (accent: THREE.Color) => Model> = {
  "drum-machine": drumMachine,
  "lighting-desk": lightingDesk,
  "flight-deck": flightDeck,
  mixer: tapeMixer,
};

function safeColor(value: string) {
  try {
    const c = new THREE.Color();
    c.setStyle(value);
    return c;
  } catch {
    return new THREE.Color(0x9ec5ff);
  }
}

export function RackPreview({ id, accent }: { id: string; accent: string }) {
  const host = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const phone = window.matchMedia("(max-width: 899px)").matches;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
    } catch {
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, phone ? 1.5 : 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = !phone;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.className = "unit-canvas";
    el.prepend(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    scene.environmentIntensity = 0.55;

    const color = safeColor(accent);
    const model = (builders[id] ?? generic)(color);
    scene.add(model.group);
    for (const l of model.lights) scene.add(l);

    const key = new THREE.DirectionalLight(0xfff4e6, 2.8);
    key.position.set(-3, 6, 3);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -5;
    key.shadow.camera.right = 5;
    key.shadow.camera.top = 5;
    key.shadow.camera.bottom = -5;
    key.shadow.bias = -0.0008;
    key.shadow.radius = 5;
    const rim = new THREE.DirectionalLight(color, 1.2);
    rim.position.set(4, 2, -5);
    const fill = new THREE.HemisphereLight(0xbfd4ff, 0x0b0c0e, 0.35);
    scene.add(key, rim, fill);

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.ShadowMaterial({ opacity: 0.55 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.55;
    ground.receiveShadow = true;
    scene.add(ground);

    const camera = new THREE.PerspectiveCamera(28, 16 / 10, 0.1, 50);
    const target = new THREE.Vector3(0, -0.1, 0.1);
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };

    const resize = () => {
      const { width, height } = el.getBoundingClientRect();
      if (!width || !height) return;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);

    const card = el.closest(".unit") as HTMLElement | null;
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      pointer.tx = ((e.clientX - r.left) / r.width - 0.5) * 2;
      pointer.ty = ((e.clientY - r.top) / r.height - 0.5) * 2;
    };
    const onLeave = () => {
      pointer.tx = 0;
      pointer.ty = 0;
    };
    card?.addEventListener("pointermove", onMove);
    card?.addEventListener("pointerleave", onLeave);

    const clock = new THREE.Clock();
    let visible = false;
    let frame = 0;
    const draw = (t: number) => {
      pointer.x += (pointer.tx - pointer.x) * 0.06;
      pointer.y += (pointer.ty - pointer.y) * 0.06;
      model.tick(t);
      const az = Math.sin(t * 0.15) * 0.12 + pointer.x * 0.28;
      const el2 = 0.74 + pointer.y * 0.08;
      const dist = phone ? 10.2 : 9.8;
      camera.position.set(Math.sin(az) * dist * Math.cos(el2), Math.sin(el2) * dist, Math.cos(az) * dist * Math.cos(el2));
      camera.lookAt(target);
      renderer.render(scene, camera);
    };
    const loop = () => {
      frame = 0;
      if (!visible || document.hidden) return;
      draw(clock.getElapsedTime() + id.length);
      frame = requestAnimationFrame(loop);
    };
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (still) {
        if (visible) draw(2 + id.length);
        return;
      }
      if (visible && !frame) frame = requestAnimationFrame(loop);
    });
    io.observe(el);
    const onVisibility = () => {
      if (!document.hidden && visible && !still && !frame) frame = requestAnimationFrame(loop);
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelAnimationFrame(frame);
      io.disconnect();
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      card?.removeEventListener("pointermove", onMove);
      card?.removeEventListener("pointerleave", onLeave);
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        mesh.geometry?.dispose();
        const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat?.dispose();
      });
      env.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, [id, accent]);

  return <span className="unit-view" ref={host} aria-hidden="true" />;
}
