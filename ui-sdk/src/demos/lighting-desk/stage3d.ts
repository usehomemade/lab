import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

// The live stage: a real 3D venue with a truss, eight moving heads, four wash
// lights, hazy volumetric beams, a glossy deck and a crowd in front.

export type SpotState = { level: number; color: [number, number, number]; pan: number; tilt: number; beam: number };
export type WashState = { level: number; color: [number, number, number] };
export type StageFrame = { spots: SpotState[]; washes: WashState[]; haze: number; beats: number; time: number };

const BEAM_LEN = 17;

const beamVertex = /* glsl */ `
  varying vec3 vWorld;
  varying vec3 vNormalV;
  varying vec3 vViewV;
  varying float vAlong;
  void main() {
    vAlong = -position.y; // 0 at the lens, 1 at the far end
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    vec4 mv = viewMatrix * w;
    vNormalV = normalize(normalMatrix * normal);
    vViewV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

const beamFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uLevel;
  uniform float uHaze;
  uniform float uTime;
  varying vec3 vWorld;
  varying vec3 vNormalV;
  varying vec3 vViewV;
  varying float vAlong;
  float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) {
    vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  void main() {
    float edge = pow(abs(dot(normalize(vNormalV), normalize(vViewV))), 1.6);
    float fade = pow(clamp(1.0 - vAlong, 0.0, 1.0), 1.25) * smoothstep(0.0, 0.03, vAlong + 0.01);
    vec3 q = vWorld * 0.55 + vec3(uTime * 0.12, -uTime * 0.05, uTime * 0.07);
    float n = noise(q) * 0.6 + noise(q * 2.3) * 0.4;
    float haze = mix(0.18, 0.35 + 0.85 * n, uHaze) * (0.25 + 0.75 * uHaze);
    float a = uLevel * edge * fade * haze;
    gl_FragColor = vec4(uColor * a * 1.35, a);
  }
`;

function makeGlowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.18, "rgba(255,255,255,0.55)");
  grad.addColorStop(0.5, "rgba(255,255,255,0.12)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

type Head = {
  yoke: THREE.Object3D;
  head: THREE.Object3D;
  beam: THREE.Mesh;
  beamMat: THREE.ShaderMaterial;
  light: THREE.SpotLight;
  lens: THREE.MeshStandardMaterial;
  glow: THREE.Sprite;
};

type Wash = { light: THREE.SpotLight; lens: THREE.MeshStandardMaterial; beamMat: THREE.ShaderMaterial; glow: THREE.Sprite };

export class Stage3D {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private heads: Head[] = [];
  private washes: Wash[] = [];
  private crowd: THREE.InstancedMesh;
  private hands: THREE.InstancedMesh;
  private headsMesh: THREE.InstancedMesh;
  private dust: THREE.Points;
  private dustMat: THREE.PointsMaterial;
  private wallMat: THREE.MeshStandardMaterial;
  private low: boolean;
  private width = 1;
  private height = 1;
  private crowdBase: { x: number; z: number; s: number; phase: number; hand: boolean }[] = [];

  constructor(canvas: HTMLCanvasElement, low: boolean) {
    this.low = low;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !low, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, low ? 1.25 : 1.75));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    const scene = this.scene;
    scene.background = new THREE.Color(0x030305);
    scene.fog = new THREE.FogExp2(0x050508, 0.028);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.12;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(36, 2, 0.1, 120);
    this.camera.position.set(0, 3.1, 17.5);
    this.camera.lookAt(0, 3.7, 0);

    scene.add(new THREE.HemisphereLight(0x22263a, 0x050505, 0.35));

    // Venue: floor, stage deck, back wall with slats.
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(80, 60),
      new THREE.MeshStandardMaterial({ color: 0x08080a, roughness: 0.55, metalness: 0.1 }),
    );
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);

    const deckMat = new THREE.MeshStandardMaterial({ color: 0x0c0c0f, roughness: 0.22, metalness: 0.35 });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(22, 1, 10), deckMat);
    deck.position.set(0, 0.5, -1.5);
    scene.add(deck);
    const lip = new THREE.Mesh(
      new THREE.BoxGeometry(22, 0.06, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x222228, roughness: 0.4, metalness: 0.8 }),
    );
    lip.position.set(0, 1.0, 3.5);
    scene.add(lip);

    this.wallMat = new THREE.MeshStandardMaterial({ color: 0x15151a, roughness: 0.82, metalness: 0.05 });
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(40, 18), this.wallMat);
    wall.position.set(0, 9, -6.5);
    scene.add(wall);
    const slatGeo = new THREE.BoxGeometry(0.34, 12, 0.18);
    const slatMat = new THREE.MeshStandardMaterial({ color: 0x1a1a20, roughness: 0.6, metalness: 0.2 });
    const slats = new THREE.InstancedMesh(slatGeo, slatMat, 30);
    const m = new THREE.Matrix4();
    for (let i = 0; i < 30; i++) {
      m.makeTranslation(-14.5 + i, 7, -6.35);
      slats.setMatrixAt(i, m);
    }
    scene.add(slats);

    // Speaker stacks at the sides.
    const boxMat = new THREE.MeshStandardMaterial({ color: 0x0a0a0c, roughness: 0.75, metalness: 0.1 });
    const grilleMat = new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.95 });
    for (const side of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        const cab = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.1, 1.2), boxMat);
        cab.position.set(side * 10.2, 1.55 + k * 1.12, 1.5);
        scene.add(cab);
        const grille = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.9), grilleMat);
        grille.position.set(side * 10.2, 1.55 + k * 1.12, 2.11);
        scene.add(grille);
      }
    }

    // Truss: four chords with lacing, in brushed aluminium.
    const alu = new THREE.MeshStandardMaterial({ color: 0xb9bcc4, roughness: 0.32, metalness: 0.95 });
    const chord = new THREE.CylinderGeometry(0.045, 0.045, 21, 10);
    chord.rotateZ(Math.PI / 2);
    for (const y of [7.55, 8.15]) {
      for (const z of [-0.3, 0.3]) {
        const c = new THREE.Mesh(chord, alu);
        c.position.set(0, y, z);
        scene.add(c);
      }
    }
    const lace = new THREE.CylinderGeometry(0.018, 0.018, 1, 6);
    const lacing = new THREE.InstancedMesh(lace, alu, 21 * 4);
    let n = 0;
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    for (let i = 0; i < 21; i++) {
      const x = -10.5 + i;
      const pairs: [THREE.Vector3, THREE.Vector3][] = [
        [new THREE.Vector3(x, 7.55, 0.3), new THREE.Vector3(x + 1, 8.15, 0.3)],
        [new THREE.Vector3(x, 7.55, -0.3), new THREE.Vector3(x + 1, 8.15, -0.3)],
        [new THREE.Vector3(x, 7.55, -0.3), new THREE.Vector3(x + 1, 7.55, 0.3)],
        [new THREE.Vector3(x, 8.15, -0.3), new THREE.Vector3(x + 1, 8.15, 0.3)],
      ];
      for (const [a, b] of pairs) {
        const dir = b.clone().sub(a);
        p.copy(a).add(b).multiplyScalar(0.5);
        q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
        s.set(1, dir.length(), 1);
        m.compose(p, q, s);
        lacing.setMatrixAt(n++, m);
      }
    }
    scene.add(lacing);

    const glowTex = makeGlowTexture();
    const body = new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.48, metalness: 0.35 });
    const ribMat = new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.7, metalness: 0.2 });
    const beamGeo = new THREE.CylinderGeometry(0.02, 1, 1, 48, 1, true);
    beamGeo.translate(0, -0.5, 0);
    // Head geometry pieces
    const baseGeo = new THREE.BoxGeometry(0.62, 0.22, 0.48);
    const armGeo = new THREE.BoxGeometry(0.08, 0.5, 0.2);
    const headGeo = new THREE.CylinderGeometry(0.21, 0.25, 0.56, 28);
    const ribGeo = new THREE.TorusGeometry(0.235, 0.012, 6, 28);
    const lensGeo = new THREE.CircleGeometry(0.17, 28);

    for (let i = 0; i < 8; i++) {
      const x = -7 + i * 2;
      const root = new THREE.Group();
      root.position.set(x, 7.38, 0);
      scene.add(root);
      const base = new THREE.Mesh(baseGeo, body);
      root.add(base);
      const yoke = new THREE.Group();
      yoke.position.y = -0.12;
      root.add(yoke);
      for (const sx of [-0.28, 0.28]) {
        const arm = new THREE.Mesh(armGeo, body);
        arm.position.set(sx, -0.25, 0);
        yoke.add(arm);
      }
      const head = new THREE.Group();
      head.position.y = -0.42;
      yoke.add(head);
      const shell = new THREE.Mesh(headGeo, body);
      head.add(shell);
      for (const ry of [-0.12, 0, 0.12]) {
        const rib = new THREE.Mesh(ribGeo, ribMat);
        rib.rotation.x = Math.PI / 2;
        rib.position.y = ry;
        head.add(rib);
      }
      const lens = new THREE.MeshStandardMaterial({ color: 0x050505, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.1, metalness: 0 });
      const lensMesh = new THREE.Mesh(lensGeo, lens);
      lensMesh.rotation.x = Math.PI / 2;
      lensMesh.position.y = -0.285;
      head.add(lensMesh);

      const beamMat = new THREE.ShaderMaterial({
        vertexShader: beamVertex,
        fragmentShader: beamFragment,
        uniforms: { uColor: { value: new THREE.Color() }, uLevel: { value: 0 }, uHaze: { value: 0.7 }, uTime: { value: 0 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.y = -0.29;
      beam.frustumCulled = false;
      head.add(beam);

      const light = new THREE.SpotLight(0xffffff, 0, 34, 0.2, 0.45, 1.2);
      light.position.set(0, -0.3, 0);
      const target = new THREE.Object3D();
      target.position.set(0, -5, 0);
      head.add(light, target);
      light.target = target;

      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      glow.position.y = -0.32;
      head.add(glow);

      this.heads.push({ yoke, head, beam, beamMat, light, lens, glow });
    }

    // Washes: par cans on the deck aimed up the back wall.
    const canGeo = new THREE.CylinderGeometry(0.26, 0.2, 0.5, 24);
    for (let i = 0; i < 4; i++) {
      const x = [-8.2, -2.8, 2.8, 8.2][i]!;
      const g = new THREE.Group();
      g.position.set(x, 1.25, -5.4);
      g.rotation.x = -0.55;
      scene.add(g);
      const can = new THREE.Mesh(canGeo, body);
      g.add(can);
      const lens = new THREE.MeshStandardMaterial({ color: 0x050505, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.1 });
      const lensMesh = new THREE.Mesh(new THREE.CircleGeometry(0.23, 24), lens);
      lensMesh.rotation.x = -Math.PI / 2;
      lensMesh.position.y = 0.26;
      g.add(lensMesh);
      const light = new THREE.SpotLight(0xffffff, 0, 22, 0.62, 0.85, 1.1);
      light.position.set(0, 0.3, 0);
      const target = new THREE.Object3D();
      target.position.set(0, 6, 0);
      g.add(light, target);
      light.target = target;
      const beamMat = new THREE.ShaderMaterial({
        vertexShader: beamVertex,
        fragmentShader: beamFragment,
        uniforms: { uColor: { value: new THREE.Color() }, uLevel: { value: 0 }, uHaze: { value: 0.7 }, uTime: { value: 0 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.rotation.x = Math.PI;
      beam.position.y = 0.28;
      beam.scale.set(3.2, 6, 3.2);
      beam.frustumCulled = false;
      g.add(beam);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      glow.position.y = 0.3;
      g.add(glow);
      this.washes.push({ light, lens, beamMat, glow });
    }

    // Crowd: simple people, lit only by the show.
    const crowdMat = new THREE.MeshStandardMaterial({ color: 0x0d0d10, roughness: 0.8, metalness: 0.05 });
    const person = new THREE.CapsuleGeometry(0.3, 0.55, 4, 12);
    const skullGeo = new THREE.SphereGeometry(0.17, 14, 10);
    const count = low ? 46 : 80;
    this.crowd = new THREE.InstancedMesh(person, crowdMat, count);
    this.hands = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.06, 0.62, 3, 6), crowdMat, count);
    this.headsMesh = new THREE.InstancedMesh(skullGeo, crowdMat, count);
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < count; i++) {
      const row = Math.floor(i / (count / 4));
      this.crowdBase.push({
        x: -11 + rand() * 22,
        z: 6 + row * 1.3 + rand() * 0.6,
        s: 0.85 + rand() * 0.18,
        phase: rand() * Math.PI * 2,
        hand: rand() > 0.62,
      });
    }
    scene.add(this.crowd, this.hands, this.headsMesh);

    // Floating dust in the haze.
    const dustCount = low ? 350 : 900;
    const pos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      pos[i * 3] = -11 + rand() * 22;
      pos[i * 3 + 1] = 1 + rand() * 7;
      pos[i * 3 + 2] = -5 + rand() * 9;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.dustMat = new THREE.PointsMaterial({ size: 0.035, color: 0xffffff, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false });
    this.dust = new THREE.Points(dustGeo, this.dustMat);
    scene.add(this.dust);

    if (!low) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(scene, this.camera));
      this.bloom = new UnrealBloomPass(new THREE.Vector2(512, 256), 0.85, 0.55, 0.18);
      this.composer.addPass(this.bloom);
      this.composer.addPass(new OutputPass());
    }
  }

  resize(width: number, height: number) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.width / this.height;
    // Narrow screens: pull back so the whole truss stays in view.
    const narrow = this.camera.aspect < 1.5;
    this.camera.fov = narrow ? 50 : 34;
    this.camera.position.set(0, narrow ? 4.4 : 4.1, narrow ? 19.5 : 17);
    this.camera.updateProjectionMatrix();
    this.composer?.setSize(this.width, this.height);
    this.bloom?.resolution.set(this.width / 2, this.height / 2);
  }

  render(frame: StageFrame) {
    const { spots, washes, haze, beats, time } = frame;
    const down = new THREE.Vector3();
    const col = new THREE.Color();
    for (let i = 0; i < this.heads.length; i++) {
      const h = this.heads[i]!;
      const sp = spots[i]!;
      const pan = THREE.MathUtils.degToRad(sp.pan * 0.6);
      const tilt = THREE.MathUtils.degToRad(sp.tilt * 0.85);
      down.set(Math.sin(pan) * Math.cos(tilt), -Math.cos(pan) * Math.cos(tilt), Math.sin(tilt));
      const yaw = Math.atan2(down.x, down.z);
      const theta = Math.acos(THREE.MathUtils.clamp(-down.y, -1, 1));
      h.yoke.rotation.y = yaw;
      h.head.rotation.x = -theta;
      col.setRGB(sp.color[0] / 255, sp.color[1] / 255, sp.color[2] / 255, THREE.SRGBColorSpace);
      const lv = sp.level;
      const r = Math.tan(THREE.MathUtils.degToRad(Math.max(1, sp.beam) / 2));
      h.beam.scale.set(r * BEAM_LEN + 0.05, BEAM_LEN, r * BEAM_LEN + 0.05);
      h.beamMat.uniforms.uColor!.value.copy(col);
      h.beamMat.uniforms.uLevel!.value = lv * (0.55 + 0.45 * (4 / (4 + sp.beam)));
      h.beamMat.uniforms.uHaze!.value = haze;
      h.beamMat.uniforms.uTime!.value = time;
      h.beam.visible = lv > 0.003;
      h.light.color.copy(col);
      h.light.intensity = lv * 900;
      h.light.angle = THREE.MathUtils.degToRad(Math.max(2, sp.beam) * 0.62);
      h.lens.emissive.copy(col);
      h.lens.emissiveIntensity = lv * 6;
      (h.glow.material as THREE.SpriteMaterial).color.copy(col);
      (h.glow.material as THREE.SpriteMaterial).opacity = Math.min(1, lv * 1.3);
      const g = 0.6 + lv * 1.6;
      h.glow.scale.set(g, g, 1);
    }
    let wr = 0, wg = 0, wb = 0;
    for (let i = 0; i < this.washes.length; i++) {
      const w = this.washes[i]!;
      const ws = washes[i]!;
      col.setRGB(ws.color[0] / 255, ws.color[1] / 255, ws.color[2] / 255, THREE.SRGBColorSpace);
      w.light.color.copy(col);
      w.light.intensity = ws.level * 600;
      w.lens.emissive.copy(col);
      w.lens.emissiveIntensity = ws.level * 5;
      w.beamMat.uniforms.uColor!.value.copy(col);
      w.beamMat.uniforms.uLevel!.value = ws.level * 0.5;
      w.beamMat.uniforms.uHaze!.value = haze;
      w.beamMat.uniforms.uTime!.value = time;
      (w.glow.material as THREE.SpriteMaterial).color.copy(col);
      (w.glow.material as THREE.SpriteMaterial).opacity = Math.min(1, ws.level);
      w.glow.scale.setScalar(0.8 + ws.level * 1.4);
      wr += col.r * ws.level; wg += col.g * ws.level; wb += col.b * ws.level;
    }
    this.dustMat.color.setRGB(0.6 + wr * 0.1, 0.6 + wg * 0.1, 0.6 + wb * 0.1);
    this.dustMat.opacity = 0.08 + haze * 0.3;
    this.dust.rotation.y = Math.sin(time * 0.03) * 0.05;
    this.dust.position.y = Math.sin(time * 0.1) * 0.2;
    (this.scene.fog as THREE.FogExp2).density = 0.012 + haze * 0.026;

    // Crowd bounces on the beat.
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    const pulse = Math.pow(1 - (beats - Math.floor(beats)), 3);
    for (let i = 0; i < this.crowdBase.length; i++) {
      const c = this.crowdBase[i]!;
      const bob = pulse * 0.12 * (0.5 + 0.5 * Math.sin(c.phase));
      q.identity();
      s.setScalar(c.s);
      p.set(c.x, 0.95 * c.s + bob, c.z);
      m.compose(p, q, s);
      this.crowd.setMatrixAt(i, m);
      p.set(c.x, 1.68 * c.s + bob * 1.2, c.z);
      m.compose(p, q, s);
      this.headsMesh.setMatrixAt(i, m);
      if (c.hand) {
        const sway = Math.sin(beats * Math.PI * 0.5 + c.phase) * 0.35;
        q.setFromEuler(new THREE.Euler(0, 0, sway));
        p.set(c.x + 0.26 * c.s, 1.85 * c.s + bob, c.z);
        m.compose(p, q, s);
      } else {
        m.makeScale(0, 0, 0);
      }
      this.hands.setMatrixAt(i, m);
    }
    this.crowd.instanceMatrix.needsUpdate = true;
    this.hands.instanceMatrix.needsUpdate = true;
    this.headsMesh.instanceMatrix.needsUpdate = true;

    // A slow handheld drift keeps the shot alive.
    const narrow = this.camera.aspect < 1.5;
    this.camera.position.x = Math.sin(time * 0.11) * 0.5;
    this.camera.lookAt(Math.sin(time * 0.07) * 0.3, narrow ? 4.4 : 4.1, 0);

    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.composer?.dispose();
    this.renderer.dispose();
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      mesh.geometry?.dispose?.();
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose?.();
    });
  }
}
