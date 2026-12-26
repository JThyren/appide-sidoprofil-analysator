import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { parseOBJ, parsePLY, parseSTL, parseGLTF, loadModel, weld, normals, ModelError } from '../js/mesh.js';

const enc = (s) => new TextEncoder().encode(s), near = (a, b, e = 1e-5) => assert.ok(a.length === b.length && [...a].every((v, i) => Math.abs(v - b[i]) < e), `${[...a]} ≠ ${b}`);
const cat = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of parts) { out.set(p, i); i += p.length; } return out; };
const bytes = (view) => new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
// Ett rutnät med n × n rutor, så att filen räknas som en riktig yta.
const grid = (n = 14) => { const v = [], f = []; for (let y = 0; y <= n; y++) for (let x = 0; x <= n; x++) v.push([x * 10, y * 10, Math.sin(x) * 3]); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const a = y * (n + 1) + x; f.push([a, a + 1, a + n + 1], [a + 1, a + n + 2, a + n + 1]); } return { v, f }; };
const objText = ({ v, f }) => `${v.map((p) => `v ${p.join(' ')}`).join('\n')}\n${f.map((t) => `f ${t.map((i) => i + 1).join(' ')}`).join('\n')}\n`;
const file = (name, data) => new File([data], name);

test('OBJ: fyrhörningar, negativa index, exponenter och bild från MTL', () => {
  const m = parseOBJ(enc('mtllib a.mtl\nv 0 0 0\nv 1.5e+1 0 0\nv 15 -2.5E-1 0\nv 0 1 .5\nvt 0 0\nvt 1 0\nvt 1 1\nvt 0 1\nusemtl skin\nf 1/1 2/2 3/3 4/4\nusemtl red\nf -4/-4 -3/-3 -1/-1\n'),
    [{ name: 'x/a.mtl', bytes: enc('newmtl skin\nmap_Kd -s 1 1 1 Min bild.JPG\nnewmtl red\nKd 1 0 0.5\n') }, { name: 'x/min bild.jpg', bytes: new Uint8Array(9) }, { name: 'x/annan.png', bytes: new Uint8Array(3) }]);
  assert.equal(m.idx.length, 9); near(m.pos.slice(0, 12), [0, 0, 0, 15, 0, 0, 15, -0.25, 0, 0, 1, 0.5]);
  near(m.uv.slice(0, 8), [0, 1, 1, 1, 1, 0, 0, 0]); // v räknas nedåt
  assert.equal(m.groups.length, 2); assert.equal(m.groups[0].image.size, 9); assert.deepEqual(m.groups[1].color, [255, 0, 128]);
});

test('OBJ: färg per hörn, och en ensam bild används även utan MTL', () => {
  const c = parseOBJ(enc('v 0 0 0 1 0 0\nv 1 0 0 0 1 0\nv 0 1 0 0 0 1\nf 1//1 2//1 3//1\n')); assert.deepEqual([...c.col], [255, 0, 0, 0, 255, 0, 0, 0, 255]); assert.equal(c.uv, null);
  const t = parseOBJ(enc('v 0 0 0\nv 1 0 0\nv 0 1 0\nvt 0 0\nvt 1 0\nvt 0 1\nf 1/1 2/2 3/3\n'), [{ name: 'hud.png', bytes: new Uint8Array(5) }]); assert.equal(t.groups[0].image.size, 5);
});

test('PLY: text och binärt i båda byteordningarna ger samma modell', () => {
  const head = (f) => `ply\nformat ${f} 1.0\ncomment TextureFile hud.jpg\nelement vertex 4\nproperty float x\nproperty float y\nproperty float z\nproperty uchar red\nproperty uchar green\nproperty uchar blue\nelement face 1\nproperty list uchar int vertex_indices\nend_header\n`;
  const v = [[0, 0, 0, 255, 0, 0], [2, 0, 0, 0, 255, 0], [2, 3, 0, 0, 0, 255], [0, 3, 1.5, 9, 9, 9]];
  const bin = (le) => { const d = new DataView(new ArrayBuffer(4 * 15 + 17)); let p = 0; for (const r of v) { for (let i = 0; i < 3; i++) { d.setFloat32(p, r[i], le); p += 4; } for (let i = 3; i < 6; i++) d.setUint8(p++, r[i]); } d.setUint8(p++, 4); for (const i of [0, 1, 2, 3]) { d.setInt32(p, i, le); p += 4; } return bytes(d); };
  const all = [parsePLY(enc(`${head('ascii')}${v.map((r) => r.join(' ')).join('\n')}\n4 0 1 2 3\n`)), parsePLY(cat(enc(head('binary_little_endian')), bin(true))), parsePLY(cat(enc(head('binary_big_endian')), bin(false)))];
  for (const m of all) { near(m.pos, v.flatMap((r) => r.slice(0, 3))); assert.deepEqual([...m.idx], [0, 1, 2, 0, 2, 3]); assert.deepEqual([...m.col], v.flatMap((r) => r.slice(3))); }
});

test('STL: binärt och text, med hörnen hopslagna', () => {
  const tris = [[[0, 0, 0], [1, 0, 0], [0, 1, 0]], [[1, 0, 0], [1, 1, 0], [0, 1, 0]]], d = new DataView(new ArrayBuffer(84 + 100)); d.setUint32(80, 2, true);
  tris.forEach((t, i) => t.flat().forEach((x, j) => d.setFloat32(84 + i * 50 + 12 + j * 4, x, true)));
  const txt = `solid a\n${tris.map((t) => `facet normal 0 0 1\nouter loop\n${t.map((p) => `vertex ${p.join(' ')}`).join('\n')}\nendloop\nendfacet`).join('\n')}\nendsolid`;
  for (const m of [parseSTL(bytes(d)), parseSTL(enc(txt))]) { assert.equal(m.pos.length, 12); assert.deepEqual([...m.idx], [0, 1, 2, 1, 3, 2]); }
});

const glb = (extra = {}) => {
  const bin = new DataView(new ArrayBuffer(36 + 24 + 8 + 4)); [0, 0, 0, 1, 0, 0, 0, 1, 0].forEach((v, i) => bin.setFloat32(i * 4, v, true)); [0, 0, 1, 0, 0, 1].forEach((v, i) => bin.setFloat32(36 + i * 4, v, true)); [0, 1, 2].forEach((v, i) => bin.setUint16(60 + i * 2, v, true)); [1, 2, 3, 4].forEach((v, i) => bin.setUint8(68 + i, v));
  const json = { asset: { version: '2.0' }, scenes: [{ nodes: [0] }], nodes: [{ translation: [10, 0, 0], children: [1] }, { mesh: 0, scale: [2, 2, 2], rotation: [0, 0, Math.SQRT1_2, Math.SQRT1_2] }], meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, indices: 2, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }], textures: [{ source: 0 }], images: [{ bufferView: 3, mimeType: 'image/png' }], buffers: [{ byteLength: 72 }],
    bufferViews: [{ buffer: 0, byteLength: 36 }, { buffer: 0, byteOffset: 36, byteLength: 24 }, { buffer: 0, byteOffset: 60, byteLength: 6 }, { buffer: 0, byteOffset: 68, byteLength: 4 }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' }, { bufferView: 1, componentType: 5126, count: 3, type: 'VEC2' }, { bufferView: 2, componentType: 5123, count: 3, type: 'SCALAR' }], ...extra };
  let j = enc(JSON.stringify(json)); j = cat(j, enc(' '.repeat((4 - (j.length % 4)) % 4))); const h = new DataView(new ArrayBuffer(20)), b = new DataView(new ArrayBuffer(8));
  h.setUint32(0, 0x46546c67, true); h.setUint32(4, 2, true); h.setUint32(8, 28 + j.length + 72, true); h.setUint32(12, j.length, true); h.setUint32(16, 0x4e4f534a, true); b.setUint32(0, 72, true); b.setUint32(4, 0x004e4942, true);
  return cat(bytes(h), j, bytes(b), bytes(bin));
};
test('GLB: noder flyttar, vrider och skalar, och bilden följer med', () => {
  const m = parseGLTF(glb()); near(m.pos, [10, 0, 0, 10, 2, 0, 8, 0, 0]); near(m.uv, [0, 0, 1, 0, 0, 1]); assert.deepEqual([...m.idx], [0, 1, 2]); assert.equal(m.groups[0].image.size, 4); assert.equal(m.groups[0].image.type, 'image/png');
  assert.throws(() => parseGLTF(glb({ extensionsRequired: ['KHR_draco_mesh_compression'] })), /Draco/);
});

function zip(entries) {
  const parts = [], dir = []; let at = 0;
  for (const [name, data, method] of entries) {
    const n = enc(name), raw = method ? new Uint8Array(deflateRawSync(data)) : data, h = new DataView(new ArrayBuffer(30)), c = new DataView(new ArrayBuffer(46));
    h.setUint32(0, 0x04034b50, true); h.setUint16(8, method, true); h.setUint32(18, raw.length, true); h.setUint32(22, data.length, true); h.setUint16(26, n.length, true);
    c.setUint32(0, 0x02014b50, true); c.setUint16(10, method, true); c.setUint32(20, raw.length, true); c.setUint32(24, data.length, true); c.setUint16(28, n.length, true); c.setUint32(42, at, true);
    parts.push(bytes(h), n, raw); dir.push(bytes(c), n); at += 30 + n.length + raw.length;
  }
  const d = cat(...dir), e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(10, entries.length, true); e.setUint32(12, d.length, true); e.setUint32(16, at, true);
  return cat(...parts, d, bytes(e));
}
test('zip med OBJ, okomprimerat och komprimerat', async () => {
  const m = await loadModel([file('skanning.zip', zip([['__MACOSX/._a.obj', enc('skräp'), 0], ['mapp/huvud.obj', enc(objText(grid())), 8], ['mapp/läs mig.txt', enc('hej'), 0]]))]);
  assert.equal(m.name, 'huvud.obj'); assert.equal(m.idx.length, 14 * 14 * 6);
});

test('begripliga fel för filer som inte går att använda', async () => {
  const fails = (files, re) => assert.rejects(loadModel(files), (e) => e instanceof ModelError && re.test(e.message));
  await fails([file('a.usdz', zip([['a.usdc', enc('PXR-USDC'), 0]]))], /USDZ/);
  await fails([file('bild.jpg', new Uint8Array(20))], /ingen 3D-modell/);
  await fails([file('a.glb', enc('glTF trasig fil som slutar här'))], /gick inte att läsa|skadad/);
  await fails([file('a.obj', enc('v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n'))], /ingen 3D-yta/);
  await fails([file('a.obj', enc(Array.from({ length: 1200 }, (_, i) => `v ${i} 0 0`).join('\n')))], /punktmoln/);
});

test('hörn på samma plats får samma normal, och trasiga hörn tas bort', async () => {
  const pos = Float32Array.from([0, 0, 0, 100, 0, 0, 0, 100, 0, 100, 0, 0, 100, 0, 100, 0, 100, 0]), rep = weld(pos), n = normals(pos, Uint32Array.from([0, 1, 2, 3, 4, 5]), rep);
  assert.equal(rep[3], 1); assert.equal(rep[5], 2); near(n.slice(3, 6), n.slice(9, 12)); near([Math.hypot(...n.slice(3, 6))], [1]);
  const g = grid(); g.v[5][2] = NaN; const m = await loadModel([file('a.obj', enc(objText(g).replace('NaN', 'nan')))]); assert.ok(m.pos.every(Number.isFinite));
});
