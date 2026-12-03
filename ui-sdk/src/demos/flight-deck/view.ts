import * as THREE from "three";
import { AIM_POINT, RUNWAY_HEADING, RUNWAY_LENGTH, RUNWAY_WIDTH, type Controls, type Sim } from "./sim";

const DEG = Math.PI / 180;
const SUN_DIR = new THREE.Vector3(-0.42, 0.075, -1).normalize();

function rand(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function groundTexture(rng: () => number) {
  const c = document.createElement("canvas");
  c.width = c.height = 1024;
  const g = c.getContext("2d")!;
  const palette = ["#3c4a2a", "#4a5530", "#5b5a33", "#3a4627", "#6b6238", "#465232", "#2f3d24", "#574d2e"];
  g.fillStyle = "#3d4729";
  g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 70; i++) {
    const x = Math.floor(rng() * 16) * 64;
    const y = Math.floor(rng() * 16) * 64;
    const w = 64 * (1 + Math.floor(rng() * 4));
    const h = 64 * (1 + Math.floor(rng() * 3));
    g.fillStyle = palette[Math.floor(rng() * palette.length)];
    g.fillRect(x, y, w, h);
    g.strokeStyle = "rgba(255,255,255,0.035)";
    g.lineWidth = 1;
    for (let k = 0; k < w; k += 5) {
      g.beginPath();
      g.moveTo(x + k, y);
      g.lineTo(x + k, y + h);
      g.stroke();
    }
  }
  const img = g.getImageData(0, 0, 1024, 1024);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rng() - 0.5) * 22;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  g.strokeStyle = "rgba(20,28,14,0.85)";
  g.lineWidth = 3;
  for (let i = 0; i <= 16; i++) {
    if (rng() < 0.55) continue;
    g.beginPath();
    g.moveTo(i * 64, 0);
    g.lineTo(i * 64, 1024);
    g.stroke();
    g.beginPath();
    g.moveTo(0, i * 64);
    g.lineTo(1024, i * 64);
    g.stroke();
  }
  g.strokeStyle = "rgba(150,140,120,0.5)";
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(0, 300);
  g.bezierCurveTo(300, 260, 600, 420, 1024, 380);
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function runwayTexture(rng: () => number) {
  const W = 256;
  const H = 4096;
  const ppm = H / RUNWAY_LENGTH;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  g.fillStyle = "#2b2c2f";
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 9000; i++) {
    const v = 30 + rng() * 40;
    g.fillStyle = `rgba(${v},${v},${v + 4},0.5)`;
    g.fillRect(rng() * W, rng() * H, 1 + rng() * 2, 1 + rng() * 2);
  }
  const yOf = (s: number) => H - s * ppm;
  for (let i = 0; i < 160; i++) {
    const s = 180 + rng() * 420;
    const x = W / 2 + (rng() - 0.5) * 90;
    g.fillStyle = `rgba(8,8,8,${0.12 + rng() * 0.2})`;
    g.fillRect(x, yOf(s), 3 + rng() * 6, 30 + rng() * 140);
  }
  g.fillStyle = "#e9e6dc";
  const m = W / RUNWAY_WIDTH;
  g.fillRect(m * 0.6, 0, m * 0.9, H);
  g.fillRect(W - m * 1.5, 0, m * 0.9, H);
  const bars = (sBase: number) => {
    for (let i = 0; i < 8; i++) {
      const x = m * 1.5 + i * m * 1.6 + (i >= 4 ? m * 3.5 : 0);
      g.fillRect(x, yOf(sBase + 36), m * 1.1, 30 * ppm);
    }
  };
  bars(4);
  g.save();
  g.translate(W, H);
  g.rotate(Math.PI);
  g.fillStyle = "#e9e6dc";
  for (let i = 0; i < 8; i++) {
    const x = m * 1.5 + i * m * 1.6 + (i >= 4 ? m * 3.5 : 0);
    g.fillRect(x, H - (40 * ppm), m * 1.1, 30 * ppm);
  }
  g.restore();
  const number = (text: string, s: number, flip: boolean) => {
    g.save();
    g.translate(W / 2, yOf(s));
    if (flip) g.rotate(Math.PI);
    g.scale(1, 2.6);
    g.font = "bold 74px Helvetica, Arial, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text, 0, 0);
    g.restore();
  };
  number("27", 62, false);
  number("09", RUNWAY_LENGTH - 62, true);
  for (let s = 110; s < RUNWAY_LENGTH - 110; s += 50) g.fillRect(W / 2 - m * 0.45, yOf(s + 30), m * 0.9, 30 * ppm);
  const tdz = (s: number, count: number, w: number) => {
    for (let k = 0; k < count; k++) {
      const off = m * 3 + k * m * 1.8;
      g.fillRect(W / 2 - off - m * w, yOf(s + 22), m * w, 22 * ppm);
      g.fillRect(W / 2 + off, yOf(s + 22), m * w, 22 * ppm);
    }
  };
  tdz(150, 3, 1);
  tdz(AIM_POINT - 11, 1, 4.5);
  tdz(450, 2, 1);
  tdz(600, 2, 1);
  tdz(RUNWAY_LENGTH - 322, 1, 4.5);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function cloudTexture(rng: () => number) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 128;
  const g = c.getContext("2d")!;
  for (let i = 0; i < 26; i++) {
    const x = 40 + rng() * 176;
    const y = 50 + rng() * 40 - Math.abs(x - 128) * 0.08;
    const r = 18 + rng() * 34;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, "rgba(255,255,255,0.55)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  g.globalCompositeOperation = "source-atop";
  const shade = g.createLinearGradient(0, 20, 0, 110);
  shade.addColorStop(0, "rgba(255,226,196,0.9)");
  shade.addColorStop(0.55, "rgba(214,170,170,0.7)");
  shade.addColorStop(1, "rgba(92,80,110,0.95)");
  g.fillStyle = shade;
  g.fillRect(0, 0, 256, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const lightVertex = `
attribute vec3 color;
attribute float size;
varying vec3 vColor;
uniform float scale;
void main() {
  vColor = color;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = clamp(size * scale / -mv.z, 2.4, 20.0);
  gl_Position = projectionMatrix * mv;
}`;
const lightFragment = `
varying vec3 vColor;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float halo = smoothstep(0.5, 0.0, d);
  float core = smoothstep(0.16, 0.0, d);
  gl_FragColor = vec4(vColor * (halo * halo * 0.9) + vec3(core) * 0.9 * length(vColor), 1.0);
}`;

type LightSet = { points: THREE.Points; colors: Float32Array; base: Float32Array; s: number[]; kind: string[] };

function lights(items: { x: number; s: number; h?: number; color: [number, number, number]; size: number; kind?: string }[]): LightSet {
  const pos = new Float32Array(items.length * 3);
  const col = new Float32Array(items.length * 3);
  const size = new Float32Array(items.length);
  items.forEach((l, i) => {
    pos.set([l.x, l.h ?? 0.6, -l.s], i * 3);
    col.set(l.color, i * 3);
    size[i] = l.size;
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  geo.setAttribute("size", new THREE.BufferAttribute(size, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { scale: { value: 600 } },
    vertexShader: lightVertex,
    fragmentShader: lightFragment,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return { points, colors: col, base: col.slice(), s: items.map((l) => l.s), kind: items.map((l) => l.kind ?? "") };
}

export type View = { render: (sim: Sim, c: Controls, time: number) => void; dispose: () => void };

export function createView(host: HTMLElement, mobile: boolean): View {
  const rng = rand(27);
  const renderer = new THREE.WebGLRenderer({ antialias: !mobile, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, mobile ? 1.25 : 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.9;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const horizon = new THREE.Color("#d9a27c");
  scene.fog = new THREE.FogExp2(horizon.clone().multiplyScalar(0.92), 0.000072);

  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(40000, 48, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { sun: { value: SUN_DIR } },
      vertexShader: "varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }",
      fragmentShader: `varying vec3 vDir; uniform vec3 sun;
        void main(){
          vec3 d = normalize(vDir);
          float h = max(d.y, 0.0);
          vec3 zenith = vec3(0.11, 0.17, 0.34);
          vec3 mid = vec3(0.42, 0.42, 0.58);
          vec3 hor = vec3(0.98, 0.62, 0.42);
          vec3 col = mix(hor, mid, smoothstep(0.0, 0.16, h));
          col = mix(col, zenith, smoothstep(0.12, 0.65, h));
          float s = max(dot(d, sun), 0.0);
          col += vec3(1.0, 0.55, 0.25) * pow(s, 8.0) * 0.42;
          col += vec3(1.0, 0.8, 0.55) * pow(s, 60.0) * 0.5;
          col += vec3(1.0, 0.95, 0.85) * smoothstep(0.9993, 0.9997, s) * 3.0;
          if (d.y < 0.0) col = mix(hor * 0.85, vec3(0.32, 0.27, 0.27), smoothstep(0.0, -0.2, d.y));
          gl_FragColor = vec4(col, 1.0);
        }`,
    }),
  );
  sky.frustumCulled = false;
  scene.add(sky);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.add(sky.clone());
  scene.environment = pmrem.fromScene(envScene, 0.02).texture;

  scene.add(new THREE.HemisphereLight("#9fb0d8", "#4a3a2c", 0.9));
  const sunLight = new THREE.DirectionalLight("#ffb27a", 2.4);
  sunLight.position.copy(SUN_DIR).multiplyScalar(1000);
  scene.add(sunLight);

  const gTex = groundTexture(rng);
  gTex.repeat.set(46, 46);
  gTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(60000, 60000),
    new THREE.MeshStandardMaterial({ map: gTex, roughness: 0.95, metalness: 0 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.z = -4000;
  scene.add(ground);

  const rTex = runwayTexture(rng);
  rTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const runway = new THREE.Mesh(
    new THREE.PlaneGeometry(RUNWAY_WIDTH, RUNWAY_LENGTH),
    new THREE.MeshStandardMaterial({ map: rTex, roughness: 0.62, metalness: 0.05, polygonOffset: true, polygonOffsetFactor: -2 }),
  );
  runway.rotation.x = -Math.PI / 2;
  runway.position.set(0, 0.05, -RUNWAY_LENGTH / 2);
  scene.add(runway);

  const shoulder = new THREE.Mesh(
    new THREE.PlaneGeometry(RUNWAY_WIDTH + 60, RUNWAY_LENGTH + 240),
    new THREE.MeshStandardMaterial({ color: "#56603a", roughness: 1, polygonOffset: true, polygonOffsetFactor: -1 }),
  );
  shoulder.rotation.x = -Math.PI / 2;
  shoulder.position.set(0, 0.02, -RUNWAY_LENGTH / 2);
  scene.add(shoulder);

  const taxi = new THREE.Mesh(
    new THREE.PlaneGeometry(14, RUNWAY_LENGTH * 0.8),
    new THREE.MeshStandardMaterial({ color: "#36373a", roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 }),
  );
  taxi.rotation.x = -Math.PI / 2;
  taxi.position.set(110, 0.06, -RUNWAY_LENGTH / 2);
  scene.add(taxi);
  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(160, 120),
    new THREE.MeshStandardMaterial({ color: "#3a3b3e", roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 }),
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(200, 0.06, -700);
  scene.add(apron);

  const hangarMat = new THREE.MeshStandardMaterial({ color: "#8b8f96", roughness: 0.4, metalness: 0.7 });
  const windowMat = new THREE.MeshBasicMaterial({ color: "#ffcf8a" });
  for (let i = 0; i < 4; i++) {
    const h = new THREE.Mesh(new THREE.CylinderGeometry(14, 14, 40, 16, 1, false, 0, Math.PI), hangarMat);
    h.rotation.z = Math.PI / 2;
    h.rotation.y = Math.PI / 2;
    h.position.set(250 + (i % 2) * 50, 0, -620 - i * 50);
    scene.add(h);
    const w = new THREE.Mesh(new THREE.PlaneGeometry(18, 4), windowMat);
    w.position.set(222 + (i % 2) * 50, 3, -620 - i * 50);
    w.rotation.y = -Math.PI / 2;
    scene.add(w);
  }
  const tower = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 3.2, 22, 12), new THREE.MeshStandardMaterial({ color: "#d6d2c8", roughness: 0.6 }));
  shaft.position.y = 11;
  const cab = new THREE.Mesh(new THREE.CylinderGeometry(5, 4, 4, 8), new THREE.MeshBasicMaterial({ color: "#7fd3c0" }));
  cab.position.y = 24;
  tower.add(shaft, cab);
  tower.position.set(170, 0, -820);
  scene.add(tower);

  const treeCount = mobile ? 1400 : 4200;
  const trees = new THREE.InstancedMesh(
    new THREE.ConeGeometry(5, 18, 6),
    new THREE.MeshStandardMaterial({ color: "#2c3b22", roughness: 1, flatShading: true }),
    treeCount,
  );
  const dummy = new THREE.Object3D();
  for (let i = 0; i < treeCount; i++) {
    let x = 0;
    let z = 0;
    do {
      const cluster = Math.floor(rng() * 40);
      const cr = rand(cluster * 97 + 11);
      const cx = (cr() - 0.5) * 9000;
      const cz = -cr() * 14000 + 3000;
      x = cx + (rng() - 0.5) * 900;
      z = cz + (rng() - 0.5) * 900;
    } while (Math.abs(x) < 120 && z < 1200 && z > -RUNWAY_LENGTH - 400);
    const s = 0.7 + rng() * 0.9;
    dummy.position.set(x, 8 * s, z);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    trees.setMatrixAt(i, dummy.matrix);
  }
  scene.add(trees);

  const ridge = new THREE.BufferGeometry();
  const ridgePos: number[] = [];
  const R = 15000;
  for (let i = 0; i <= 160; i++) {
    const a = (i / 160) * Math.PI * 2;
    const h = 380 + Math.sin(a * 3) * 200 + Math.sin(a * 7 + 1) * 140 + Math.sin(a * 17) * 60 + rng() * 40;
    const x = Math.cos(a) * R;
    const z = Math.sin(a) * R - 3000;
    ridgePos.push(x, -50, z, x, h, z);
  }
  const idx: number[] = [];
  for (let i = 0; i < 160; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  ridge.setAttribute("position", new THREE.Float32BufferAttribute(ridgePos, 3));
  ridge.setIndex(idx);
  scene.add(new THREE.Mesh(ridge, new THREE.MeshBasicMaterial({ color: "#5b4f63", side: THREE.DoubleSide })));

  const cTex = cloudTexture(rng);
  const clouds: THREE.Sprite[] = [];
  for (let i = 0; i < (mobile ? 40 : 80); i++) {
    const mat = new THREE.SpriteMaterial({ map: cTex, transparent: true, depthWrite: false, opacity: 0.55 + rng() * 0.35 });
    const sp = new THREE.Sprite(mat);
    const alt = rng() < 0.25 ? 380 + rng() * 140 : 900 + rng() * 900;
    const warm = THREE.MathUtils.clamp((alt - 300) / 1500, 0, 1);
    mat.color.setRGB(1, 0.78 + warm * 0.1, 0.72 + warm * 0.05);
    const w = 500 + rng() * 900;
    sp.scale.set(w, w * 0.42, 1);
    sp.position.set((rng() - 0.5) * 16000, alt, -rng() * 20000 + 4000);
    clouds.push(sp);
    scene.add(sp);
  }

  const W = (r: number, g: number, b: number): [number, number, number] => [r, g, b];
  const items: Parameters<typeof lights>[0] = [];
  for (let s = 0; s <= RUNWAY_LENGTH; s += 60) {
    const amber = s > RUNWAY_LENGTH - 600;
    items.push({ x: -RUNWAY_WIDTH / 2 - 1.5, s, color: amber ? W(1, 0.75, 0.4) : W(1, 0.95, 0.85), size: 8 });
    items.push({ x: RUNWAY_WIDTH / 2 + 1.5, s, color: amber ? W(1, 0.75, 0.4) : W(1, 0.95, 0.85), size: 8 });
  }
  for (let i = 0; i < 10; i++) {
    const x = -RUNWAY_WIDTH / 2 - 3 + (i * (RUNWAY_WIDTH + 6)) / 9;
    items.push({ x, s: -1, color: W(0.25, 1, 0.45), size: 9 });
    items.push({ x, s: RUNWAY_LENGTH + 1, color: W(1, 0.15, 0.1), size: 8 });
  }
  for (let s = -30; s >= -720; s -= 30) {
    for (let k = -2; k <= 2; k++) items.push({ x: k * 1.4, s, h: 1.5, color: W(0.8, 0.74, 0.62), size: 5 });
    items.push({ x: 0, s, h: 2, color: W(0, 0, 0), size: 22, kind: "rabbit" });
  }
  for (let k = -7; k <= 7; k++) if (Math.abs(k) > 2) items.push({ x: k * 2.2, s: -300, h: 1.5, color: W(0.8, 0.74, 0.62), size: 5 });
  for (let k = 0; k < 4; k++) items.push({ x: -RUNWAY_WIDTH / 2 - 15 - k * 9, s: AIM_POINT, h: 1, color: W(1, 1, 1), size: 16, kind: `papi${k}` });
  for (let i = 0; i < 6; i++) items.push({ x: 0, s: 60 + i * 180, h: 0.3, color: W(0.9, 0.95, 1), size: 9 });
  for (let i = 0; i < 260; i++) {
    const town = Math.floor(rng() * 4);
    const tr = rand(town * 31 + 5);
    const cx = (tr() - 0.5) * 14000;
    const cz = -tr() * 9000 - 5000;
    items.push({ x: cx + (rng() - 0.5) * 900, s: -(cz + (rng() - 0.5) * 900), h: 4, color: W(1, 0.72 + rng() * 0.2, 0.4), size: 14 + rng() * 10 });
  }
  const L = lights(items);
  scene.add(L.points);

  const camera = new THREE.PerspectiveCamera(52, 2, 0.5, 60000);
  camera.rotation.order = "YXZ";
  scene.add(camera);

  const landing = new THREE.SpotLight("#fff1d6", 0, 1400, 0.38, 1, 1.4);
  landing.position.set(0, -1, 0);
  camera.add(landing);
  camera.add(landing.target);
  landing.target.position.set(0, -6, -60);

  const cowl = new THREE.Mesh(
    new THREE.SphereGeometry(1, 48, 24),
    new THREE.MeshStandardMaterial({ color: "#7d1d1d", roughness: 0.22, metalness: 0.35, envMapIntensity: 1.4 }),
  );
  cowl.scale.set(1.35, 0.55, 3.4);
  cowl.position.set(0, -2.75, -4.2);
  camera.add(cowl);
  const stripe = new THREE.Mesh(
    new THREE.SphereGeometry(1.005, 48, 8, 0, Math.PI * 2, Math.PI * 0.18, 0.08),
    new THREE.MeshStandardMaterial({ color: "#e9e2cf", roughness: 0.3, metalness: 0.2 }),
  );
  stripe.scale.copy(cowl.scale);
  stripe.position.copy(cowl.position);

  const propMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { angle: { value: 0 }, blur: { value: 1 } },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: `varying vec2 vUv; uniform float angle; uniform float blur;
      void main(){
        vec2 p = vUv - 0.5; float r = length(p) * 2.0; float a = atan(p.y, p.x) + angle;
        float blade = pow(abs(cos(a)), mix(60.0, 3.0, blur));
        float alpha = blade * smoothstep(1.0, 0.92, r) * smoothstep(0.08, 0.2, r) * mix(0.9, 0.035, blur);
        float tip = smoothstep(0.9, 0.95, r) * smoothstep(1.0, 0.96, r) * 0.06 * blur;
        gl_FragColor = vec4(vec3(0.05) + tip * vec3(1.0, 0.9, 0.3), alpha + tip);
      }`,
  });
  const prop = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 3.6), propMat);
  prop.position.set(0, -1.75, -8.1);
  camera.add(prop);

  const resize = () => {
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w / h < 1.6 ? 60 : 50;
    camera.updateProjectionMatrix();
    (L.points.material as THREE.ShaderMaterial).uniforms.scale.value = h * 1.5;
  };
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  let propAngle = 0;
  let lastT = 0;
  const render = (sim: Sim, c: Controls, time: number) => {
    const dt = Math.min(0.1, lastT ? time - lastT : 0.016);
    lastT = time;
    const shake = sim.phase === "flying" ? 0.06 + sim.v * 0.002 : sim.phase === "rollout" ? sim.v * 0.004 : 0;
    const jitter = (k: number) => Math.sin(time * k) * Math.sin(time * k * 0.37 + 1.3);
    camera.position.set(sim.y, sim.alt + 2.2 + jitter(13) * shake * 0.3, -sim.s);
    camera.rotation.set((sim.pitch - (sim.phase === "flying" ? 3 : 1.2)) * DEG + jitter(9) * shake * 0.004, -(sim.hdg - RUNWAY_HEADING) * DEG, -sim.bank * DEG + jitter(7) * shake * 0.003);

    propAngle += (sim.rpm / 60) * Math.PI * 2 * dt * 0.98;
    propMat.uniforms.angle.value = propAngle;
    propMat.uniforms.blur.value = THREE.MathUtils.clamp(sim.rpm / 600, 0, 1);

    landing.intensity = c.landingLight && c.battery ? 9000 * THREE.MathUtils.clamp(sim.alt / 40, 0.12, 1) : 0;
    const powered = c.battery;
    const dist = Math.max(30, AIM_POINT - sim.s);
    const angle = Math.atan2(sim.alt + 2.2, dist) / DEG;
    for (let i = 0; i < L.kind.length; i++) {
      const k = L.kind[i];
      if (k.startsWith("papi")) {
        const n = Number(k.slice(4));
        const white = angle > 2.5 + n * 0.33;
        L.colors.set(white ? [1.3, 1.25, 1.2] : [1.4, 0.08, 0.06], i * 3);
      } else if (k === "rabbit") {
        const phase = (time * 2) % 1;
        const pos = (-L.s[i] - 30) / 690;
        const on = Math.abs(1 - phase - pos) < 0.04;
        L.colors.set(on ? [2.2, 2.2, 2.4] : [0, 0, 0], i * 3);
      }
    }
    (L.points.geometry.getAttribute("color") as THREE.BufferAttribute).needsUpdate = true;
    renderer.toneMappingExposure = 0.9;
    for (const cl of clouds) cl.material.rotation = 0;
    renderer.render(scene, camera);
  };

  return {
    render,
    dispose: () => {
      ro.disconnect();
      renderer.dispose();
      pmrem.dispose();
      renderer.domElement.remove();
    },
  };
}
