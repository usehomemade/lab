import { useEffect, useRef } from "react";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { DrumEngine } from "./engine";

const BARS = 40;
const BEAT_COLORS = [0xff4a2a, 0xff8a1e, 0xffc83a, 0xf4ead2];

type Props = { engine: DrumEngine; getStep: () => number };

export function Display3D({ engine, getStep }: Props) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const small = window.matchMedia("(max-width: 700px)").matches;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: !small, alpha: false, powerPreference: "high-performance" });
    } catch {
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, small ? 1.5 : 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setClearColor(0x050506, 1);
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x050506, 7, 14);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTexture;

    const camera = new THREE.PerspectiveCamera(28, 2, 0.1, 50);
    camera.position.set(0, 1.25, 7.2);
    camera.lookAt(0, 0.75, 0);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(20, 10),
      new THREE.MeshStandardMaterial({
        color: 0x0b0b0d,
        roughness: 0.32,
        metalness: 0.75,
        transparent: true,
        opacity: 0.82,
        envMapIntensity: 0.35,
      })
    );
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);

    const grid = new THREE.GridHelper(20, 80, 0x2a2420, 0x16130f);
    grid.position.y = 0.002;
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.5;
    scene.add(grid);

    const barGeometry = new THREE.BoxGeometry(0.17, 1, 0.17);
    barGeometry.translate(0, 0.5, 0);
    const barMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: true });
    const bars = new THREE.InstancedMesh(barGeometry, barMaterial, BARS);
    const mirrorMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.16, depthWrite: false });
    const mirror = new THREE.InstancedMesh(barGeometry, mirrorMaterial, BARS);
    scene.add(bars, mirror);

    const stepGeometry = new THREE.BoxGeometry(0.42, 0.05, 0.14);
    const stepMaterial = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.4, metalness: 0.2 });
    const stepMesh = new THREE.InstancedMesh(stepGeometry, new THREE.MeshBasicMaterial({ color: 0xffffff }), 16);
    stepMesh.position.set(0, 0.03, 1.05);
    scene.add(stepMesh);
    void stepMaterial;

    const warm = new THREE.PointLight(0xff6a2a, 4, 6, 1.6);
    warm.position.set(-2.8, 0.7, 1.2);
    const cool = new THREE.PointLight(0xffd27a, 3, 6, 1.6);
    cool.position.set(2.8, 0.7, 1.2);
    scene.add(warm, cool, new THREE.AmbientLight(0xffffff, 0.08));

    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(new THREE.Vector2(256, 128), 0.55, 0.4, 0.78);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());

    let spread = 10.4;
    const levels = new Float32Array(BARS);
    const freq = new Uint8Array(1024);
    const matrix = new THREE.Matrix4();
    const color = new THREE.Color();
    const base = BEAT_COLORS.map((c) => new THREE.Color(c));

    const colorFor = (i: number, energy: number, out: THREE.Color) => {
      const t = i / (BARS - 1);
      const seg = Math.min(2.999, t * 3);
      const k = Math.floor(seg);
      out.copy(base[k]).lerp(base[k + 1], seg - k);
      return out.multiplyScalar(0.3 + energy * 1.5);
    };

    const resize = () => {
      const w = el.clientWidth || 1;
      const h = el.clientHeight || 1;
      renderer.setSize(w, h, false);
      composer.setSize(w, h);
      bloom.resolution.set(w / 2, h / 2);
      camera.aspect = w / h;
      camera.fov = 28;
      spread = Math.min(10.4, Math.max(4.2, 3.6 * (w / h)));
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();

    let visible = true;
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
    });
    io.observe(el);

    let frame = 0;
    let last = performance.now();
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      if (!visible) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = now / 1000;
      const analyser = engine.analyser;
      const live = engine.playing && analyser && engine.ctx?.state === "running";
      if (live) analyser.getByteFrequencyData(freq);
      let total = 0;
      for (let i = 0; i < BARS; i++) {
        let target: number;
        if (live) {
          const lo = Math.floor(Math.pow(i / BARS, 2.1) * 500) + 1;
          const hi = Math.max(lo + 1, Math.floor(Math.pow((i + 1) / BARS, 2.1) * 500) + 1);
          let peak = 0;
          for (let b = lo; b < hi; b++) peak = Math.max(peak, freq[b]);
          target = Math.pow(peak / 255, 2.2) * 0.95;
        } else {
          const speed = reduced ? 0.4 : 1.3;
          target = 0.05 + 0.05 * (Math.sin(t * speed + i * 0.35) * 0.5 + 0.5) + 0.03 * Math.sin(t * speed * 2.3 - i * 0.6);
        }
        const k = target > levels[i] ? 0.55 : 0.12;
        levels[i] += (target - levels[i]) * Math.min(1, k * dt * 60);
        total += levels[i];
        const x = (i / (BARS - 1) - 0.5) * spread;
        const h = 0.05 + levels[i] * 2.3;
        matrix.makeScale(1, h, 1).setPosition(x, 0, 0);
        bars.setMatrixAt(i, matrix);
        matrix.makeScale(1, -h, 1).setPosition(x, 0, 0);
        mirror.setMatrixAt(i, matrix);
        colorFor(i, levels[i], color);
        bars.setColorAt(i, color);
        mirror.setColorAt(i, color);
      }
      bars.instanceMatrix.needsUpdate = true;
      mirror.instanceMatrix.needsUpdate = true;
      if (bars.instanceColor) bars.instanceColor.needsUpdate = true;
      if (mirror.instanceColor) mirror.instanceColor.needsUpdate = true;

      const step = getStep();
      for (let s = 0; s < 16; s++) {
        const x = (s / 15 - 0.5) * spread * 0.92;
        matrix.makeTranslation(x, 0, 0);
        stepMesh.setMatrixAt(s, matrix);
        color.copy(base[Math.floor(s / 4)]).multiplyScalar(s === step ? 3.2 : 0.12);
        stepMesh.setColorAt(s, color);
      }
      stepMesh.instanceMatrix.needsUpdate = true;
      if (stepMesh.instanceColor) stepMesh.instanceColor.needsUpdate = true;

      const energy = total / BARS;
      warm.intensity = 1.2 + energy * 7;
      cool.intensity = 0.8 + energy * 5;
      camera.position.x = Math.sin(t * 0.15) * (reduced ? 0 : 0.35);
      camera.lookAt(0, 0.75, 0);
      composer.render();
    };
    frame = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      io.disconnect();
      composer.dispose();
      pmrem.dispose();
      envTexture.dispose();
      barGeometry.dispose();
      stepGeometry.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [engine, getStep]);

  return <div ref={host} className="dm-display-canvas" aria-hidden="true" />;
}
