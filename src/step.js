// Minimal ISO-10303-21 (STEP AP214) writer: every mesh is emitted as one
// FACETED_BREP built from its closed triangle soup. Faceted B-reps carry no
// curved surfaces — every face is a planar POLY_LOOP — which is exactly what
// a triangle mesh is. Opens in FreeCAD, CAD Assistant and most online viewers.

function fmt(n) {
  if (!isFinite(n)) n = 0;
  const s = n.toFixed(6);
  return s === '-0.000000' ? '0.000000' : s;
}

// meshes: array of THREE.Mesh with up-to-date world matrices
export function buildSTEP(meshes, name = 'flip-text') {
  const out = [];
  let id = 0;
  const nid = () => ++id;
  const brepIds = [];
  const v = { x: 0, y: 0, z: 0 };

  for (const mesh of meshes) {
    const geom = mesh.geometry;
    const pos = geom.attributes.position;
    const index = geom.index;
    const triCount = index ? index.count / 3 : pos.count / 3;
    if (triCount < 4) continue;

    const pointIds = new Map();
    const pointLines = [];
    const faceIds = [];

    const pointId = (x, y, z) => {
      const key = `${x.toFixed(6)},${y.toFixed(6)},${z.toFixed(6)}`;
      let pid = pointIds.get(key);
      if (pid === undefined) {
        pid = nid();
        pointIds.set(key, pid);
        pointLines.push(`#${pid}=CARTESIAN_POINT('',(${fmt(x)},${fmt(y)},${fmt(z)}));`);
      }
      return pid;
    };

    const getV = (vi) => {
      v.x = pos.getX(vi);
      v.y = pos.getY(vi);
      v.z = pos.getZ(vi);
      const m = mesh.matrixWorld.elements;
      // applyMatrix4 (column-major)
      const { x, y, z } = v;
      v.x = m[0] * x + m[4] * y + m[8] * z + m[12];
      v.y = m[1] * x + m[5] * y + m[9] * z + m[13];
      v.z = m[2] * x + m[6] * y + m[10] * z + m[14];
    };

    for (let t = 0; t < triCount; t++) {
      const ids = [];
      for (let k = 0; k < 3; k++) {
        const vi = index ? index.getX(t * 3 + k) : t * 3 + k;
        getV(vi);
        ids.push(pointId(v.x, v.y, v.z));
      }
      out.push(...pointLines.splice(0));
      const loopId = nid();
      out.push(`#${loopId}=POLY_LOOP('',(#${ids[0]},#${ids[1]},#${ids[2]}));`);
      const boundId = nid();
      out.push(`#${boundId}=FACE_OUTER_BOUND('',#${loopId},.T.);`);
      const faceId = nid();
      out.push(`#${faceId}=FACE('',(#${boundId}),.T.);`);
      faceIds.push(faceId);
    }

    const shellId = nid();
    out.push(`#${shellId}=CLOSED_SHELL('',(${faceIds.map((f) => '#' + f).join(',')}));`);
    const brepId = nid();
    out.push(`#${brepId}=FACETED_BREP('${name}',#${shellId});`);
    brepIds.push(brepId);
  }

  const stamp = new Date().toISOString();
  return `ISO-10303-21;
HEADER;
FILE_DESCRIPTION(('Faceted B-rep triangle export from Flip Text 3D'),'2;1');
FILE_NAME('${name}.step','${stamp}',(''),(''),'Flip Text 3D Web','','');
FILE_SCHEMA(('AUTOMOTIVE_DESIGN'));
ENDSEC;
DATA;
${out.join('\n')}
ENDSEC;
END-ISO-10303-21;
`;
}
