import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

export type Deck = {
  frame: (dt: number, state: { speed: number; fill: number; mode: "play" | "stop" | "rewind" }) => void;
  resize: () => void;
  dispose: () => void;
};

function brushed(w: number, h: number, draw?: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  g.fillStyle = "#64676d";
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 2600; i++) {
    const y = Math.random() * h;
    const l = 40 + Math.random() * w * 0.6;
    const x = Math.random() * w - l / 2;
    const v = 110 + Math.random() * 90;
    g.strokeStyle = `rgba(${v},${v},${v + 6},${0.05 + Math.random() * 0.12})`;
    g.lineWidth = Math.random() * 1.4;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + l, y + (Math.random() - 0.5) * 0.6);
    g.stroke();
  }
  draw?.(g);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function roughFrom(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  g.fillStyle = "#6a6a6a";
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 1800; i++) {
    const y = Math.random() * h;
    const v = 80 + Math.random() * 90;
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(Math.random() * w, y, 30 + Math.random() * 300, 1);
  }
  return new THREE.CanvasTexture(c);
}

function radialBrushed(size: number) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const cx = size / 2;
  const grd = g.createRadialGradient(cx, cx, 0, cx, cx, cx);
  grd.addColorStop(0, "#c9ccd2");
  grd.addColorStop(1, "#9ea2a9");
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  for (let r = 4; r < cx; r += 0.9) {
    const v = 150 + Math.random() * 80;
    g.strokeStyle = `rgba(${v},${v},${v},${0.08 + Math.random() * 0.15})`;
    g.lineWidth = 0.7;
    g.beginPath();
    g.arc(cx, cx, r, 0, Math.PI * 2);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function flangeShape(r: number) {
  const s = new THREE.Shape();
  s.absarc(0, 0, r, 0, Math.PI * 2, false);
  for (let i = 0; i < 3; i++) {
    const a0 = (i / 3) * Math.PI * 2 + 0.22;
    const a1 = a0 + (Math.PI * 2) / 3 - 0.44;
    const h = new THREE.Path();
    const ri = r * 0.3;
    const ro = r * 0.86;
    h.absarc(0, 0, ro, a0, a1, false);
    h.lineTo(Math.cos(a1) * ri, Math.sin(a1) * ri);
    h.absarc(0, 0, ri, a1, a0, true);
    h.lineTo(Math.cos(a0) * ro, Math.sin(a0) * ro);
    s.holes.push(h);
  }
  const hole = new THREE.Path();
  hole.absarc(0, 0, r * 0.07, 0, Math.PI * 2, true);
  s.holes.push(hole);
  return s;
}

export function createDeck(canvas: HTMLCanvasElement, opts: { lite: boolean }): Deck {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, opts.lite ? 1.5 : 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = !opts.lite;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.55;

  const camera = new THREE.PerspectiveCamera(26, 2, 0.1, 100);

  const key = new THREE.DirectionalLight(0xfff1dc, 2.0);
  key.position.set(-3, 5, 6);
  key.castShadow = !opts.lite;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -6;
  key.shadow.camera.right = 6;
  key.shadow.camera.top = 4;
  key.shadow.camera.bottom = -4;
  key.shadow.radius = 6;
  key.shadow.bias = -0.0004;
  scene.add(key);
  const rim = new THREE.PointLight(0xffa24a, 6, 12, 2);
  rim.position.set(0, -1.2, 2.2);
  scene.add(rim);

  const W = 10;
  const H = 4.1;
  const plateTex = brushed(2048, 840, (g) => {
    g.fillStyle = "rgba(12,12,14,0.9)";
    g.font = "600 17px ui-sans-serif, system-ui, -apple-system, Helvetica, Arial";
    g.textAlign = "center";
    const sx = 2048 / W;
    const lab = (text: string, x: number, y: number, size = 22, spacing = 4) => {
      g.font = `600 ${size}px ui-sans-serif, system-ui, -apple-system, Helvetica, Arial`;
      (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${spacing}px`;
      g.fillText(text, (x + W / 2) * sx, (H / 2 - y) * sx);
    };
    lab("SUPPLY", -3.05, -1.9);
    lab("TAKE-UP", 3.05, -1.9);
    lab("ERASE", -0.62, 0.55, 16, 2);
    lab("REC", 0, 0.55, 16, 2);
    lab("PLAY", 0.62, 0.55, 16, 2);
    lab("HOMEMADE  HM-8  ·  ½-INCH 8-TRACK  ·  15 IPS", 0, 1.75, 24, 6);
    lab("CAPSTAN", 1.75, -1.45, 15, 2);
    g.strokeStyle = "rgba(20,20,24,0.55)";
    g.lineWidth = 2;
    g.strokeRect((-1.05 + W / 2) * sx, (H / 2 - 0.42) * sx, 2.1 * sx, 1.25 * sx);
  });
  const plateMat = new THREE.MeshStandardMaterial({
    map: plateTex,
    roughnessMap: roughFrom(1024, 420),
    metalness: 0.85,
    roughness: 0.5,
    color: 0xb4b7bd,
  });
  const plateGeo = new THREE.BoxGeometry(W, H, 0.2);
  const plate = new THREE.Mesh(plateGeo, [
    new THREE.MeshStandardMaterial({ color: 0x5c4030, roughness: 0.55, metalness: 0 }),
    new THREE.MeshStandardMaterial({ color: 0x5c4030, roughness: 0.55, metalness: 0 }),
    new THREE.MeshStandardMaterial({ color: 0x222226, roughness: 0.4, metalness: 0.6 }),
    new THREE.MeshStandardMaterial({ color: 0x222226, roughness: 0.4, metalness: 0.6 }),
    plateMat,
    plateMat,
  ]);
  plate.position.z = -0.1;
  plate.receiveShadow = true;
  scene.add(plate);

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x4a2c1b, roughness: 0.45, metalness: 0.05 });
  for (const x of [-W / 2 - 0.22, W / 2 + 0.22]) {
    const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.44, H + 0.25, 0.55), woodMat);
    cheek.position.set(x, 0, 0);
    cheek.castShadow = cheek.receiveShadow = true;
    scene.add(cheek);
  }

  const screwMat = new THREE.MeshStandardMaterial({ color: 0xbfc3c9, metalness: 1, roughness: 0.25 });
  const slotMat = new THREE.MeshStandardMaterial({ color: 0x151517, roughness: 0.8 });
  for (const [x, y] of [[-4.7, 1.8], [4.7, 1.8], [-4.7, -1.8], [4.7, -1.8]]) {
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.04, 24), screwMat);
    s.rotation.x = Math.PI / 2;
    s.position.set(x, y, 0.02);
    const slot = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.018, 0.02), slotMat);
    slot.position.set(x, y, 0.045);
    slot.rotation.z = Math.random() * Math.PI;
    scene.add(s, slot);
  }

  const flangeTex = radialBrushed(512);
  const flangeMat = new THREE.MeshPhysicalMaterial({
    map: flangeTex,
    metalness: 1,
    roughness: 0.28,
    clearcoat: 0.6,
    clearcoatRoughness: 0.2,
    color: 0xe8eaee,
    side: THREE.DoubleSide,
  });
  const tapeMat = new THREE.MeshStandardMaterial({ color: 0x3a2416, roughness: 0.5, metalness: 0.15 });
  const ringCanvas = document.createElement("canvas");
  ringCanvas.width = ringCanvas.height = 512;
  {
    const g = ringCanvas.getContext("2d")!;
    g.fillStyle = "#2a190e";
    g.fillRect(0, 0, 512, 512);
    for (let r = 2; r < 256; r += 1.3) {
      const v = 30 + Math.random() * 34;
      g.strokeStyle = `rgba(${v + 30},${v + 10},${v - 6},${0.35 + Math.random() * 0.4})`;
      g.lineWidth = 0.9;
      g.beginPath();
      g.arc(256, 256, r, 0, Math.PI * 2);
      g.stroke();
    }
  }
  const ringTex = new THREE.CanvasTexture(ringCanvas);
  ringTex.colorSpace = THREE.SRGBColorSpace;
  const tapeEdgeMat = new THREE.MeshPhysicalMaterial({ map: ringTex, roughness: 0.3, metalness: 0.1, clearcoat: 0.5, clearcoatRoughness: 0.35 });
  const hubMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1d, roughness: 0.35, metalness: 0.4 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.08 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x101012, roughness: 0.85 });

  const R = 1.75;
  type Reel = { group: THREE.Group; pack: THREE.Mesh; x: number };
  const makeReel = (x: number): Reel => {
    const group = new THREE.Group();
    group.position.set(x, -0.05, 0.25);
    const shape = flangeShape(R);
    const fg = new THREE.ExtrudeGeometry(shape, { depth: 0.025, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.01, bevelSegments: 2, curveSegments: 64 });
    const front = new THREE.Mesh(fg, flangeMat);
    front.position.z = 0.17;
    const back = new THREE.Mesh(fg, flangeMat);
    back.position.z = -0.2;
    front.castShadow = back.castShadow = true;
    const pack = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.34, 96, 1, false), [tapeMat, tapeEdgeMat, tapeEdgeMat]);
    pack.rotation.x = Math.PI / 2;
    pack.castShadow = true;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.4, 48), hubMat);
    hub.rotation.x = Math.PI / 2;
    const spindle = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.6, 24), chrome);
    spindle.rotation.x = Math.PI / 2;
    spindle.position.z = 0.1;
    group.add(back, pack, hub, spindle, front);
    for (let i = 0; i < 3; i++) {
      const k = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.2, 0.08), chrome);
      const a = (i / 3) * Math.PI * 2;
      k.position.set(Math.cos(a) * 0.12, Math.sin(a) * 0.12, 0.38);
      k.rotation.z = a + Math.PI / 2;
      group.add(k);
    }
    const label = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.6, 48),
      new THREE.MeshStandardMaterial({ color: 0xe2b04a, roughness: 0.4, metalness: 0.3 })
    );
    label.position.z = 0.21;
    group.add(label);
    scene.add(group);
    return { group, pack, x };
  };
  const supply = makeReel(-3.05);
  const takeup = makeReel(3.05);

  const block = new THREE.Mesh(
    new THREE.BoxGeometry(2.05, 1.2, 0.36),
    new THREE.MeshStandardMaterial({ color: 0x1c1c20, roughness: 0.35, metalness: 0.5 })
  );
  block.position.set(0, -0.2, 0.18);
  block.castShadow = true;
  scene.add(block);
  for (const x of [-0.62, 0, 0.62]) {
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.36, 32, 1, false, -Math.PI / 2, Math.PI), chrome);
    head.position.set(x, -0.55, 0.42);
    head.rotation.x = Math.PI / 2;
    head.castShadow = true;
    scene.add(head);
    const gap = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.02, 0.37), slotMat);
    gap.position.set(x, -0.72, 0.42);
    scene.add(gap);
  }
  const guides: [number, number, number][] = [[-1.55, -1.05, 0.12], [1.55, -1.05, 0.16], [2.0, -1.0, 0.24]];
  for (const [x, y, r] of guides) {
    const g = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.5, 32), r === 0.24 ? rubber : chrome);
    g.rotation.x = Math.PI / 2;
    g.position.set(x, y, 0.3);
    g.castShadow = true;
    scene.add(g);
  }

  const tapePathMat = new THREE.MeshStandardMaterial({ color: 0x2e1c10, roughness: 0.4, metalness: 0.2, side: THREE.DoubleSide });
  const tapeLines: THREE.Mesh[] = [];
  const segment = (a: THREE.Vector2, b: THREE.Vector2) => {
    const len = a.distanceTo(b);
    const m = new THREE.Mesh(new THREE.BoxGeometry(len, 0.014, 0.3), tapePathMat);
    m.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, 0.25);
    m.rotation.z = Math.atan2(b.y - a.y, b.x - a.x);
    m.castShadow = true;
    scene.add(m);
    tapeLines.push(m);
  };
  const path = () => {
    for (const m of tapeLines) {
      scene.remove(m);
      m.geometry.dispose();
    }
    tapeLines.length = 0;
    const rs = (supply.pack.scale.x as number) || 1;
    const rt = (takeup.pack.scale.x as number) || 1;
    const p = [
      new THREE.Vector2(supply.x - 0.35 * rs, -0.05 - rs * 0.94),
      new THREE.Vector2(-1.6, -1.17),
      new THREE.Vector2(0, -0.73),
      new THREE.Vector2(1.6, -1.21),
      new THREE.Vector2(takeup.x + 0.35 * rt, -0.05 - rt * 0.94),
    ];
    segment(p[0], p[1]);
    segment(p[1], new THREE.Vector2(-0.62, -0.73));
    segment(new THREE.Vector2(-0.62, -0.73), new THREE.Vector2(0.62, -0.73));
    segment(new THREE.Vector2(0.62, -0.73), p[3]);
    segment(p[3], p[4]);
  };

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(30, 20), new THREE.ShadowMaterial({ opacity: 0.4 }));
  ground.position.z = -0.25;
  ground.receiveShadow = true;
  scene.add(ground);

  let width = 0;
  let height = 0;
  const resize = () => {
    const r = canvas.getBoundingClientRect();
    width = Math.max(1, r.width);
    height = Math.max(1, r.height);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    const fitW = (W + 1.2) / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / camera.aspect;
    const fitH = (H + 0.6) / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const d = Math.max(fitW, fitH) * 1.02;
    camera.position.set(0, -d * 0.36, d * 0.94);
    camera.lookAt(0, -0.12, 0);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  };

  let lastFill = -1;
  let shown = false;
  const frame: Deck["frame"] = (dt, s) => {
    if (s.fill !== lastFill) {
      lastFill = s.fill;
      shown = false;
      const rs = 0.62 + 0.92 * (1 - s.fill);
      const rt = 0.62 + 0.92 * s.fill;
      supply.pack.scale.set(rs, 1, rs);
      takeup.pack.scale.set(rt, 1, rt);
      path();
    }
    if (s.speed !== 0 || !shown) {
      const lin = s.speed * dt;
      supply.group.rotation.z += lin / (supply.pack.scale.x * 1);
      takeup.group.rotation.z += lin / (takeup.pack.scale.x * 1);
      rim.intensity = s.mode === "play" ? 7 : 4;
      renderer.render(scene, camera);
      shown = true;
    }
  };

  resize();
  return {
    frame,
    resize,
    dispose: () => {
      renderer.dispose();
      envTex.dispose();
      pmrem.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
      });
    },
  };
}
