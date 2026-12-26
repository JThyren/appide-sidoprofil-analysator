// Läser brännvidden (35 mm-ekvivalent) ur en JPEG, för att kunna varna för vidvinkel.
export function focal35(buf) {
  try {
    const v = new DataView(buf);
    if (v.getUint16(0) !== 0xffd8) return null;
    let o = 2;
    while (o + 4 < v.byteLength) {
      const mark = v.getUint16(o), len = v.getUint16(o + 2);
      if (mark === 0xffe1 && v.getUint32(o + 4) === 0x45786966) return readTiff(v, o + 10);
      if ((mark & 0xff00) !== 0xff00 || mark === 0xffda) return null;
      o += 2 + len;
    }
  } catch { /* trasig EXIF: låtsas att den saknas */ }
  return null;
}

function readTiff(v, t) {
  const le = v.getUint16(t) === 0x4949;
  const dir = (off) => {
    const n = v.getUint16(t + off, le), e = {};
    for (let i = 0; i < n; i++) {
      const p = t + off + 2 + i * 12, type = v.getUint16(p + 2, le);
      e[v.getUint16(p, le)] = type === 3 ? v.getUint16(p + 8, le) : v.getUint32(p + 8, le);
    }
    return e;
  };
  const sub = dir(v.getUint32(t + 4, le))[0x8769];
  return (sub && dir(sub)[0xa405]) || null;
}
