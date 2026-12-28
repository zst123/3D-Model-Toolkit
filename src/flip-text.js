import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';
import { GIFEncoder, quantize, applyPalette } from 'gifenc';
import { buildModel } from './flip.js';
import { buildSTEP } from './step.js';

export function mountFlipText() {
const host = document.getElementById('toolView');
host.replaceChildren(document.getElementById('tpl-flip-text').content.cloneNode(true));

const $ = (id) => document.getElementById(id);
const view = $('view');
const ac = new AbortController();
const on = (target, type, fn, opts = {}) => target.addEventListener(type, fn, { ...opts, signal: ac.signal });
let disposed = false;

// ---------- renderer / scene ----------
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
} catch (e) {
  $('fallback').style.display = 'grid';
  $('status').textContent = 'WebGL unavailable — exports disabled.';
  throw e;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(view.clientWidth, view.clientHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
view.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x14120f);

const camera = new THREE.PerspectiveCamera(45, view.clientWidth / view.clientHeight, 0.1, 100000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.autoRotateSpeed = 1.6;

scene.add(new THREE.HemisphereLight(0xfff4e0, 0x2a2620, 1.1));
const key = new THREE.DirectionalLight(0xffffff, 2.2);
key.position.set(1, 1.4, 0.8);
scene.add(key);
const rim = new THREE.DirectionalLight(0xe09132, 0.9);
rim.position.set(-1, 0.6, -1);
scene.add(rim);

const grid = new THREE.GridHelper(10, 20, 0x3a342b, 0x26221c);
scene.add(grid);

const material = new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.25 });
const baseMaterial = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.1 });

// ---------- themes ----------
const THEMES = [
  { id: 'classic',  label: 'Classic gold',  text: 0xe8b04b, base: 0xc9b18a, accent: '#e09132' },
  { id: 'ocean',    label: 'Ocean',         text: 0x5aa7c9, base: 0xdfe9ec, accent: '#5aa7c9' },
  { id: 'forest',   label: 'Forest',        text: 0x6fae72, base: 0xd3ccb0, accent: '#7cb47e' },
  { id: 'cherry',   label: 'Cherry',        text: 0xd95f6a, base: 0xf0e3e0, accent: '#d95f6a' },
  { id: 'graphite', label: 'Graphite',      text: 0xc3cad1, base: 0x4a5058, accent: '#9aa7b2' },
];
function applyTheme(id) {
  const t = THEMES.find((x) => x.id === id) || THEMES[0];
  material.color.setHex(t.text);
  baseMaterial.color.setHex(t.base);
  document.documentElement.style.setProperty('--accent', t.accent);
  document.querySelectorAll('#themes .swatch').forEach((b) =>
    b.classList.toggle('active', b.dataset.theme === t.id));
  settings.theme = t.id;
}
const themeBar = $('themes');
for (const t of THEMES) {
  const b = document.createElement('button');
  b.className = 'swatch';
  b.dataset.theme = t.id;
  b.title = t.label;
  b.setAttribute('aria-label', `Theme: ${t.label}`);
  b.style.background = `#${t.text.toString(16).padStart(6, '0')}`;
  on(b, 'click', () => { applyTheme(t.id); persist(); });
  themeBar.appendChild(b);
}

// ---------- state ----------
const LS_KEY = 'fliptext3d.settings.v1';
const defaults = { text1: 'J,A,M,E,S', text2: 'C,I,N,D,Y', size: 20, font: 'helvetiker_bold', hole: false, holeScale: 1, theme: 'classic', ruler: false };
let settings = { ...defaults };
try {
  const saved = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
  if (saved && typeof saved === 'object') settings = { ...defaults, ...saved };
} catch (e) { /* fresh start */ }

let modelGroup = null;
let modelBBox = new THREE.Box3();
let building = false;
let buildQueued = false;

// ---------- fonts ----------
const fontLoader = new FontLoader();
const fontCache = new Map();
function loadFont(name) {
  if (!fontCache.has(name)) {
    fontCache.set(name, fontLoader.loadAsync(`${import.meta.env.BASE_URL}fonts/${name}.typeface.json`));
  }
  return fontCache.get(name);
}

// ---------- status ----------
function setStatus(msg, kind = '') {
  $('status').textContent = msg;
  $('status').classList.toggle('error', kind === 'error');
  $('status').classList.toggle('warn', kind === 'warn');
}

// ---------- balance check ----------
function blockCounts() {
  const n1 = settings.text1.split(',').length;
  const n2 = settings.text2.split(',').length;
  return [n1, n2];
}
function checkBalance() {
  const [n1, n2] = blockCounts();
  if (n1 !== n2) {
    setStatus(`Texts are not balanced — left has ${n1} block${n1 === 1 ? '' : 's'}, right has ${n2}. Merge letters to even them out.`, 'warn');
    return false;
  }
  return true;
}
function setProgress(frac) {
  const bar = $('progress');
  bar.style.display = frac == null ? 'none' : 'block';
  if (frac != null) bar.firstElementChild.style.width = `${Math.round(frac * 100)}%`;
}

// ---------- model build ----------
function disposeGroup(g) {
  g.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
}

async function rebuild() {
  if (building) { buildQueued = true; return; }
  if (!checkBalance()) return; // keep the last good model, warn instead
  building = true;
  try {
    const font = await loadFont(settings.font);
    if (disposed) return;
    const meshesBefore = modelGroup;
    const { group, bbox } = buildModel({
      font,
      text1: settings.text1,
      text2: settings.text2,
      size: settings.size,
      hole: settings.hole,
      holeScale: settings.holeScale,
    });
    group.traverse((o) => { if (o.isMesh) o.material = material; });
    // base plate is the last child — give it its own tone
    const base = group.children[group.children.length - 1];
    if (base && base.isMesh) base.material = baseMaterial;

    scene.add(group);
    if (meshesBefore) { scene.remove(meshesBefore); disposeGroup(meshesBefore); }
    modelGroup = group;
    modelBBox = bbox;
    frameCamera(false);
    buildRuler(modelBBox);
    setStatus(`Ready — ${settings.text1.split(',').length} blocks, ${countTriangles(group)} triangles.`);
    window.__SCENE_READY__ = true;
  } catch (err) {
    setStatus(err.message || String(err), 'error');
    window.__SCENE_READY__ = true;
  } finally {
    building = false;
    if (buildQueued) { buildQueued = false; rebuild(); }
  }
}

// ---------- ruler (mm scale on the ground plane) ----------
let rulerGroup = null;

function makeLabel(text, scale) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const ctx = c.getContext('2d');
  ctx.font = '600 42px ui-monospace, Menlo, monospace';
  ctx.fillStyle = '#d8d2c6';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 64, 34);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c) }));
  sp.scale.set(scale * 2, scale, 1);
  return sp;
}

function buildRuler(bbox) {
  if (rulerGroup) {
    scene.remove(rulerGroup);
    rulerGroup.traverse((o) => {
      o.geometry?.dispose?.();
      if (o.material) { o.material.map?.dispose?.(); o.material.dispose?.(); }
    });
  }
  const sizeX = bbox.max.x - bbox.min.x;
  const L = Math.max(10, Math.ceil(sizeX / 10) * 10); // whole centimeters
  const z0 = bbox.max.z + Math.max(6, sizeX * 0.1);

  const group = new THREE.Group();
  group.position.set(bbox.min.x, grid.position.y, z0);

  const strip = new THREE.Mesh(
    new THREE.BoxGeometry(L, 0.6, 2.6),
    new THREE.MeshBasicMaterial({ color: 0x2e2a24 })
  );
  strip.position.set(L / 2, 0.3, 0);
  group.add(strip);

  const ticks = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.24, 0.5, 1),
    new THREE.MeshBasicMaterial({ color: 0xd8d2c6 }),
    L + 1
  );
  const m = new THREE.Matrix4();
  for (let i = 0; i <= L; i++) {
    const len = i % 10 === 0 ? 2.8 : i % 5 === 0 ? 2.0 : 1.2;
    m.makeScale(1, 1, len);
    m.setPosition(i, 0.75, 1.3 + len / 2);
    ticks.setMatrixAt(i, m);
  }
  group.add(ticks);

  const labelScale = Math.max(1.6, L * 0.035);
  for (let i = 10; i <= L; i += 10) {
    const sp = makeLabel(String(i), labelScale);
    sp.position.set(i, 1.0, 1.3 + 2.8 + labelScale * 0.6);
    group.add(sp);
  }
  const unit = makeLabel('mm', labelScale * 0.8);
  unit.position.set(L + labelScale * 1.6, 1.0, 2.2);
  group.add(unit);

  group.visible = settings.ruler;
  scene.add(group);
  rulerGroup = group;
}

function countTriangles(g) {
  let n = 0;
  g.traverse((o) => {
    if (o.isMesh) {
      const geo = o.geometry;
      n += geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3;
    }
  });
  return Math.round(n).toLocaleString();
}

function frameCamera(force) {
  if (!modelGroup) return;
  const sphere = modelBBox.getBoundingSphere(new THREE.Sphere());
  const r = Math.max(sphere.radius, 1);
  controls.target.copy(sphere.center);
  if (force || !frameCamera.done) {
    const dir = new THREE.Vector3(1, 0.55, 1).normalize();
    camera.position.copy(sphere.center).addScaledVector(dir, r * 2.4);
    camera.near = r / 100;
    camera.far = r * 100;
    camera.updateProjectionMatrix();
    frameCamera.done = true;
  }
  grid.position.y = modelBBox.min.y - r * 0.02;
  // keep a sane orbit distance range
  controls.minDistance = r * 0.5;
  controls.maxDistance = r * 10;
}

// ---------- exports ----------
function saveBlob(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function baseName() {
  const clean = (s) => s.replace(/[^a-z0-9]+/gi, '_').replace(/^_+|_+$/g, '') || 'flip';
  return `${clean(settings.text1)}_${clean(settings.text2)}`;
}

on($('btnStl'), 'click', () => {
  if (!modelGroup) return;
  scene.updateMatrixWorld(true);
  const data = new STLExporter().parse(modelGroup, { binary: true });
  saveBlob(new Blob([data], { type: 'model/stl' }), `${baseName()}.stl`);
  setStatus('STL exported.');
});

on($('btnStep'), 'click', () => {
  if (!modelGroup) return;
  scene.updateMatrixWorld(true);
  const meshes = [];
  modelGroup.traverse((o) => { if (o.isMesh) meshes.push(o); });
  const text = buildSTEP(meshes, baseName());
  saveBlob(new Blob([text], { type: 'application/step' }), `${baseName()}.step`);
  setStatus('STEP exported (faceted B-rep).');
});

// ---------- GIF rendering (shared by export + preview) ----------
async function renderGif(onProgress) {
  const W = 720;
  const H = Math.round((W * view.clientHeight) / Math.max(view.clientWidth, 1));
  const off = document.createElement('canvas');
  off.width = W; off.height = H;
  const ctx = off.getContext('2d', { willReadFrequently: true });

  const sphere = modelBBox.getBoundingSphere(new THREE.Sphere());
  const r = Math.max(sphere.radius, 1);
  const radius = r * 2.0;
  const elev = THREE.MathUtils.degToRad(16);
  const FRAMES = 72;
  const SWING = 55; // degrees each way, smooth sine sweep

  const gif = GIFEncoder();
  const prevRatio = renderer.getPixelRatio();
  const prevSize = new THREE.Vector2();
  renderer.getSize(prevSize);
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  camera.aspect = W / H;
  camera.updateProjectionMatrix();

  try {
    for (let i = 0; i < FRAMES; i++) {
      const t = i / FRAMES;
      const az = THREE.MathUtils.degToRad(Math.sin(t * Math.PI * 2) * SWING);
      camera.position.set(
        sphere.center.x + radius * Math.cos(elev) * Math.sin(az),
        sphere.center.y + radius * Math.sin(elev),
        sphere.center.z + radius * Math.cos(elev) * Math.cos(az)
      );
      camera.lookAt(sphere.center);
      renderer.render(scene, camera);
      ctx.drawImage(renderer.domElement, 0, 0);
      const { data } = ctx.getImageData(0, 0, W, H);
      const palette = quantize(data, 256);
      const index = applyPalette(data, palette);
      gif.writeFrame(index, W, H, { palette, delay: 65 });
      if (onProgress) onProgress((i + 1) / FRAMES, i + 1, FRAMES);
      if (i % 6 === 5) await new Promise((res) => setTimeout(res, 0));
    }
    gif.finish();
    return gif.bytes().slice();
  } finally {
    renderer.setPixelRatio(prevRatio);
    renderer.setSize(prevSize.x, prevSize.y, false);
    camera.aspect = prevSize.x / prevSize.y;
    camera.updateProjectionMatrix();
  }
}

// ---------- preview modal ----------
const modal = $('previewModal');
let gifURL = null;
let gifBytes = null;

function openPreview() {
  if (!modelGroup || !checkBalance()) return;
  modal.hidden = false;
  gifBytes = null;
  $('btnExportGif').disabled = true;
  $('modalStatus').textContent = '';

  const pane = document.querySelector('.gif-pane');
  pane.classList.remove('ready');
  $('gifStatus').textContent = 'Rendering GIF…';
  renderGif((f, i, n) => { $('gifStatus').textContent = `Rendering GIF… frame ${i}/${n}`; })
    .then((bytes) => {
      if (disposed) return;
      gifBytes = bytes;
      if (gifURL) URL.revokeObjectURL(gifURL);
      gifURL = URL.createObjectURL(new Blob([bytes], { type: 'image/gif' }));
      $('previewGif').src = gifURL;
      pane.classList.add('ready');
      $('btnExportGif').disabled = false;
    })
    .catch((err) => { $('gifStatus').textContent = `GIF failed: ${err.message || err}`; });
}

function closePreview() {
  modal.hidden = true;
  if (gifURL) { URL.revokeObjectURL(gifURL); gifURL = null; $('previewGif').removeAttribute('src'); }
  gifBytes = null;
}

on($('btnExportGif'), 'click', () => {
  if (!gifBytes) return;
  saveBlob(new Blob([gifBytes], { type: 'image/gif' }), `${baseName()}.gif`);
  $('modalStatus').textContent = 'GIF exported.';
});

on($('btnPreview'), 'click', openPreview);
on($('btnClosePreview'), 'click', closePreview);
on(modal.querySelector('[data-close]'), 'click', closePreview);
on(window, 'keydown', (e) => { if (e.key === 'Escape' && !modal.hidden) closePreview(); });

// ---------- settings UI ----------
function syncInputs() {
  $('text1').value = settings.text1;
  $('text2').value = settings.text2;
  $('size').value = settings.size;
  $('sizeVal').textContent = settings.size;
  $('font').value = settings.font;
  $('hole').checked = settings.hole;
  $('holeScale').value = settings.holeScale;
  $('ruler').checked = settings.ruler;
  refreshHoleUI();
}
function persist() {
  localStorage.setItem(LS_KEY, JSON.stringify(settings));
}

let debounce;
function onChange() {
  checkBalance(); // warn immediately while typing
  clearTimeout(debounce);
  debounce = setTimeout(() => { rebuild(); persist(); }, 350);
}

on($('text1'), 'input', (e) => { settings.text1 = e.target.value; onChange(); });
on($('text2'), 'input', (e) => { settings.text2 = e.target.value; onChange(); });
on($('size'), 'input', (e) => {
  settings.size = Number(e.target.value);
  $('sizeVal').textContent = settings.size;
  refreshHoleUI();
  onChange();
});
on($('font'), 'change', (e) => { settings.font = e.target.value; onChange(); });
function refreshHoleUI() {
  $('holeSizeField').classList.toggle('disabled', !settings.hole);
  const r = (settings.size / 6) * settings.holeScale;
  $('holeScaleVal').textContent = `×${settings.holeScale.toFixed(2)} — radius ${r.toFixed(1)}`;
}
on($('hole'), 'change', (e) => { settings.hole = e.target.checked; refreshHoleUI(); onChange(); });
on($('holeScale'), 'input', (e) => { settings.holeScale = Number(e.target.value); refreshHoleUI(); onChange(); });
on($('spin'), 'change', (e) => { controls.autoRotate = e.target.checked; });
on($('ruler'), 'change', (e) => {
  settings.ruler = e.target.checked;
  if (rulerGroup) rulerGroup.visible = settings.ruler;
  persist();
});

// ---------- loop / resize ----------
const onControlStart = () => { frameCamera.done = true; };
controls.addEventListener('start', onControlStart);

on(window, 'resize', () => {
  const w = view.clientWidth;
  const h = view.clientHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
});
const resizeObserver = new ResizeObserver(() => {
  const w = view.clientWidth;
  const h = view.clientHeight;
  if (w === 0 || h === 0) return;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}); 
resizeObserver.observe(view);

renderer.setAnimationLoop(() => {
  controls.update();
  renderer.render(scene, camera);
});

// debug/testing handle
window.__flip = { get modelBBox() { return modelBBox; }, controls, camera, THREE, rebuild };

const onUnloadDispose = () => disposeGroupResources();
function disposeGroupResources() {
  if (modelGroup) disposeGroup(modelGroup);
  if (rulerGroup) rulerGroup.traverse((o) => { o.geometry?.dispose?.(); if (o.material) { o.material.map?.dispose?.(); o.material.dispose?.(); } });
  material.dispose();
  baseMaterial.dispose();
}

// ---------- boot ----------
// fall back to Helvetiker Bold if a saved font no longer exists
if (![...$('font').options].some((o) => o.value === settings.font)) {
  settings.font = 'helvetiker_bold';
}
syncInputs();
applyTheme(settings.theme);
controls.autoRotate = $('spin').checked;
rebuild();

return () => {
  disposed = true;
  clearTimeout(debounce);
  ac.abort();
  controls.removeEventListener('start', onControlStart);
  controls.dispose();
  resizeObserver.disconnect();
  renderer.setAnimationLoop(null);
  renderer.renderLists.dispose();
  renderer.dispose();
  renderer.domElement.remove();
  closePreview();
  disposeGroupResources();
  themeBar.replaceChildren();
  document.documentElement.style.removeProperty('--accent');
  host.replaceChildren();
  if (window.__flip && window.__flip.controls === controls) delete window.__flip;
  window.__SCENE_READY__ = false;
};
}
