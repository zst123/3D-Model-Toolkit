import * as THREE from 'three';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { Brush, Evaluator, INTERSECTION } from 'three-bvh-csg';

// ---------------------------------------------------------------------------
// Replicates keychain.py (SolidPython/OpenSCAD flip-text generator) in-browser:
// each comma-separated pair (tL, tR) becomes the intersection of two deep
// extruded texts (one along Z, one rotated 90 deg about Y along X), pairs are
// stacked corner-to-corner down a diagonal, the whole run is rotated -45 deg
// about Y, and a rounded-rectangle base plate (optional keychain hole) is
// fitted to the combined bounding box.
// ---------------------------------------------------------------------------

const evaluator = new Evaluator();
evaluator.useGroups = false;

function makeTextGeometry(font, ch, size) {
  const depth = size * 10;
  const g = new TextGeometry(ch, {
    font,
    size,
    height: depth,
    curveSegments: 10,
    bevelEnabled: false,
  });
  g.computeBoundingBox();
  const c = new THREE.Vector3();
  g.boundingBox.getCenter(c);
  g.translate(-c.x, -c.y, -c.z); // linear_extrude(center=true) equivalent
  return g;
}

// The flip glyph: intersection of the two extrusions.
// A blank/space on either side yields an empty solid, matching OpenSCAD.
export function makePairGeometry(font, tL, tR, size) {
  const left = makeTextGeometry(font, tL, size);
  const right = makeTextGeometry(font, tR, size);
  right.rotateY(Math.PI / 2); // rotate([0, 90, 0]) — extrusion now along X
  const a = new Brush(left);
  const b = new Brush(right);
  a.updateMatrixWorld();
  b.updateMatrixWorld();
  const result = evaluator.evaluate(a, b, INTERSECTION);
  const geom = result.geometry;
  geom.computeBoundingBox();
  if (!isFinite(geom.boundingBox.min.x)) return null; // empty intersection
  return geom;
}

// Layout replica of the script: pairs stacked corner to corner.
export function layoutPairs(pairGeoms, size) {
  const spacingX = size * 0.15;
  const spacingZ = size * 0.15;
  const transforms = [];
  let dx = 0;
  let dz = 0;
  for (let i = 0; i < pairGeoms.length; i++) {
    const bb = pairGeoms[i].boundingBox;
    if (i === 0) {
      dx = 0;
      dz = 0;
    } else {
      const prev = pairGeoms[i - 1].boundingBox;
      dx += Math.abs(prev.max.x) + Math.abs(bb.min.x) + spacingX;
      dz -= Math.abs(prev.min.z) + Math.abs(bb.max.z) + spacingZ;
    }
    transforms.push(new THREE.Vector3(dx, 0, dz));
  }
  return transforms;
}

function roundedRectShape(w, h, r) {
  const s = new THREE.Shape();
  s.moveTo(r, 0);
  s.lineTo(w - r, 0);
  s.absarc(w - r, r, r, -Math.PI / 2, 0, false);
  s.lineTo(w, h - r);
  s.absarc(w - r, h - r, r, 0, Math.PI / 2, false);
  s.lineTo(r, h);
  s.absarc(r, h - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(0, r);
  s.absarc(r, r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

// Base plate on the X-Z plane, top surface at y = topY, like the script's
// rotate([90,0,0]) + translate(...) rounded-rect hull with optional hole.
export function makeBasePlate(combinedBox, size, withHole, holeScale = 1) {
  const baseOverlap = size * 0.05;
  const baseThickness = size * 0.15;
  const baseRadius = size * 0.3;
  const padX = size * 0.1;
  const padZ = size * 0.1;

  const startX = combinedBox.min.x - padX;
  const endX = combinedBox.max.x + padX;
  const startZ = combinedBox.min.z - padZ;
  const endZ = combinedBox.max.z + padZ;
  const topY = combinedBox.min.y + baseOverlap;

  const w = endX - startX;
  const h = endZ - startZ;
  const shape = roundedRectShape(w, h, Math.min(baseRadius, w / 2, h / 2));

  if (withHole) {
    const holeSize = (size / 6) * holeScale;
    const holePadding = holeSize * 1.5;
    let holeDy = holeSize / 2 + holePadding; // == 2 * holeSize
    const holeDx = holeDy;
    if (Math.abs(startZ) <= Math.abs(endZ)) {
      // aligned to the front, measured from the far edge like the script
      holeDy = Math.abs(endZ - startZ) - holeDy;
    }
    const path = new THREE.Path();
    path.absarc(holeDx, holeDy, holeSize, 0, Math.PI * 2, true);
    shape.holes.push(path);
  }

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: baseThickness,
    bevelEnabled: false,
    curveSegments: 32,
  });
  geom.rotateX(Math.PI / 2); // rotate([90, 0, 0]): plate lies on X-Z, grows downward
  geom.translate(startX, topY, startZ);
  geom.computeBoundingBox();
  return geom;
}

// Full model: returns { group, size } where group contains all meshes with
// world transforms applied-ready (caller adds to scene and calls updateMatrixWorld).
export function buildModel({ font, text1, text2, size, hole, holeScale }) {
  const list1 = text1.split(',');
  const list2 = text2.split(',');
  if (list1.length !== list2.length) {
    throw new Error(`"${list1.length}" vs "${list2.length}" characters — both texts need the same number of comma-separated blocks.`);
  }

  // Layout uses dash-replaced bounding boxes when a side contains a space,
  // exactly like the script (bbox from "-", render the real text).
  const layoutGeoms = [];
  for (let i = 0; i < list1.length; i++) {
    const g = makePairGeometry(
      font,
      list1[i].replace(/ /g, '-'),
      list2[i].replace(/ /g, '-'),
      size
    );
    if (!g) {
      throw new Error(`Pair ${i + 1} ("${list1[i]}" / "${list2[i]}") produced an empty solid.`);
    }
    layoutGeoms.push(g);
  }
  const transforms = layoutPairs(layoutGeoms, size);
  layoutGeoms.forEach((g) => g.dispose());

  const group = new THREE.Group();
  const art = new THREE.Group();
  for (let i = 0; i < list1.length; i++) {
    const g = makePairGeometry(font, list1[i], list2[i], size);
    if (!g) continue; // space pair → gap, as in the OpenSCAD original
    const mesh = new THREE.Mesh(g);
    mesh.position.copy(transforms[i]);
    art.add(mesh);
  }
  art.rotation.y = -Math.PI / 4; // rotate([0, -45, 0])
  group.add(art);

  group.updateMatrixWorld(true);
  const combinedBox = new THREE.Box3().setFromObject(group);
  const baseGeom = makeBasePlate(combinedBox, size, hole, holeScale);
  const baseMesh = new THREE.Mesh(baseGeom);
  group.add(baseMesh);

  group.updateMatrixWorld(true);
  const bbox = new THREE.Box3().setFromObject(group);
  return { group, bbox };
}
