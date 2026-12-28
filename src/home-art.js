import * as THREE from 'three';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { buildModel } from './flip.js';
import { flipTextFallbackSVG } from './tools.js';

export async function mountFlipTextArt(container, signal) {
  if (!container.querySelector('.art-fallback')) {
    const wrap = document.createElement('div');
    wrap.innerHTML = flipTextFallbackSVG();
    container.prepend(wrap.firstElementChild);
  }

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  } catch {
    return () => { container.querySelector('.art-fallback')?.remove(); };
  }

  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;opacity:0;transition:opacity 500ms ease;';
  container.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x14120f);

  const camera = new THREE.PerspectiveCamera(36, 1.6, 0.1, 5000);
  scene.add(new THREE.HemisphereLight(0xfff4e0, 0x2a2620, 1.15));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(1, 1.5, 0.9);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xe09132, 0.95);
  rim.position.set(-1, 0.7, -1);
  scene.add(rim);

  const material = new THREE.MeshStandardMaterial({ color: 0xe8b04b, roughness: 0.45, metalness: 0.25 });
  const baseMaterial = new THREE.MeshStandardMaterial({ color: 0xc9b18a, roughness: 0.6, metalness: 0.1 });

  let model = null;
  let raf = 0;
  let disposed = false;

  const resize = () => {
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  try {
    const font = await new FontLoader().loadAsync(`${import.meta.env.BASE_URL}fonts/helvetiker_bold.typeface.json`);
    if (disposed || signal?.aborted) {
      renderer.dispose();
      return () => {};
    }
    const { group, bbox } = buildModel({
      font,
      text1: 'A,B,C',
      text2: '1,2,3',
      size: 20,
      hole: false,
      holeScale: 1,
    });
    group.traverse((o) => { if (o.isMesh) o.material = material; });
    const base = group.children[group.children.length - 1];
    if (base && base.isMesh) base.material = baseMaterial;

    const center = bbox.getCenter(new THREE.Vector3());
    group.position.sub(center);
    model = group;
    scene.add(model);

    const sphere = bbox.getBoundingSphere(new THREE.Sphere());
    const r = Math.max(sphere.radius, 1);
    const dist = r * 2.35;
    camera.position.set(dist * 0.68, r * 1.05, dist * 0.85);
    camera.lookAt(0, 0, 0);
    camera.near = r / 50;
    camera.far = r * 50;
    camera.updateProjectionMatrix();
    resize();

    const start = performance.now();
    const tick = () => {
      if (disposed) return;
      const t = (performance.now() - start) / 1000;
      model.rotation.y = Math.sin(t * 0.7) * 0.55;
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    tick();

    renderer.domElement.style.opacity = '1';
    const svg = container.querySelector('.art-fallback');
    if (svg) {
      svg.style.opacity = '0';
      setTimeout(() => { if (disposed || svg.style.opacity === '0') svg.remove(); }, 550);
    }
  } catch {
    renderer.dispose();
    renderer.domElement.remove();
    return () => {};
  }

  return () => {
    disposed = true;
    cancelAnimationFrame(raf);
    ro.disconnect();
    if (model) model.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    material.dispose();
    baseMaterial.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  };
}
