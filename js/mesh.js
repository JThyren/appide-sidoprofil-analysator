// Läser 3D-skanningar: OBJ (med MTL och bild), GLB/GLTF, PLY, STL och ZIP med något av dem.
// Allt tolkas på enheten, utan bibliotek.
//
// Resultat: { pos, idx, uv, col, groups: [{ start, count, image, color }] }
//   pos   Float32Array, xyz per hörn i filens egen enhet
//   uv    Float32Array eller null, med v nedåt (bildens första rad är v = 0)
//   col   Uint8Array rgb per hörn, eller null
//   image Blob eller null. Avkodas först när modellen ska ritas.

export class ModelError extends Error {}

const text = (bytes) => new TextDecoder().decode(bytes);
const base = (name) => decodeURIComponent(name.replace(/\\/g, '/').split('/').pop()).toLowerCase();
const ext = (name) => (/\.([a-z0-9]+)$/.exec(base(name)) || [])[1] || '';
const IMAGE = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const imageBlob = (f) => (f ? new Blob([f.bytes], { type: IMAGE[ext(f.name)] || 'image/jpeg' }) : null);

// ---------- ZIP ----------

async function inflate(bytes) {
  const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

const MAX_UNPACKED = 700e6;
export async function unzip(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new ModelError('Zip-filen är skadad.');
  const out = []; let p = v.getUint32(end + 16, true), total = 0;
  for (let i = v.getUint16(end + 10, true); i > 0; i--) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new ModelError('Zip-filen är skadad.');
    const method = v.getUint16(p + 10, true), packed = v.getUint32(p + 20, true), size = v.getUint32(p + 24, true), n = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true);
    const name = text(bytes.subarray(p + 46, p + 46 + n));
    p += 46 + n + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    if (name.endsWith('/') || name.startsWith('__MACOSX') || base(name).startsWith('.')) continue;
    if ((total += size) > MAX_UNPACKED) throw new ModelError('Zip-filen är för stor för att öppnas här.');
    const from = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), raw = bytes.subarray(from, from + packed);
    if (method !== 0 && method !== 8) continue;
    out.push({ name, bytes: method ? await inflate(raw) : raw });
  }
  return out;
}

// ---------- OBJ ----------

// Läser tal direkt ur bytes. Skanningar kan ha miljontals rader, så texten delas aldrig upp i strängar.
function reader(b) {
  const r = {
    i: 0,
    blank() { while (b[r.i] === 32 || b[r.i] === 9 || b[r.i] === 13) r.i++; },
    eol() { r.blank(); return r.i >= b.length || b[r.i] === 10; },
    skip() { while (r.i < b.length && b[r.i] !== 10) r.i++; r.i++; },
    word() { r.blank(); const s = r.i; while (r.i < b.length && b[r.i] > 32) r.i++; return text(b.subarray(s, r.i)); },
    rest() { r.blank(); const s = r.i; while (r.i < b.length && b[r.i] !== 10) r.i++; return text(b.subarray(s, r.i)).trim(); },
    int() { let n = 0, neg = false; if (b[r.i] === 45) { neg = true; r.i++; } while (b[r.i] >= 48 && b[r.i] <= 57) n = n * 10 + b[r.i++] - 48; return neg ? -n : n; },
    num() {
      r.blank();
      let s = 1, n = 0, e = 0;
      if (b[r.i] === 45) { s = -1; r.i++; } else if (b[r.i] === 43) r.i++;
      if (!((b[r.i] >= 48 && b[r.i] <= 57) || b[r.i] === 46)) { r.word(); return NaN; }
      while (b[r.i] >= 48 && b[r.i] <= 57) n = n * 10 + b[r.i++] - 48;
      if (b[r.i] === 46) { r.i++; while (b[r.i] >= 48 && b[r.i] <= 57) { n = n * 10 + b[r.i++] - 48; e--; } }
      if ((b[r.i] | 32) === 101) { r.i++; if (b[r.i] === 43) r.i++; e += r.int(); }
      return s * (e < 0 ? n / 10 ** -e : n * 10 ** e);
    },
  };
  return r;
}

function parseMTL(bytes) {
  const out = new Map(); let m = null;
  for (const line of text(bytes).split('\n')) {
    const [key, ...rest] = line.trim().split(/\s+/);
    if (key === 'newmtl') out.set(rest.join(' '), (m = { color: null, map: null }));
    else if (m && key === 'Kd') m.color = rest.slice(0, 3).map((x) => Math.round(Math.max(0, Math.min(1, +x || 0)) * 255));
    // Bildnamnet står sist, efter eventuella inställningar som "-s 1 1 1".
    else if (m && key === 'map_Kd') m.map = rest.join(' ').replace(/^(-\w+\s+([\d.\-]+\s+)*)+/, '');
  }
  return out;
}

export function parseOBJ(bytes, files = []) {
  const r = reader(bytes), v = [], vc = [], vt = [], tri = [], ids = new Map();
  const vi = [], ti = [], groups = [], mats = new Map();
  const find = (name) => files.find((f) => base(f.name) === base(name));
  const corner = (a, t) => {
    const key = a * 67108864 + t + 1; let k = ids.get(key);
    if (k === undefined) { k = vi.length; ids.set(key, k); vi.push(a); ti.push(t); }
    return k;
  };
  let mat = '';
  const open = () => { const last = groups.at(-1); if (last && last.start === tri.length) { last.mat = mat; return; } groups.push({ start: tri.length, mat }); };
  open();
  while (r.i < bytes.length) {
    r.blank();
    const c = bytes[r.i], d = bytes[r.i + 1];
    if (c === 118 && d <= 32) {
      r.i++; v.push(r.num(), r.num(), r.num());
      const x = []; while (!r.eol() && x.length < 4) x.push(r.num());
      if (x.length >= 3) { while (vc.length < v.length - 3) vc.push(200); vc.push(x[0], x[1], x[2]); }
    } else if (c === 118 && d === 116) { r.i += 2; vt.push(r.num(), 1 - r.num()); } else if (c === 102 && d <= 32) {
      r.i++; let first = -1, prev = -1;
      while (!r.eol()) {
        const s = r.i; let a = r.int(), t = 0;
        if (bytes[r.i] === 47) { r.i++; if (bytes[r.i] !== 47) t = r.int(); }
        while (bytes[r.i] > 32) r.i++;
        if (r.i === s) break;
        a = a < 0 ? v.length / 3 + a : a - 1; t = t < 0 ? vt.length / 2 + t : t - 1;
        const k = corner(a, t);
        if (first < 0) first = k; else { if (prev >= 0) tri.push(first, prev, k); prev = k; }
      }
    } else if (c === 117 || c === 109) {
      const key = r.word();
      if (key === 'usemtl') { mat = r.rest(); open(); } else if (key === 'mtllib') { const f = find(r.rest()); if (f) for (const [k, m] of parseMTL(f.bytes)) mats.set(k, m); }
    }
    r.skip();
  }
  const n = vi.length, pos = new Float32Array(n * 3), uv = vt.length ? new Float32Array(n * 2) : null, col = vc.length ? new Uint8Array(n * 3) : null;
  const k255 = vc.some((x) => x > 1) ? 1 : 255;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < 3; j++) { pos[i * 3 + j] = v[vi[i] * 3 + j]; if (col) col[i * 3 + j] = Math.round((vc[vi[i] * 3 + j] ?? 200 / k255) * k255); }
    if (uv && ti[i] >= 0) { uv[i * 2] = vt[ti[i] * 2]; uv[i * 2 + 1] = vt[ti[i] * 2 + 1]; }
  }
  // Saknas MTL-filen men det följde med en enda bild är det den som hör till.
  const pics = files.filter((f) => IMAGE[ext(f.name)]), only = pics.length === 1 && uv ? pics[0] : null;
  return {
    pos, uv, col, idx: Uint32Array.from(tri), points: v.length / 3,
    groups: groups.map((g, i) => {
      const m = mats.get(g.mat), f = (m?.map && find(m.map)) || only;
      return { start: g.start, count: (groups[i + 1]?.start ?? tri.length) - g.start, image: imageBlob(f), color: f ? null : m?.color ?? null };
    }).filter((g) => g.count),
  };
}

// ---------- PLY ----------

const PLY_TYPES = { char: ['getInt8', 1], int8: ['getInt8', 1], uchar: ['getUint8', 1], uint8: ['getUint8', 1], short: ['getInt16', 2], int16: ['getInt16', 2], ushort: ['getUint16', 2], uint16: ['getUint16', 2], int: ['getInt32', 4], int32: ['getInt32', 4], uint: ['getUint32', 4], uint32: ['getUint32', 4], float: ['getFloat32', 4], float32: ['getFloat32', 4], double: ['getFloat64', 8], float64: ['getFloat64', 8] };

export function parsePLY(bytes, files = []) {
  const head = text(bytes.subarray(0, Math.min(bytes.length, 65536))), m = /end_header\r?\n/.exec(head);
  if (!m) throw new ModelError('PLY-filen är skadad.');
  const elements = []; let format = 'ascii', picture = null;
  for (const line of head.slice(0, m.index).split(/\r?\n/)) {
    const w = line.trim().split(/\s+/);
    if (w[0] === 'format') format = w[1];
    else if (w[0] === 'comment' && /^texturefile$/i.test(w[1])) picture = w.slice(2).join(' ');
    else if (w[0] === 'element') elements.push({ name: w[1], count: +w[2], props: [] });
    else if (w[0] === 'property') elements.at(-1).props.push(w[1] === 'list' ? { list: PLY_TYPES[w[2]], type: PLY_TYPES[w[3]], name: w[4] } : { type: PLY_TYPES[w[1]], real: /float|double/.test(w[1]), name: w[2] });
  }
  const from = new TextEncoder().encode(head.slice(0, m.index + m[0].length)).length;
  let read;
  if (format === 'ascii') {
    const r = reader(bytes); r.i = from;
    read = () => { while (bytes[r.i] === 10 || bytes[r.i] === 13 || bytes[r.i] === 32) r.i++; return r.num(); };
  } else {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), le = format === 'binary_little_endian'; let p = from;
    read = ([fn, size]) => { const x = dv[fn](p, le); p += size; return x; };
  }
  let pos = null, col = null, uv = null, wedge = null; const tri = [];
  for (const e of elements) {
    if (e.name === 'vertex') {
      const at = (...names) => e.props.findIndex((q) => names.includes(q.name));
      const P = ['x', 'y', 'z'].map((k) => at(k)), C = [['red', 'r', 'diffuse_red'], ['green', 'g', 'diffuse_green'], ['blue', 'b', 'diffuse_blue']].map((k) => at(...k)), T = [at('s', 'u', 'texture_u'), at('t', 'v', 'texture_v')];
      pos = new Float32Array(e.count * 3); col = C.every((i) => i >= 0) ? new Uint8Array(e.count * 3) : null; uv = T.every((i) => i >= 0) ? new Float32Array(e.count * 2) : null;
      const row = new Float64Array(e.props.length), k = col && e.props[C[0]].real ? 255 : 1;
      for (let i = 0; i < e.count; i++) {
        for (let j = 0; j < row.length; j++) row[j] = read(e.props[j].type);
        for (let j = 0; j < 3; j++) { pos[i * 3 + j] = row[P[j]]; if (col) col[i * 3 + j] = Math.max(0, Math.min(255, row[C[j]] * k)); }
        if (uv) { uv[i * 2] = row[T[0]]; uv[i * 2 + 1] = 1 - row[T[1]]; }
      }
    } else {
      for (let i = 0; i < e.count; i++) {
        let face = null, tex = null;
        for (const q of e.props) {
          if (!q.list) { read(q.type); continue; }
          const list = Array.from({ length: read(q.list) }, () => read(q.type));
          if (/^vertex_ind/.test(q.name)) face = list; else if (q.name === 'texcoord') tex = list;
        }
        if (e.name !== 'face' || !face) continue;
        for (let j = 2; j < face.length; j++) { tri.push(face[0], face[j - 1], face[j]); if (tex) (wedge ??= []).push(...[0, j - 1, j].flatMap((c) => [tex[c * 2], 1 - tex[c * 2 + 1]])); }
      }
    }
  }
  if (!pos) throw new ModelError('PLY-filen innehåller inga punkter.');
  let idx = Uint32Array.from(tri);
  if (wedge && wedge.length === idx.length * 2) {
    // MeshLab lägger bildkoordinaterna per hörn i varje yta, så hörnen får delas upp.
    const p2 = new Float32Array(idx.length * 3), c2 = col && new Uint8Array(idx.length * 3);
    idx.forEach((a, i) => { for (let j = 0; j < 3; j++) { p2[i * 3 + j] = pos[a * 3 + j]; if (c2) c2[i * 3 + j] = col[a * 3 + j]; } });
    pos = p2; col = c2; uv = Float32Array.from(wedge); idx = idx.map((_, i) => i);
  }
  const pics = files.filter((f) => IMAGE[ext(f.name)]), pic = uv && ((picture && pics.find((f) => base(f.name) === base(picture))) || (pics.length === 1 ? pics[0] : null));
  return { pos, idx, uv, col, groups: [{ start: 0, count: idx.length, image: imageBlob(pic), color: null }] };
}

// ---------- STL ----------

export function parseSTL(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), n = bytes.length >= 84 ? dv.getUint32(80, true) : 0;
  let pos;
  if (n && bytes.length >= 84 + n * 50 && bytes.length < 84 + n * 50 + 512) {
    pos = new Float32Array(n * 9);
    for (let i = 0; i < n; i++) for (let j = 0; j < 9; j++) pos[i * 9 + j] = dv.getFloat32(84 + i * 50 + 12 + j * 4, true);
  } else {
    pos = Float32Array.from([...text(bytes).matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g)].flatMap((m) => [+m[1], +m[2], +m[3]]));
  }
  // STL upprepar varje hörn. Slå ihop dem så att ytan blir sammanhängande.
  const rep = weld(pos), seen = new Map(), out = [], idx = new Uint32Array(rep.length);
  rep.forEach((a, i) => { let k = seen.get(a); if (k === undefined) { k = out.length / 3; seen.set(a, k); out.push(pos[a * 3], pos[a * 3 + 1], pos[a * 3 + 2]); } idx[i] = k; });
  return { pos: Float32Array.from(out), idx, uv: null, col: null, groups: [{ start: 0, count: idx.length, image: null, color: null }] };
}

// ---------- GLB och GLTF ----------

const mul4 = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
function nodeMatrix(n) {
  if (n.matrix) return n.matrix;
  const [x, y, z, w] = n.rotation || [0, 0, 0, 1], [a, b, c] = n.scale || [1, 1, 1], [tx, ty, tz] = n.translation || [0, 0, 0];
  return [(1 - 2 * (y * y + z * z)) * a, 2 * (x * y + z * w) * a, 2 * (x * z - y * w) * a, 0, 2 * (x * y - z * w) * b, (1 - 2 * (x * x + z * z)) * b, 2 * (y * z + x * w) * b, 0, 2 * (x * z + y * w) * c, 2 * (y * z - x * w) * c, (1 - 2 * (x * x + y * y)) * c, 0, tx, ty, tz, 1];
}
const GL_TYPES = { 5120: [Int8Array, 127], 5121: [Uint8Array, 255], 5122: [Int16Array, 32767], 5123: [Uint16Array, 65535], 5125: [Uint32Array, 1], 5126: [Float32Array, 1] };
const GL_SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

export function parseGLTF(bytes, files = []) {
  let json, bin = null;
  if (text(bytes.subarray(0, 4)) === 'glTF') {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (let p = 12; p + 8 <= bytes.length;) {
      const len = v.getUint32(p, true), type = v.getUint32(p + 4, true), chunk = bytes.subarray(p + 8, p + 8 + len);
      if (type === 0x4e4f534a) json = JSON.parse(text(chunk)); else if (type === 0x004e4942) bin = chunk;
      p += 8 + len;
    }
  } else json = JSON.parse(text(bytes));
  if (!json) throw new ModelError('GLB-filen är skadad.');
  if ((json.extensionsRequired || []).some((e) => /draco|meshopt/i.test(e))) throw new ModelError('Filen är komprimerad på ett sätt som appen inte kan läsa (Draco eller Meshopt). Exportera utan komprimering, eller som OBJ.');
  const load = (uri) => {
    const d = /^data:[^,]*;base64,/.exec(uri);
    if (d) return Uint8Array.from(atob(uri.slice(d[0].length)), (c) => c.charCodeAt(0));
    const f = files.find((q) => base(q.name) === base(uri));
    if (!f) throw new ModelError(`Filen ${base(uri)} saknas. Välj alla filer som hör till skanningen samtidigt.`);
    return f.bytes;
  };
  const buffers = (json.buffers || []).map((b) => (b.uri ? load(b.uri) : bin));
  const view = (i) => { const b = json.bufferViews[i], at = b.byteOffset || 0; return { bytes: buffers[b.buffer].subarray(at, at + b.byteLength), stride: b.byteStride || 0 }; };
  // Alla värden som vanliga tal, i en tät lista.
  const read = (i, wide) => {
    const a = json.accessors[i], [T, max] = GL_TYPES[a.componentType], n = GL_SIZE[a.type], out = new (wide ? Uint32Array : Float32Array)(a.count * n);
    if (a.bufferView == null) return { data: out, n, count: a.count };
    const { bytes: b, stride } = view(a.bufferView), size = T.BYTES_PER_ELEMENT, step = stride || size * n, dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const get = { 1: T === Int8Array ? 'getInt8' : 'getUint8', 2: T === Int16Array ? 'getInt16' : 'getUint16', 4: T === Float32Array ? 'getFloat32' : 'getUint32' }[size], k = a.normalized ? 1 / max : 1;
    for (let e = 0, p = a.byteOffset || 0; e < a.count; e++, p += step) for (let j = 0; j < n; j++) out[e * n + j] = dv[get](p + j * size, true) * k;
    return { data: out, n, count: a.count };
  };
  const images = new Map(), picture = (texture) => {
    const t = json.textures?.[texture?.index], src = t?.source ?? t?.extensions?.EXT_texture_webp?.source, im = json.images?.[src];
    if (!im) return null;
    if (!images.has(src)) images.set(src, new Blob([im.uri ? load(im.uri) : view(im.bufferView).bytes], { type: im.mimeType || 'image/jpeg' }));
    return images.get(src);
  };
  const parts = [];
  const walk = (i, parent, depth) => {
    const node = json.nodes[i], m = mul4(parent, nodeMatrix(node));
    if (node.mesh != null) for (const prim of json.meshes[node.mesh].primitives) {
      if ((prim.mode ?? 4) !== 4 || prim.attributes.POSITION == null) continue;
      const P = read(prim.attributes.POSITION), mat = json.materials?.[prim.material], pbr = mat?.pbrMetallicRoughness || mat?.extensions?.KHR_materials_pbrSpecularGlossiness || {}, tex = pbr.baseColorTexture || pbr.diffuseTexture;
      const set = tex?.extensions?.KHR_texture_transform?.texCoord ?? tex?.texCoord ?? 0, uvAt = prim.attributes[`TEXCOORD_${set}`];
      const flip = m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]) < 0;
      const p = P.data; for (let k = 0; k < p.length; k += 3) { const [x, y, z] = [p[k], p[k + 1], p[k + 2]]; for (let r = 0; r < 3; r++) p[k + r] = m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r]; }
      const idx = prim.indices != null ? read(prim.indices, true).data : Uint32Array.from({ length: P.count }, (_, k) => k);
      if (flip) for (let k = 0; k < idx.length; k += 3) [idx[k + 1], idx[k + 2]] = [idx[k + 2], idx[k + 1]];
      const f = pbr.baseColorFactor || pbr.diffuseFactor, image = uvAt != null ? picture(tex) : null;
      const tt = tex?.extensions?.KHR_texture_transform, uv = uvAt != null ? read(uvAt).data : null;
      if (uv && tt) { const [sx, sy] = tt.scale || [1, 1], [ox, oy] = tt.offset || [0, 0]; for (let k = 0; k < uv.length; k += 2) { uv[k] = uv[k] * sx + ox; uv[k + 1] = uv[k + 1] * sy + oy; } }
      // Färgfaktorer är linjära i GLTF, men ritas som vanlig bildfärg här.
      parts.push({ pos: p, idx, uv, col: prim.attributes.COLOR_0 != null ? read(prim.attributes.COLOR_0) : null, image, color: !image && f ? f.slice(0, 3).map((x) => Math.round(255 * x ** (1 / 2.2))) : null });
    }
    if (depth < 32) for (const c of node.children || []) walk(c, m, depth + 1);
  };
  const id = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  for (const i of json.scenes?.[json.scene || 0]?.nodes ?? (json.nodes || []).map((_, k) => k)) walk(i, id, 0);

  const nv = parts.reduce((s, q) => s + q.pos.length / 3, 0), ni = parts.reduce((s, q) => s + q.idx.length, 0);
  const pos = new Float32Array(nv * 3), idx = new Uint32Array(ni), uv = parts.some((q) => q.uv) ? new Float32Array(nv * 2) : null, col = parts.some((q) => q.col) ? new Uint8Array(nv * 3).fill(255) : null, groups = [];
  let v = 0, k = 0;
  for (const q of parts) {
    pos.set(q.pos, v * 3); if (q.uv) uv.set(q.uv, v * 2);
    if (q.col) for (let e = 0; e < q.col.count; e++) for (let j = 0; j < 3; j++) col[(v + e) * 3 + j] = Math.round(255 * Math.min(1, q.col.data[e * q.col.n + j]) ** (1 / 2.2));
    for (let e = 0; e < q.idx.length; e++) idx[k + e] = q.idx[e] + v;
    groups.push({ start: k, count: q.idx.length, image: q.image, color: q.color });
    v += q.pos.length / 3; k += q.idx.length;
  }
  return { pos, idx, uv, col, groups };
}

// ---------- Gemensamt ----------

// Hörn på samma plats får samma nummer: rep[i] är det första hörnet där.
export function weld(pos) {
  const n = pos.length / 3; let lo = Infinity, hi = -Infinity;
  for (const x of pos) { if (x < lo) lo = x; if (x > hi) hi = x; }
  const k = 1 / ((hi - lo || 1) * 2e-6), rep = new Uint32Array(n);
  let size = 1; while (size < n * 2) size *= 2;
  const table = new Int32Array(size).fill(-1);
  const q = (i) => Math.round((pos[i] - lo) * k);
  for (let i = 0; i < n; i++) {
    const a = q(i * 3), b = q(i * 3 + 1), c = q(i * 3 + 2);
    let h = (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791)) & (size - 1);
    for (;;) {
      const j = table[h];
      if (j < 0) { table[h] = i; rep[i] = i; break; }
      if (q(j * 3) === a && q(j * 3 + 1) === b && q(j * 3 + 2) === c) { rep[i] = j; break; }
      h = (h + 1) & (size - 1);
    }
  }
  return rep;
}

export function normals(pos, idx, rep, out = new Float32Array(pos.length)) {
  out.fill(0);
  for (let t = 0; t < idx.length; t += 3) {
    const i = idx[t] * 3, j = idx[t + 1] * 3, k = idx[t + 2] * 3;
    const ax = pos[j] - pos[i], ay = pos[j + 1] - pos[i + 1], az = pos[j + 2] - pos[i + 2], bx = pos[k] - pos[i], by = pos[k + 1] - pos[i + 1], bz = pos[k + 2] - pos[i + 2];
    const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx;
    for (const v of [rep[idx[t]] * 3, rep[idx[t + 1]] * 3, rep[idx[t + 2]] * 3]) { out[v] += x; out[v + 1] += y; out[v + 2] += z; }
  }
  for (let v = 0; v < rep.length; v++) {
    const r = rep[v] * 3, i = v * 3;
    if (r === i) { const l = Math.hypot(out[i], out[i + 1], out[i + 2]) || 1; out[i] /= l; out[i + 1] /= l; out[i + 2] /= l; } else { out[i] = out[r]; out[i + 1] = out[r + 1]; out[i + 2] = out[r + 2]; }
  }
  return out;
}

// Tar bort trasiga trianglar och kastar om filen inte går att använda.
export function check(mesh) {
  const { pos, idx } = mesh, n = pos.length / 3, bad = new Uint8Array(n);
  let any = false;
  for (let i = 0; i < n; i++) if (!Number.isFinite(pos[i * 3] + pos[i * 3 + 1] + pos[i * 3 + 2])) { bad[i] = 1; pos[i * 3] = pos[i * 3 + 1] = pos[i * 3 + 2] = 0; any = true; }
  for (let t = 0; t < idx.length; t += 3) if (idx[t] >= n || idx[t + 1] >= n || idx[t + 2] >= n || (any && (bad[idx[t]] || bad[idx[t + 1]] || bad[idx[t + 2]]))) idx[t] = idx[t + 1] = idx[t + 2] = 0;
  if (any && idx.length) { const g = idx.find((k) => !bad[k]) ?? 0; for (let i = 0; i < n; i++) if (bad[i]) for (let j = 0; j < 3; j++) pos[i * 3 + j] = pos[g * 3 + j]; }
  if (idx.length > 9e6) throw new ModelError('Modellen har över 3 miljoner ytor. Exportera den med färre, till exempel 500 000.');
  if (idx.length < 300) throw new ModelError((mesh.points ?? n) > 1000 && !idx.length ? 'Filen är ett punktmoln utan ytor. Exportera skanningen som en modell (mesh).' : 'Filen innehåller ingen 3D-yta som går att visa.');
  return mesh;
}

const HELP = 'Välj en OBJ-, GLB-, PLY- eller STL-fil, eller en zip med någon av dem.';
export async function loadModel(list) {
  let files = [];
  for (const f of list) {
    const bytes = new Uint8Array(await f.arrayBuffer()), zip = bytes[0] === 0x50 && bytes[1] === 0x4b;
    if (ext(f.name) === 'usdz' || text(bytes.subarray(0, 8)) === 'PXR-USDC') throw new ModelError('USDZ går inte att läsa här. Exportera skanningen som OBJ eller GLB i stället.');
    if (zip) files.push(...await unzip(bytes)); else files.push({ name: f.name, bytes });
  }
  const kind = (f) => {
    const m = text(f.bytes.subarray(0, 4));
    return m === 'glTF' ? 'glb' : m.startsWith('ply') ? 'ply' : ext(f.name);
  };
  const parse = { glb: parseGLTF, gltf: parseGLTF, obj: parseOBJ, ply: parsePLY, stl: parseSTL };
  const order = Object.keys(parse), main = files.filter((f) => parse[kind(f)]).sort((a, b) => order.indexOf(kind(a)) - order.indexOf(kind(b)) || b.bytes.length - a.bytes.length)[0];
  if (!main) throw new ModelError(files.some((f) => /^usd/.test(ext(f.name))) ? 'USDZ går inte att läsa här. Exportera skanningen som OBJ eller GLB i stället.' : `Det finns ingen 3D-modell bland filerna. ${HELP}`);
  let mesh;
  try { mesh = parse[kind(main)](main.bytes, files); } catch (e) {
    if (e instanceof ModelError) throw e;
    throw new ModelError('Filen gick inte att läsa. Den kan vara skadad eller ofullständig.');
  }
  return { ...check(mesh), name: base(main.name) };
}
