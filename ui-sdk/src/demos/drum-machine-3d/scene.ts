// The HM-16 as a 3D object on a DJ table. The scene draws the machine and its
// surroundings, mirrors the console's state (sync), and turns pointer input on
// the 3D controls into actions. It owns no musical state of its own.
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { VOICES, type VoiceId } from "../drum-machine/engine";
import { BANKS, type Bank } from "../drum-machine/patterns";
import {
  ALL_KNOBS,
  AUDITION_KEYS,
  BANK_KEYS,
  BEAT_COLORS,
  BODY_H,
  CLEAR,
  DISPLAY,
  FADER,
  faderX,
  faderZ,
  type KeySpec,
  type KnobSpec,
  PAD,
  PANEL_D,
  PANEL_W,
  padX,
  padZ,
  PLAY,
} from "./layout";
import { foamTexture, oakTexture, silkscreenTexture, spunTexture, vinylTexture, woodTexture } from "./textures";

export type SceneState = {
  steps: Record<VoiceId, string[]>;
  bass: number[];
  knobs: Record<string, number>;
  bank: Bank;
  playing: boolean;
};

export type HoverInfo = { id: string; x: number; y: number; dragging: boolean } | null;

export type SceneActions = {
  pad: (voice: VoiceId, step: number, on: boolean) => void;
  knob: (name: string, value: number) => void;
  note: (step: number, value: number) => void;
  press: (id: string) => void;
  hover: (info: HoverInfo) => void;
};

type Control = {
  id: string;
  kind: "knob" | "pad" | "fader" | "key";
  /** Centre of the control's top, in machine space */
  at: THREE.Vector3;
  size: THREE.Vector2;
  round: boolean;
};

type KnobParts = { spec: KnobSpec; turn: THREE.Group; arc: THREE.ShaderMaterial; value: number; shown: number };
type KeyParts = { spec: KeySpec; mesh: THREE.Mesh; rest: number; press: number; top?: THREE.MeshStandardMaterial; led?: THREE.MeshStandardMaterial; ledLevel: number };

const FOOT = 0.008;
const TOP = FOOT + BODY_H; // panel top height above the table

const ACCENT = new THREE.Color(0xff6a2b);
const CREAM = new THREE.Color(0xf1e4c8);

/** An outline drawn flat on the panel: hover, keyboard focus and the agent's flash. */
function markerMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    uniforms: {
      uColor: { value: new THREE.Color(0xffb27a) },
      uOpacity: { value: 0 },
      uRound: { value: 0 },
      uSize: { value: new THREE.Vector2(0.05, 0.05) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uOpacity; uniform float uRound; uniform vec2 uSize;
      varying vec2 vUv;
      float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
      void main() {
        vec2 p = (vUv - 0.5) * uSize;
        float inset = 0.006;
        float d = uRound > 0.5 ? length(p) - (min(uSize.x, uSize.y) * 0.5 - inset) : box(p, uSize * 0.5 - inset, 0.006);
        float line = 1.0 - smoothstep(0.0009, 0.0022, abs(d));
        float halo = (1.0 - smoothstep(0.0, 0.006, abs(d))) * 0.35;
        gl_FragColor = vec4(uColor * 2.2, (line + halo) * uOpacity);
      }
    `,
  });
}

/** The value arc around a knob: lit from its origin to the current value. */
function arcMaterial(bipolar: boolean) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    uniforms: {
      uFrom: { value: bipolar ? 0 : -135 },
      uTo: { value: -135 },
      uColor: { value: ACCENT.clone() },
    },
    vertexShader: /* glsl */ `
      varying vec2 vP;
      void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform float uFrom; uniform float uTo; uniform vec3 uColor;
      varying vec2 vP;
      void main() {
        float a = degrees(atan(vP.x, vP.y));
        float lo = min(uFrom, uTo), hi = max(uFrom, uTo);
        if (a < -135.0 || a > 135.0) discard;
        bool lit = a >= lo && a <= hi;
        gl_FragColor = lit ? vec4(uColor * 1.6, 1.0) : vec4(0.06, 0.05, 0.045, 0.9);
      }
    `,
  });
}

/** A knurled skirt: a cylinder with ridges pushed into its side. */
function knurledCylinder(r: number, h: number) {
  const g = new THREE.CylinderGeometry(r, r * 1.04, h, 96, 1, false);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const len = Math.hypot(x, z);
    if (len < r * 0.5) continue; // cap centre
    const a = Math.atan2(z, x);
    const k = 1 + 0.045 * Math.cos(a * 48);
    p.setX(i, x * k);
    p.setZ(i, z * k);
  }
  g.computeVertexNormals();
  return g;
}

export class DrumScene {
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private bloom: UnrealBloomPass | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(34, 1, 0.02, 30);
  private controls: OrbitControls;
  private machine = new THREE.Group();
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private pickables: THREE.Object3D[] = [];
  private controlsById = new Map<string, Control>();
  private knobs = new Map<string, KnobParts>();
  private keys = new Map<string, KeyParts>();
  private pads!: THREE.InstancedMesh;
  private padColor!: THREE.InstancedBufferAttribute;
  private padGlow!: THREE.InstancedBufferAttribute;
  private padPress = new Float32Array(128);
  private padOn = new Uint8Array(128);
  private faders: { cap: THREE.Group; fill: THREE.Mesh; value: number; shown: number }[] = [];
  private displayCanvas = document.createElement("canvas");
  private displayTexture: THREE.CanvasTexture;
  private displayDirty = true;
  private platters: THREE.Object3D[] = [];
  private cones: THREE.Object3D[] = [];
  private kickPulse = 0;
  private hoverMarker: THREE.Mesh;
  private focusMarker: THREE.Mesh;
  private flashes: { mesh: THREE.Mesh; t: number }[] = [];
  private state: SceneState | null = null;
  private playhead = -1;
  private analyser: AnalyserNode | null = null;
  private freq = new Uint8Array(1024);
  private raf = 0;
  private last = performance.now();
  private visible = true;
  private disposed = false;
  private hoverId: string | null = null;
  private focusId: string | null = null;
  private drag: { id: string; kind: "knob" | "fader"; y: number; start: number } | null = null;
  private paint: { on: boolean; last: number } | null = null;
  private pendingHover: { x: number; y: number } | null = null;
  private observer: ResizeObserver;
  private io: IntersectionObserver;
  private small: boolean;
  private defaultView = { pos: new THREE.Vector3(), target: new THREE.Vector3(0, TOP, 0.06) };

  constructor(
    private host: HTMLElement,
    private actions: SceneActions,
  ) {
    this.small = window.matchMedia("(max-width: 700px)").matches;
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.92;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.className = "dm3-canvas";
    host.appendChild(renderer.domElement);
    this.renderer = renderer;

    const pmrem = new THREE.PMREMGenerator(renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.32;
    pmrem.dispose();
    this.scene.background = new THREE.Color(0x0d0b0a);
    this.scene.fog = new THREE.Fog(0x0d0b0a, 4.5, 9);

    this.controls = new OrbitControls(this.camera, renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 0.45;
    this.controls.maxDistance = 3.4;
    this.controls.minPolarAngle = 0.12;
    this.controls.maxPolarAngle = 1.38; // never under the table top
    this.controls.minAzimuthAngle = -1.25;
    this.controls.maxAzimuthAngle = 1.25;
    this.controls.rotateSpeed = 0.7;
    this.controls.zoomSpeed = 0.9;
    this.controls.panSpeed = 0.6;
    this.controls.screenSpacePanning = true;

    this.displayCanvas.width = 1024;
    this.displayCanvas.height = Math.round((1024 * DISPLAY.d) / DISPLAY.w);
    this.displayTexture = new THREE.CanvasTexture(this.displayCanvas);
    this.displayTexture.colorSpace = THREE.SRGBColorSpace;

    this.buildRoom();
    this.buildMachine();

    this.hoverMarker = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), markerMaterial());
    this.focusMarker = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), markerMaterial());
    (this.focusMarker.material as THREE.ShaderMaterial).uniforms.uColor.value.set(0xfff1d6);
    for (const m of [this.hoverMarker, this.focusMarker]) {
      m.rotation.x = -Math.PI / 2;
      m.renderOrder = 10;
      m.visible = false;
      this.machine.add(m);
    }

    this.composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { samples: 4, type: THREE.HalfFloatType }));
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    if (!this.small) {
      this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.45, 0.82);
      this.composer.addPass(this.bloom);
    }
    this.composer.addPass(new OutputPass());

    const el = renderer.domElement;
    el.addEventListener("pointerdown", this.onDown, { capture: true });
    el.addEventListener("pointermove", this.onMove);
    el.addEventListener("pointerup", this.onUp);
    el.addEventListener("pointercancel", this.onUp);
    el.addEventListener("pointerleave", this.onLeave);
    document.addEventListener("visibilitychange", this.onVisibility);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    this.io = new IntersectionObserver(([entry]) => {
      this.visible = entry.isIntersecting;
      this.kick();
    });
    this.io.observe(host);
    this.resize(true);
    this.kick();
  }

  // ---------------------------------------------------------------- building

  private std(params: THREE.MeshStandardMaterialParameters) {
    return new THREE.MeshStandardMaterial(params);
  }

  private buildRoom() {
    const s = this.scene;
    // Table: oak top on black steel legs
    const oak = oakTexture();
    oak.repeat.set(1.6, 1);
    const top = new THREE.Mesh(new RoundedBoxGeometry(3.6, 0.06, 1.6, 3, 0.012), this.std({ map: oak, roughness: 0.48, metalness: 0.02, color: 0xd8c0a8 }));
    top.position.y = -0.03;
    top.receiveShadow = true;
    s.add(top);
    const steel = this.std({ color: 0x141312, roughness: 0.4, metalness: 0.85 });
    for (const [x, z] of [[-1.7, -0.7], [1.7, -0.7], [-1.7, 0.7], [1.7, 0.7]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.75, 0.05), steel);
      leg.position.set(x, -0.435, z);
      leg.castShadow = true;
      s.add(leg);
    }
    // Floor and back wall
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 10), this.std({ color: 0x1a1613, roughness: 0.85 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.81;
    floor.receiveShadow = true;
    s.add(floor);
    const foam = foamTexture();
    foam.repeat.set(10, 3);
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(12, 4), this.std({ map: foam, color: 0x6a5a4c, roughness: 0.95 }));
    wall.position.set(0, 1.0, -1.25);
    wall.receiveShadow = true;
    s.add(wall);
    // A neon strip on the wall, in the console's colour
    const neon = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.018, 0.018), this.std({ color: 0x000000, emissive: ACCENT, emissiveIntensity: 3.2 }));
    neon.position.set(0, 0.62, -1.22);
    s.add(neon);
    const wash = new THREE.PointLight(0xff6a2b, 2.2, 3.2, 1.6);
    wash.position.set(0, 0.6, -1.0);
    s.add(wash);

    // Light: a warm desk lamp doing the work, a cool fill, a hint of hemisphere
    s.add(new THREE.HemisphereLight(0xffe7cc, 0x1a120c, 0.22));
    const fill = new THREE.DirectionalLight(0xbfd2ff, 0.35);
    fill.position.set(-2, 2.5, 2.5);
    s.add(fill);
    const key = new THREE.DirectionalLight(0xffe2c2, 0.8);
    key.position.set(1.2, 2.6, 1.6);
    key.castShadow = true;
    key.shadow.mapSize.set(this.small ? 1024 : 2048, this.small ? 1024 : 2048);
    key.shadow.camera.left = -1.9;
    key.shadow.camera.right = 1.9;
    key.shadow.camera.top = 1.2;
    key.shadow.camera.bottom = -1.2;
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 6;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.01;
    key.shadow.radius = 4;
    s.add(key);

    this.buildLamp();
    this.buildTurntable(-1.05, 0.05, 0.18, "#d84a2a", "NIGHT SHIFT");
    this.buildTurntable(1.05, 0.05, -0.18, "#e8c35a", "AFTER HOURS");
    this.buildSpeaker(-1.55, -0.45, 0.45);
    this.buildSpeaker(1.55, -0.45, -0.45);
    this.buildSleeves();
  }

  private buildLamp() {
    const black = this.std({ color: 0x1d1c1b, roughness: 0.38, metalness: 0.7 });
    const lamp = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.02, 48), black);
    base.position.y = 0.01;
    const arm1 = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.62, 16), black);
    arm1.position.set(0, 0.31, 0);
    arm1.rotation.z = 0.25;
    const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.018, 24, 16), black);
    elbow.position.set(-0.077, 0.61, 0);
    const arm2 = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.5, 16), black);
    arm2.position.set(0.12, 0.72, 0.1);
    arm2.rotation.set(0.45, 0, -1.2);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.14, 48, 1, true), this.std({ color: 0x2a3a32, roughness: 0.45, metalness: 0.5, side: THREE.DoubleSide }));
    shade.position.set(0.33, 0.76, 0.2);
    shade.rotation.set(0.35, 0, 0.75);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.03, 24, 16), this.std({ color: 0x000000, emissive: 0xffd9a8, emissiveIntensity: 6 }));
    bulb.position.set(0.3, 0.72, 0.18);
    for (const m of [base, arm1, elbow, arm2, shade]) m.castShadow = true;
    lamp.add(base, arm1, elbow, arm2, shade, bulb);
    lamp.position.set(-0.5, 0, -0.72);
    lamp.rotation.y = -0.95;
    this.scene.add(lamp);

    const spot = new THREE.SpotLight(0xffd6a0, 3.6, 4, 0.95, 0.95, 1.4);
    bulb.getWorldPosition(spot.position);
    lamp.updateMatrixWorld(true);
    bulb.getWorldPosition(spot.position);
    spot.target.position.set(0.05, 0, 0.12);
    spot.castShadow = true;
    spot.shadow.mapSize.set(this.small ? 1024 : 2048, this.small ? 1024 : 2048);
    spot.shadow.bias = -0.0003;
    spot.shadow.normalBias = 0.008;
    spot.shadow.radius = 6;
    this.scene.add(spot, spot.target);
  }

  private buildTurntable(x: number, z: number, rot: number, label: string, title: string) {
    const tt = new THREE.Group();
    const plinth = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.07, 0.4, 3, 0.012), this.std({ color: 0x1b1a19, roughness: 0.35, metalness: 0.55 }));
    plinth.position.y = 0.035;
    const alu = this.std({ color: 0xb9b6b0, roughness: 0.42, metalness: 0.85 });
    const platter = new THREE.Group();
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.165, 0.014, 96), alu);
    const vinylTop = this.std({ map: vinylTexture(label, title), roughness: 0.32, metalness: 0.1 });
    const vinylSide = this.std({ color: 0x0a0a0a, roughness: 0.4 });
    const vinyl = new THREE.Mesh(new THREE.CylinderGeometry(0.152, 0.152, 0.003, 96), [vinylSide, vinylTop, vinylSide]);
    vinyl.position.y = 0.0085;
    const spindle = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.02, 12), alu);
    spindle.position.y = 0.012;
    platter.add(rim, vinyl, spindle);
    platter.position.set(-0.05, 0.077, 0);
    this.platters.push(platter);
    // Tone arm
    const armBase = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.03, 32), alu);
    armBase.position.set(0.17, 0.085, -0.12);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.25, 12), alu);
    arm.position.set(0.12, 0.1, 0.0);
    arm.rotation.set(Math.PI / 2, 0, 0.42);
    const shell = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.008, 0.04), this.std({ color: 0x111111, roughness: 0.4 }));
    shell.position.set(0.07, 0.093, 0.11);
    shell.rotation.y = 0.42;
    // Pitch slider and start button
    const pitch = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.006, 0.1), this.std({ color: 0x0a0a0a, roughness: 0.6 }));
    pitch.position.set(0.2, 0.072, 0.1);
    const start = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.008, 32), alu);
    start.position.set(-0.2, 0.074, 0.15);
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.004, 12, 8), this.std({ color: 0x000000, emissive: 0xff3b1f, emissiveIntensity: 4 }));
    led.position.set(-0.2, 0.075, -0.16);
    for (const m of [plinth, rim, armBase, arm, shell, start]) m.castShadow = true;
    plinth.receiveShadow = true;
    tt.add(plinth, platter, armBase, arm, shell, pitch, start, led);
    tt.position.set(x, 0, z);
    tt.rotation.y = rot;
    this.scene.add(tt);
  }

  private buildSpeaker(x: number, z: number, rot: number) {
    const spk = new THREE.Group();
    const wood = woodTexture(5, "#3a2416", "#1a0e07");
    const body = new THREE.Mesh(new RoundedBoxGeometry(0.3, 0.46, 0.3, 3, 0.015), this.std({ map: wood, roughness: 0.55 }));
    body.position.y = 0.23;
    body.castShadow = true;
    const baffle = new THREE.Mesh(new THREE.PlaneGeometry(0.27, 0.43), this.std({ color: 0x121110, roughness: 0.8 }));
    baffle.position.set(0, 0.23, 0.151);
    const rubber = this.std({ color: 0x0c0c0c, roughness: 0.75 });
    const surround = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.012, 16, 64), rubber);
    surround.position.set(0, 0.16, 0.152);
    const cone = new THREE.Group();
    const paper = new THREE.Mesh(new THREE.ConeGeometry(0.092, 0.04, 64, 1, true), this.std({ color: 0x1a1918, roughness: 0.9, side: THREE.DoubleSide }));
    paper.rotation.x = -Math.PI / 2;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.03, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), this.std({ color: 0x222120, roughness: 0.4, metalness: 0.3 }));
    cap.rotation.x = Math.PI / 2;
    cap.position.z = -0.005;
    cone.add(paper, cap);
    cone.position.set(0, 0.16, 0.13);
    this.cones.push(cone);
    const tweeter = new THREE.Mesh(new THREE.SphereGeometry(0.022, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), this.std({ color: 0xb8b4ae, roughness: 0.2, metalness: 0.9 }));
    tweeter.rotation.x = Math.PI / 2;
    tweeter.position.set(0, 0.35, 0.152);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.006, 12, 48), rubber);
    ring.position.set(0, 0.35, 0.152);
    spk.add(body, baffle, surround, cone, tweeter, ring);
    spk.position.set(x, 0, z);
    spk.rotation.y = rot;
    this.scene.add(spk);
  }

  private buildSleeves() {
    const colors = [0x2c4a6e, 0xd9b45a, 0x8c2f24, 0x1d1c1a];
    colors.forEach((c, i) => {
      const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.31, 0.004), this.std({ color: c, roughness: 0.7 }));
      sleeve.position.set(-0.72 + i * 0.012, 0.155, -0.62 + i * 0.02);
      sleeve.rotation.set(-0.12 - i * 0.03, 0.35, 0);
      sleeve.castShadow = true;
      this.scene.add(sleeve);
    });
  }

  private register(c: Control, ...meshes: THREE.Object3D[]) {
    this.controlsById.set(c.id, c);
    for (const m of meshes) {
      m.userData.ctl = c.id;
      this.pickables.push(m);
    }
  }

  private buildMachine() {
    const m = this.machine;
    this.scene.add(m);
    const W = PANEL_W;
    const D = PANEL_D;

    // Body and top panel
    const graphite = this.std({ color: 0x1f1d1b, roughness: 0.42, metalness: 0.6 });
    const body = new THREE.Mesh(new RoundedBoxGeometry(W, BODY_H, D, 3, 0.008), graphite);
    body.position.y = FOOT + BODY_H / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    m.add(body);
    const panelMat = this.std({ map: silkscreenTexture("#ff6a2b"), roughness: 0.52, metalness: 0.55 });
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.006, D - 0.006), panelMat);
    panel.rotation.x = -Math.PI / 2;
    panel.position.y = TOP + 0.0005;
    panel.receiveShadow = true;
    m.add(panel);

    // Walnut cheeks
    const walnut = this.std({ map: woodTexture(9), roughness: 0.5, metalness: 0.02, color: 0xffffff });
    for (const side of [-1, 1]) {
      const cheek = new THREE.Mesh(new RoundedBoxGeometry(0.05, BODY_H + 0.034, D + 0.024, 4, 0.012), walnut);
      cheek.position.set(side * (W / 2 + 0.025), FOOT + (BODY_H + 0.034) / 2 - 0.004, 0);
      cheek.castShadow = true;
      cheek.receiveShadow = true;
      m.add(cheek);
    }
    // Rubber feet
    const rubber = this.std({ color: 0x0a0a0a, roughness: 0.9 });
    for (const [x, z] of [[-0.45, -0.35], [0.45, -0.35], [-0.45, 0.35], [0.45, 0.35]]) {
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, FOOT, 24), rubber);
      foot.position.set(x, FOOT / 2, z);
      m.add(foot);
    }
    // Screws
    const screwMat = this.std({ color: 0xbab6af, roughness: 0.3, metalness: 0.95 });
    const slotMat = this.std({ color: 0x111111, roughness: 0.6 });
    for (const [x, z] of [[-0.485, -0.385], [0.485, -0.385], [-0.485, 0.385], [0.485, 0.385]]) {
      const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.002, 24), screwMat);
      screw.position.set(x, TOP + 0.001, z);
      const slot = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.0008, 0.0012), slotMat);
      slot.position.set(x, TOP + 0.0021, z);
      slot.rotation.y = 0.6;
      m.add(screw, slot);
    }

    this.buildDisplay();
    for (const k of ALL_KNOBS) this.buildKnob(k);
    this.buildKey(PLAY, 0x3a3734, "START");
    BANK_KEYS.forEach((k) => this.buildKey(k, 0x2f2c29, k.label));
    this.buildKey(CLEAR, 0x2f2c29, CLEAR.label);
    AUDITION_KEYS.forEach((k) => this.buildKey(k, 0x34312d));
    this.buildPads();
    this.buildFaders();
    // The agent lamp, top right
    const lamp = this.keyLed(0.392, -0.368, 0.004);
    this.keys.set("agent-lamp", { spec: { id: "agent-lamp", x: 0, z: 0, w: 0, d: 0, h: 0 }, mesh: lamp.mesh, rest: 0, press: 0, led: lamp.mat, ledLevel: 0 });
  }

  private keyLed(x: number, z: number, r: number) {
    const mat = this.std({ color: 0x2a1208, emissive: ACCENT, emissiveIntensity: 0, roughness: 0.3 });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat);
    mesh.position.set(x, TOP, z);
    this.machine.add(mesh);
    return { mesh, mat };
  }

  private buildDisplay() {
    const { x, z, w, d } = DISPLAY;
    // Recessed black well with a dark frame
    const frame = new THREE.Mesh(new RoundedBoxGeometry(w + 0.016, 0.006, d + 0.016, 2, 0.003), this.std({ color: 0x0b0a09, roughness: 0.6, metalness: 0.3 }));
    frame.position.set(x, TOP + 0.002, z);
    this.machine.add(frame);
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      this.std({ color: 0x050404, emissive: 0xffffff, emissiveMap: this.displayTexture, emissiveIntensity: 1.1, roughness: 0.9, metalness: 0 }),
    );
    screen.rotation.x = -Math.PI / 2;
    screen.position.set(x, TOP + 0.0052, z);
    this.machine.add(screen);
    const glass = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.05, roughness: 0.05, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 0.9 }),
    );
    glass.rotation.x = -Math.PI / 2;
    glass.position.set(x, TOP + 0.0058, z);
    this.machine.add(glass);
  }

  private buildKnob(spec: KnobSpec) {
    const { x, z, r } = spec;
    const h = Math.max(0.012, r * 0.85);
    const group = new THREE.Group();
    group.position.set(x, TOP, z);
    const turn = new THREE.Group();
    const skirt = new THREE.Mesh(knurledCylinder(r, h), this.std({ color: 0x1a1816, roughness: 0.5, metalness: 0.45 }));
    skirt.position.y = h / 2;
    skirt.castShadow = true;
    const spun = spunTexture();
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 0.8, r * 0.84, 0.003, 64),
      [this.std({ color: 0x5d5853, roughness: 0.38, metalness: 0.85 }), this.std({ map: spun, color: 0x8f8880, roughness: 0.4, metalness: 0.9 }), this.std({ color: 0x5d5853 })],
    );
    cap.position.y = h + 0.0015;
    const pointer = new THREE.Mesh(
      new THREE.BoxGeometry(Math.max(0.0018, r * 0.12), 0.0012, r * 0.62),
      this.std({ color: 0xf6ecd6, emissive: CREAM, emissiveIntensity: 0.35, roughness: 0.4 }),
    );
    pointer.position.set(0, h + 0.0032, -r * 0.42);
    turn.add(skirt, cap, pointer);
    group.add(turn);
    // Value arc on the panel
    const arc = arcMaterial(Boolean(spec.bipolar));
    const ring = new THREE.Mesh(new THREE.RingGeometry(r * 1.13, r * 1.26, 96), arc);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.0008;
    group.add(ring);
    // A generous invisible grip, so small knobs are easy to catch
    const proxy = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.5, r * 1.5, h * 1.4, 16), new THREE.MeshBasicMaterial());
    proxy.visible = false;
    proxy.position.y = h / 2;
    group.add(proxy);
    this.machine.add(group);
    const id = `knob:${spec.name}`;
    this.register({ id, kind: "knob", at: new THREE.Vector3(x, TOP + h, z), size: new THREE.Vector2(r * 3, r * 3), round: true }, skirt, cap, proxy);
    this.knobs.set(spec.name, { spec, turn, arc, value: spec.min, shown: spec.min });
  }

  private keyLabel(text: string, w: number, d: number, dark = false) {
    const c = document.createElement("canvas");
    const scale = 2400;
    c.width = Math.max(32, Math.round(w * scale));
    c.height = Math.max(32, Math.round(d * scale));
    const g = c.getContext("2d")!;
    g.clearRect(0, 0, c.width, c.height);
    g.fillStyle = dark ? "#1a120b" : "#eadfca";
    const size = Math.min(c.height * 0.42, (c.width / Math.max(text.length, 1)) * 1.25);
    g.font = `700 ${size}px "Inter", Arial, sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${size * 0.14}px`;
    g.fillText(text, c.width / 2, c.height / 2);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return { canvas: c, texture: t };
  }

  private buildKey(spec: KeySpec, color: number, label?: string) {
    const mat = this.std({ color, roughness: 0.42, metalness: 0.35, emissive: ACCENT, emissiveIntensity: 0 });
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(spec.w, spec.h, spec.d, 3, Math.min(spec.w, spec.d, spec.h) * 0.35), mat);
    const rest = TOP + spec.h / 2 + 0.001;
    mesh.position.set(spec.x, rest, spec.z);
    mesh.castShadow = true;
    this.machine.add(mesh);
    const parts: KeyParts = { spec, mesh, rest, press: 0, top: mat, ledLevel: 0 };
    if (label) {
      const lab = this.keyLabel(label, spec.w, spec.d);
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(spec.w * 0.92, spec.d * 0.85), new THREE.MeshStandardMaterial({ map: lab.texture, transparent: true, roughness: 0.6 }));
      plane.rotation.x = -Math.PI / 2;
      plane.position.y = spec.h / 2 + 0.0003;
      plane.userData.labelCanvas = lab.canvas;
      mesh.add(plane);
      if (spec.id === "play") {
        plane.scale.x = 0.6;
        plane.position.x = 0.012;
        mesh.userData.label = plane;
      }
    }
    if (spec.id === "play" || spec.id.startsWith("audition:")) {
      const r = spec.id === "play" ? 0.004 : 0.0028;
      const led = new THREE.Mesh(
        new THREE.SphereGeometry(r, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2),
        this.std({ color: 0x2a1208, emissive: ACCENT, emissiveIntensity: 0, roughness: 0.3 }),
      );
      led.position.set(spec.id === "play" ? spec.w / 2 - 0.014 : 0, spec.h / 2, spec.id === "play" ? 0 : 0);
      mesh.add(led);
      parts.led = led.material as THREE.MeshStandardMaterial;
      if (spec.id === "play") {
        const tri = new THREE.Shape();
        tri.moveTo(0, -0.008);
        tri.lineTo(0.013, 0);
        tri.lineTo(0, 0.008);
        tri.closePath();
        const icon = new THREE.Mesh(new THREE.ShapeGeometry(tri), this.std({ color: 0xf1e6d0, roughness: 0.5 }));
        icon.rotation.x = -Math.PI / 2;
        icon.position.set(-spec.w / 2 + 0.018, spec.h / 2 + 0.0004, 0);
        mesh.add(icon);
      }
    }
    this.keys.set(spec.id, parts);
    this.register({ id: spec.id, kind: "key", at: new THREE.Vector3(spec.x, TOP + spec.h, spec.z), size: new THREE.Vector2(spec.w + 0.012, spec.d + 0.012), round: false }, mesh);
  }

  private buildPads() {
    const geo = new RoundedBoxGeometry(PAD.w, PAD.h, PAD.d, 3, 0.0032);
    const color = new Float32Array(128 * 3);
    const glow = new Float32Array(128);
    for (let r = 0; r < 8; r++) {
      for (let s = 0; s < 16; s++) {
        const c = new THREE.Color(BEAT_COLORS[Math.floor(s / 4)]);
        c.toArray(color, (r * 16 + s) * 3);
      }
    }
    this.padColor = new THREE.InstancedBufferAttribute(color, 3);
    this.padGlow = new THREE.InstancedBufferAttribute(glow, 1);
    this.padGlow.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("aColor", this.padColor);
    geo.setAttribute("aGlow", this.padGlow);
    const mat = this.std({ color: 0xffffff, roughness: 0.42, metalness: 0.0 });
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nattribute vec3 aColor;\nattribute float aGlow;\nvarying vec3 vPadColor;\nvarying float vPadGlow;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvPadColor = aColor;\nvPadGlow = aGlow;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vPadColor;\nvarying float vPadGlow;")
        .replace(
          "#include <color_fragment>",
          "#include <color_fragment>\ndiffuseColor.rgb *= mix(vPadColor * 0.05 + 0.014, vPadColor * 0.7, clamp(vPadGlow, 0.0, 1.0));",
        )
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vPadColor * vPadGlow * 0.5;");
    };
    this.pads = new THREE.InstancedMesh(geo, mat, 128);
    this.pads.castShadow = true;
    this.pads.receiveShadow = true;
    this.machine.add(this.pads);
    VOICES.forEach((v, r) => {
      for (let s = 0; s < 16; s++) {
        const id = `pad:${v.id}:${s + 1}`;
        this.controlsById.set(id, { id, kind: "pad", at: new THREE.Vector3(padX(s), TOP + PAD.h, padZ(r)), size: new THREE.Vector2(PAD.w + 0.01, PAD.d + 0.01), round: false });
      }
    });
    this.pads.userData.ctl = "pads";
    this.pickables.push(this.pads);
    this.layoutPads();
  }

  private layoutPads() {
    const m = new THREE.Matrix4();
    for (let r = 0; r < 8; r++) {
      for (let s = 0; s < 16; s++) {
        const i = r * 16 + s;
        m.makeTranslation(padX(s), TOP + PAD.h / 2 + 0.001 - this.padPress[i] * 0.0045, padZ(r));
        this.pads.setMatrixAt(i, m);
      }
    }
    this.pads.instanceMatrix.needsUpdate = true;
  }

  private buildFaders() {
    const capMat = this.std({ color: 0x2b2825, roughness: 0.4, metalness: 0.55 });
    const lineMat = this.std({ color: 0xf6ecd6, emissive: CREAM, emissiveIntensity: 0.4 });
    const slotMat = this.std({ color: 0x050404, roughness: 0.8 });
    const len = FADER.slotFront - FADER.slotBack;
    for (let s = 0; s < 16; s++) {
      const x = faderX(s);
      const slot = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.0012, len + 0.006), slotMat);
      slot.position.set(x, TOP + 0.0004, (FADER.slotFront + FADER.slotBack) / 2);
      const fill = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.0014, 1), this.std({ color: 0x000000, emissive: ACCENT, emissiveIntensity: 1.6 }));
      fill.position.set(x, TOP + 0.0009, FADER.slotFront);
      fill.visible = false;
      const cap = new THREE.Group();
      const body = new THREE.Mesh(new RoundedBoxGeometry(FADER.capW, FADER.capH, FADER.capD, 3, 0.0026), capMat);
      body.position.y = FADER.capH / 2;
      body.castShadow = true;
      const line = new THREE.Mesh(new THREE.BoxGeometry(FADER.capW * 0.6, 0.0006, 0.0018), lineMat);
      line.position.y = FADER.capH + 0.0002;
      const proxy = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.024), new THREE.MeshBasicMaterial());
      proxy.visible = false;
      proxy.position.y = 0.01;
      cap.add(body, line, proxy);
      cap.position.set(x, TOP + 0.0006, faderZ(0));
      this.machine.add(slot, fill, cap);
      const id = `note:${s + 1}`;
      this.register({ id, kind: "fader", at: new THREE.Vector3(x, TOP + FADER.capH, faderZ(0)), size: new THREE.Vector2(0.034, 0.022), round: false }, body, proxy);
      this.faders.push({ cap, fill, value: 0, shown: 0 });
    }
  }

  // ---------------------------------------------------------------- state in

  sync(state: SceneState) {
    const prev = this.state;
    this.state = state;
    VOICES.forEach((v, r) => {
      const on = state.steps[v.id];
      for (let s = 0; s < 16; s++) {
        const i = r * 16 + s;
        const next = on.includes(String(s + 1)) ? 1 : 0;
        if (prev && next !== this.padOn[i]) this.padPress[i] = 1;
        this.padOn[i] = next;
      }
    });
    state.bass.forEach((n, i) => (this.faders[i].value = n));
    for (const [name, k] of this.knobs) {
      const v = state.knobs[name];
      if (typeof v === "number") k.value = v;
    }
    // Bank keys: the chosen one latches down and lights
    for (const b of BANKS) {
      const key = this.keys.get(`bank:${b}`)!;
      key.top!.emissiveIntensity = b === state.bank ? 0.55 : 0;
      key.top!.color.set(b === state.bank ? 0xff6a2b : 0x2f2c29);
    }
    const play = this.keys.get("play")!;
    if (!prev || prev.playing !== state.playing) {
      const plane = play.mesh.userData.label as THREE.Mesh | undefined;
      if (plane) {
        const c = plane.userData.labelCanvas as HTMLCanvasElement;
        const g = c.getContext("2d")!;
        g.clearRect(0, 0, c.width, c.height);
        const size = c.height * 0.4;
        g.font = `700 ${size}px "Inter", Arial, sans-serif`;
        g.fillStyle = "#eadfca";
        g.textAlign = "center";
        g.textBaseline = "middle";
        (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${size * 0.2}px`;
        g.fillText(state.playing ? "STOP" : "START", c.width / 2, c.height / 2);
        ((plane.material as THREE.MeshStandardMaterial).map as THREE.Texture).needsUpdate = true;
      }
    }
    this.displayDirty = true;
    this.kick();
  }

  setAnalyser(a: AnalyserNode | null) {
    this.analyser = a;
  }

  setPlayhead(step: number) {
    this.playhead = step;
    this.displayDirty = true;
    this.kick();
  }

  hit(voice: VoiceId) {
    const key = this.keys.get(`audition:${voice}`);
    if (key) key.ledLevel = 1;
    if (voice === "kick") this.kickPulse = 1;
  }

  setAgentLive(on: boolean) {
    const lamp = this.keys.get("agent-lamp");
    if (lamp) lamp.ledLevel = on ? 1 : 0;
    this.kick();
  }

  setFocus(id: string | null) {
    this.focusId = id;
    this.placeMarker(this.focusMarker, id);
    this.kick();
  }

  /** The agent moved this control: a bright outline that fades. */
  flash(id: string) {
    const c = this.controlsById.get(id);
    if (!c) return;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), markerMaterial());
    mesh.rotation.x = -Math.PI / 2;
    mesh.renderOrder = 11;
    this.machine.add(mesh);
    this.placeMarker(mesh, id);
    this.flashes.push({ mesh, t: 0 });
    if (c.kind === "key") {
      const key = this.keys.get(id);
      if (key) key.press = 1;
    }
    if (c.kind === "pad") {
      const [, voice, step] = id.split(":");
      const r = VOICES.findIndex((v) => v.id === voice);
      this.padPress[r * 16 + Number(step) - 1] = 1;
    }
    this.kick();
  }

  /** Where a control appears on screen, for tooltips. */
  screenOf(id: string) {
    const c = this.controlsById.get(id);
    if (!c) return null;
    const v = this.controlPosition(c).clone();
    this.machine.localToWorld(v);
    v.project(this.camera);
    const rect = this.renderer.domElement.getBoundingClientRect();
    return { x: ((v.x + 1) / 2) * rect.width, y: ((1 - v.y) / 2) * rect.height };
  }

  resetView() {
    this.camera.position.copy(this.defaultView.pos);
    this.controls.target.copy(this.defaultView.target);
    this.controls.update();
    this.kick();
  }

  // ---------------------------------------------------------------- input

  private controlPosition(c: Control) {
    if (c.kind === "fader") {
      const s = Number(c.id.split(":")[1]) - 1;
      c.at.z = faderZ(this.faders[s].shown);
    }
    return c.at;
  }

  private placeMarker(mesh: THREE.Mesh, id: string | null) {
    const c = id ? this.controlsById.get(id) : undefined;
    if (!c) {
      mesh.visible = false;
      return;
    }
    const at = this.controlPosition(c);
    const mat = mesh.material as THREE.ShaderMaterial;
    const pad = 0.008;
    const sx = c.size.x + pad;
    const sz = c.size.y + pad;
    mesh.scale.set(sx, sz, 1);
    mat.uniforms.uSize.value.set(sx, sz);
    mat.uniforms.uRound.value = c.round ? 1 : 0;
    mesh.position.set(at.x, TOP + 0.0015, at.z);
    mesh.visible = true;
    mat.uniforms.uOpacity.value = mesh === this.hoverMarker ? 0.55 : 1;
  }

  private pick(clientX: number, clientY: number): string | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.pickables, false);
    for (const h of hits) {
      if (h.object === this.pads && h.instanceId !== undefined) {
        const r = Math.floor(h.instanceId / 16);
        return `pad:${VOICES[r].id}:${(h.instanceId % 16) + 1}`;
      }
      const id = h.object.userData.ctl as string | undefined;
      if (id) return id;
    }
    return null;
  }

  private onDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const id = this.pick(e.clientX, e.clientY);
    if (!id || !this.state) return;
    // A control takes the gesture: the camera stays put.
    e.stopImmediatePropagation();
    e.preventDefault();
    this.renderer.domElement.setPointerCapture(e.pointerId);
    const c = this.controlsById.get(id)!;
    if (c.kind === "knob") {
      const name = id.slice(5);
      this.drag = { id, kind: "knob", y: e.clientY, start: this.state.knobs[name] };
    } else if (c.kind === "fader") {
      const s = Number(id.split(":")[1]) - 1;
      this.drag = { id, kind: "fader", y: e.clientY, start: this.state.bass[s] };
    } else if (c.kind === "pad") {
      const [, voice, step] = id.split(":");
      const on = !this.state.steps[voice as VoiceId].includes(step);
      this.actions.pad(voice as VoiceId, Number(step), on);
      this.paint = { on, last: VOICES.findIndex((v) => v.id === voice) * 16 + Number(step) - 1 };
    } else {
      const key = this.keys.get(id);
      if (key) key.press = 1;
      this.actions.press(id);
    }
    this.setHover(id, e.clientX, e.clientY, true);
    this.renderer.domElement.style.cursor = c.kind === "knob" || c.kind === "fader" ? "ns-resize" : "pointer";
  };

  private onMove = (e: PointerEvent) => {
    if (this.drag && this.state) {
      const d = this.drag;
      if (d.kind === "knob") {
        const name = d.id.slice(5);
        const spec = this.knobs.get(name)!.spec;
        const travel = e.shiftKey ? 900 : 240;
        let v = d.start + ((d.y - e.clientY) / travel) * (spec.max - spec.min);
        v = Math.round(Math.min(spec.max, Math.max(spec.min, v)) / spec.step) * spec.step;
        if (v !== this.state.knobs[name]) this.actions.knob(name, v);
      } else {
        const s = Number(d.id.split(":")[1]) - 1;
        const v = Math.round(Math.min(13, Math.max(0, d.start + (d.y - e.clientY) / 12)));
        if (v !== this.state.bass[s]) this.actions.note(s + 1, v);
      }
      this.setHover(d.id, e.clientX, e.clientY, true);
      return;
    }
    if (this.paint && this.state) {
      const id = this.pick(e.clientX, e.clientY);
      if (id?.startsWith("pad:")) {
        const [, voice, step] = id.split(":");
        const i = VOICES.findIndex((v) => v.id === voice) * 16 + Number(step) - 1;
        if (i !== this.paint.last) {
          this.paint.last = i;
          const on = this.state.steps[voice as VoiceId].includes(step);
          if (on !== this.paint.on) this.actions.pad(voice as VoiceId, Number(step), this.paint.on);
        }
      }
      return;
    }
    if (e.pointerType === "mouse" && e.buttons === 0) {
      this.pendingHover = { x: e.clientX, y: e.clientY };
      this.kick();
    }
  };

  private onUp = (e: PointerEvent) => {
    const wasControl = Boolean(this.drag || this.paint);
    this.drag = null;
    this.paint = null;
    if (wasControl) {
      if (this.renderer.domElement.hasPointerCapture(e.pointerId)) this.renderer.domElement.releasePointerCapture(e.pointerId);
      if (e.pointerType === "mouse") {
        this.pendingHover = { x: e.clientX, y: e.clientY };
      } else {
        this.setHover(null, 0, 0, false);
      }
      this.kick();
    }
  };

  private onLeave = () => {
    if (this.drag || this.paint) return;
    this.setHover(null, 0, 0, false);
  };

  private setHover(id: string | null, x: number, y: number, dragging: boolean) {
    if (id !== this.hoverId) {
      this.hoverId = id;
      this.placeMarker(this.hoverMarker, id);
    }
    if (!dragging) {
      const c = id ? this.controlsById.get(id) : undefined;
      this.renderer.domElement.style.cursor = !c ? "" : c.kind === "knob" || c.kind === "fader" ? "ns-resize" : "pointer";
    }
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.actions.hover(id ? { id, x: x - rect.left, y: y - rect.top, dragging } : null);
    this.kick();
  }

  private onVisibility = () => this.kick();

  // ---------------------------------------------------------------- frame

  private resize(first = false) {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    if (this.bloom) this.bloom.resolution.set(w / 2, h / 2);
    this.camera.aspect = w / h;
    // Fit the machine: narrow screens step back and look down more.
    const portrait = w / h < 1;
    this.camera.fov = portrait ? 42 : 34;
    this.camera.updateProjectionMatrix();
    const vfov = (this.camera.fov * Math.PI) / 180;
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * this.camera.aspect);
    const span = portrait ? 1.1 : 1.85;
    const dist = Math.max((span / 2) / Math.tan(hfov / 2), 0.95 / 2 / Math.tan(vfov / 2) + 0.25);
    const elev = portrait ? 1.22 : 0.92; // radians above the table
    this.defaultView.pos.set(0, TOP + Math.sin(elev) * dist, 0.06 + Math.cos(elev) * dist);
    this.controls.maxDistance = Math.max(3.4, dist * 1.8);
    if (first) this.resetView();
    this.kick();
  }

  /** Make sure a frame is coming. The loop stops itself when nothing moves. */
  private kick() {
    if (this.disposed || this.raf) return;
    if (document.hidden || !this.visible) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  private frame = (now: number) => {
    this.raf = 0;
    if (this.disposed) return;
    // rAF's timestamp can trail the performance.now() taken in kick(): never let time run backwards
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    let busy = this.controls.update(dt);

    if (this.pendingHover && !this.drag && !this.paint) {
      const { x, y } = this.pendingHover;
      this.pendingHover = null;
      this.setHover(this.pick(x, y), x, y, false);
    }

    const ease = 1 - Math.exp(-dt * 18);
    // Knobs turn toward their value
    for (const k of this.knobs.values()) {
      if (Math.abs(k.value - k.shown) > 1e-4) {
        k.shown += (k.value - k.shown) * ease;
        if (Math.abs(k.value - k.shown) < 1e-3) k.shown = k.value;
        busy = true;
      }
      const p = (k.shown - k.spec.min) / (k.spec.max - k.spec.min);
      const deg = -135 + p * 270;
      k.turn.rotation.y = (-deg * Math.PI) / 180;
      k.arc.uniforms.uTo.value = deg;
    }
    // Faders slide
    for (const f of this.faders) {
      if (Math.abs(f.value - f.shown) > 1e-4) {
        f.shown += (f.value - f.shown) * ease;
        if (Math.abs(f.value - f.shown) < 1e-3) f.shown = f.value;
        busy = true;
      }
      const z = faderZ(f.shown);
      f.cap.position.z = z;
      const len = FADER.slotFront - z;
      f.fill.visible = f.shown > 0.05;
      f.fill.scale.z = Math.max(0.0001, len);
      f.fill.position.z = FADER.slotFront - len / 2;
    }
    if (this.hoverId?.startsWith("note:")) this.placeMarker(this.hoverMarker, this.hoverId);
    if (this.focusId?.startsWith("note:")) this.placeMarker(this.focusMarker, this.focusId);

    // Keys spring back
    for (const key of this.keys.values()) {
      if (key.press > 0) {
        key.press = Math.max(0, key.press - dt * 6);
        busy = true;
      }
      const latched = this.state && key.spec.id === `bank:${this.state.bank}` ? 0.4 : 0;
      const playing = this.state?.playing && key.spec.id === "play" ? 0.35 : 0;
      key.mesh.position.y = key.rest - Math.max(key.press, latched, playing) * key.spec.h * 0.45;
      if (key.led) {
        let target = key.ledLevel;
        if (key.spec.id === "play") target = this.state?.playing ? (this.playhead >= 0 && this.playhead % 4 === 0 ? 1 : 0.55) : 0;
        if (key.spec.id.startsWith("audition:") && key.ledLevel > 0) {
          key.ledLevel = Math.max(0, key.ledLevel - dt * 5);
          busy = true;
        }
        key.led.emissiveIntensity = target * 4;
      }
    }

    // Pads: on, off, and the playhead sweeping across
    let padsMoved = false;
    for (let i = 0; i < 128; i++) {
      const s = i % 16;
      const on = this.padOn[i] === 1;
      const head = this.state?.playing && s === this.playhead;
      const target = on ? (head ? 2.6 : 1.0) : head ? 0.25 : 0;
      const g = this.padGlow.array[i] as number;
      const next = g + (target - g) * (head ? 1 : 1 - Math.exp(-dt * 10));
      if (Math.abs(next - g) > 1e-3) {
        (this.padGlow.array as Float32Array)[i] = next;
        busy = true;
      }
      if (this.padPress[i] > 0) {
        this.padPress[i] = Math.max(0, this.padPress[i] - dt * 7);
        padsMoved = true;
      }
    }
    this.padGlow.needsUpdate = true;
    if (padsMoved) {
      this.layoutPads();
      busy = true;
    }

    // Agent flashes fade
    for (const f of this.flashes) {
      f.t += dt;
      const mat = f.mesh.material as THREE.ShaderMaterial;
      mat.uniforms.uOpacity.value = Math.max(0, 1.4 - f.t) * (1 + Math.sin(f.t * 14) * 0.25);
      const grow = 1 + f.t * 0.18;
      f.mesh.scale.set(mat.uniforms.uSize.value.x * grow, mat.uniforms.uSize.value.y * grow, 1);
      busy = true;
    }
    this.flashes = this.flashes.filter((f) => {
      if (f.t < 1.4) return true;
      this.machine.remove(f.mesh);
      f.mesh.geometry.dispose();
      (f.mesh.material as THREE.Material).dispose();
      return false;
    });

    // The room plays along
    const playing = Boolean(this.state?.playing);
    const tempo = this.state?.knobs.Tempo ?? 120;
    if (playing) {
      for (const p of this.platters) p.rotation.y -= dt * ((33.33 / 60) * Math.PI * 2) * (tempo / 120);
      busy = true;
    }
    this.kickPulse = Math.max(0, this.kickPulse - dt * 7);
    for (const c of this.cones) c.position.z = 0.13 + this.kickPulse * 0.008;
    if (this.kickPulse > 0) busy = true;

    if (playing || this.displayDirty) {
      this.drawDisplay();
      this.displayDirty = false;
    }

    this.composer.render(dt);
    if (busy || playing || this.flashes.length) this.kick();
  };

  private drawDisplay() {
    const c = this.displayCanvas;
    const g = c.getContext("2d")!;
    const W = c.width;
    const H = c.height;
    g.fillStyle = "#060504";
    g.fillRect(0, 0, W, H);
    // Faint segment grid, like an unlit VFD
    g.fillStyle = "rgba(255,150,60,0.035)";
    for (let x = 0; x < W; x += 6) g.fillRect(x, 0, 1, H);
    const st = this.state;
    const amber = "#ffb25a";
    const cells: [string, string][] = [
      ["TEMPO", String(Math.round(st?.knobs.Tempo ?? 120))],
      ["PATTERN", st?.bank ?? "A"],
      ["STEP", this.playhead >= 0 ? String(this.playhead + 1).padStart(2, "0") : "--"],
      ["SWING", String(Math.round(st?.knobs.Swing ?? 0))],
    ];
    g.textBaseline = "alphabetic";
    g.textAlign = "left";
    cells.forEach(([label, value], i) => {
      const x = 40 + i * 245;
      g.shadowColor = "rgba(255,140,40,0.0)";
      g.fillStyle = "rgba(255,178,90,0.55)";
      g.font = '600 28px "JetBrains Mono", ui-monospace, Menlo, monospace';
      g.fillText(label, x, 58);
      g.shadowColor = "rgba(255,140,40,0.85)";
      g.shadowBlur = 14;
      g.fillStyle = amber;
      g.font = '500 96px "JetBrains Mono", ui-monospace, Menlo, monospace';
      g.fillText(value, x - 4, 150);
      g.shadowBlur = 0;
    });
    // Spectrum
    const bars = 56;
    const base = H - 30;
    const top = 190;
    if (this.analyser && st?.playing) this.analyser.getByteFrequencyData(this.freq);
    else this.freq.fill(0);
    const bw = (W - 68) / bars;
    for (let i = 0; i < bars; i++) {
      const bin = Math.floor(Math.pow(i / bars, 1.7) * 380) + 2;
      const v = (this.freq[bin] ?? 0) / 255;
      const h = Math.max(3, v * (base - top));
      const t = i / bars;
      g.fillStyle = t < 0.25 ? "#ff5a2a" : t < 0.5 ? "#ff8a1e" : t < 0.75 ? "#ffc83a" : "#f4ead2";
      g.globalAlpha = 0.35 + v * 0.65;
      g.fillRect(34 + i * bw, base - h, bw - 3, h);
    }
    g.globalAlpha = 1;
    // Step dots
    for (let s = 0; s < 16; s++) {
      g.fillStyle = s === this.playhead ? "#ffd9a0" : "rgba(255,178,90,0.18)";
      g.fillRect(34 + s * ((W - 68) / 16), H - 18, (W - 68) / 16 - 8, 6);
    }
    this.displayTexture.needsUpdate = true;
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    const el = this.renderer.domElement;
    el.removeEventListener("pointerdown", this.onDown, { capture: true });
    el.removeEventListener("pointermove", this.onMove);
    el.removeEventListener("pointerup", this.onUp);
    el.removeEventListener("pointercancel", this.onUp);
    el.removeEventListener("pointerleave", this.onLeave);
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.observer.disconnect();
    this.io.disconnect();
    this.controls.dispose();
    const textures = new Set<THREE.Texture>();
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mats = mesh.material ? (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) : [];
      for (const mat of mats) {
        for (const v of Object.values(mat)) if (v instanceof THREE.Texture) textures.add(v);
        mat.dispose();
      }
    });
    for (const t of textures) t.dispose();
    this.displayTexture.dispose();
    this.scene.environment?.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    el.remove();
  }
}
