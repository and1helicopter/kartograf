/* ================= Binary encoders ================= */
const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf){ let c = 0xFFFFFFFF; for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function adler32(buf){ let a = 1, b = 0; for (let i = 0; i < buf.length; i++) { a = (a + buf[i]) % 65521; b = (b + a) % 65521; } return ((b << 16) | a) >>> 0; }
async function compress(bytes, format){
  if (typeof CompressionStream === 'undefined') return null;
  try { const out = new Blob([bytes]).stream().pipeThrough(new CompressionStream(format)); return new Uint8Array(await new Response(out).arrayBuffer()); } catch { return null; }
}
function zlibStored(bytes){
  const blocks = Math.max(1, Math.ceil(bytes.length / 65535)); const out = new Uint8Array(2 + bytes.length + blocks * 5 + 4); let o = 0;
  out[o++] = 0x78; out[o++] = 0x01;
  for (let b = 0; b < blocks; b++) { const s = b * 65535, e = Math.min(bytes.length, s + 65535), len = e - s; out[o++] = b === blocks - 1 ? 1 : 0; out[o++] = len & 255; out[o++] = len >> 8; out[o++] = ~len & 255; out[o++] = (~len >> 8) & 255; out.set(bytes.subarray(s, e), o); o += len; }
  const ad = adler32(bytes); out[o++] = ad >>> 24; out[o++] = (ad >>> 16) & 255; out[o++] = (ad >>> 8) & 255; out[o++] = ad & 255; return out;
}
async function encodePNG(w, h, colorType, bitDepth, data, text){
  const ch = colorType === 0 ? 1 : colorType === 2 ? 3 : 4; const stride = w * ch * bitDepth / 8; const raw = new Uint8Array((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    const o = y * (stride + 1) + 1;
    if (bitDepth === 8) raw.set(data.subarray(y * w * ch, (y + 1) * w * ch), o);
    else for (let k = 0; k < w * ch; k++) { const v = data[y * w * ch + k]; raw[o + k * 2] = v >> 8; raw[o + k * 2 + 1] = v & 255; }
  }
  const z = (await compress(raw, 'deflate')) || zlibStored(raw); const chunks = [];
  const chunk = (type, body) => { const c = new Uint8Array(12 + body.length); const dv = new DataView(c.buffer); dv.setUint32(0, body.length); for (let k = 0; k < 4; k++) c[4 + k] = type.charCodeAt(k); c.set(body, 8); dv.setUint32(8 + body.length, crc32(c.subarray(4, 8 + body.length))); chunks.push(c); };
  const ihdr = new Uint8Array(13); const iv = new DataView(ihdr.buffer); iv.setUint32(0, w); iv.setUint32(4, h); ihdr[8] = bitDepth; ihdr[9] = colorType;
  chunk('IHDR', ihdr); if (text) chunk('tEXt', enc.encode(text)); chunk('IDAT', z); chunk('IEND', new Uint8Array(0));
  return concat([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), ...chunks]);
}
function encodeTIFF32(w, h, f32){
  const tags = [[256,4,1,w],[257,4,1,h],[258,3,1,32],[259,3,1,1],[262,3,1,1],[273,4,1,0],[277,3,1,1],[278,4,1,h],[279,4,1,w*h*4],[284,3,1,1],[339,3,1,3]];
  const ifdOff = 8; const ifdSize = 2 + tags.length * 12 + 4; const dataOff = Math.ceil((ifdOff + ifdSize) / 4) * 4; tags[5][3] = dataOff;
  const buf = new ArrayBuffer(dataOff + w * h * 4); const dv = new DataView(buf);
  dv.setUint8(0, 0x49); dv.setUint8(1, 0x49); dv.setUint16(2, 42, true); dv.setUint32(4, ifdOff, true); dv.setUint16(ifdOff, tags.length, true);
  tags.forEach(([tag, type, count, val], k) => { const o = ifdOff + 2 + k * 12; dv.setUint16(o, tag, true); dv.setUint16(o + 2, type, true); dv.setUint32(o + 4, count, true); if (type === 3) dv.setUint16(o + 8, val, true); else dv.setUint32(o + 8, val, true); });
  dv.setUint32(ifdOff + 2 + tags.length * 12, 0, true);
  for (let i = 0; i < w * h; i++) dv.setFloat32(dataOff + i * 4, f32[i], true);
  return new Uint8Array(buf);
}
function concat(parts){ const len = parts.reduce((s, p) => s + p.length, 0); const out = new Uint8Array(len); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; }
const enc = new TextEncoder();
async function buildZip(files){
  const locals = [], centrals = []; let offset = 0; const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  for (const f of files) {
    const name = enc.encode(f.name); const data = typeof f.data === 'string' ? enc.encode(f.data) : f.data; const crc = crc32(data);
    let comp = !f.store && data.length > 256 ? await compress(data, 'deflate-raw') : null; let method = 8; if (!comp || comp.length >= data.length) { comp = data; method = 0; }
    const lh = new Uint8Array(30 + name.length); const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true); lv.setUint16(8, method, true); lv.setUint16(10, dosTime, true); lv.setUint16(12, dosDate, true);
    lv.setUint32(14, crc, true); lv.setUint32(18, comp.length, true); lv.setUint32(22, data.length, true); lv.setUint16(26, name.length, true); lh.set(name, 30);
    const ch = new Uint8Array(46 + name.length); const cv2 = new DataView(ch.buffer);
    cv2.setUint32(0, 0x02014b50, true); cv2.setUint16(4, 20, true); cv2.setUint16(6, 20, true); cv2.setUint16(8, 0x0800, true); cv2.setUint16(10, method, true); cv2.setUint16(12, dosTime, true); cv2.setUint16(14, dosDate, true);
    cv2.setUint32(16, crc, true); cv2.setUint32(20, comp.length, true); cv2.setUint32(24, data.length, true); cv2.setUint16(28, name.length, true); cv2.setUint32(42, offset, true); ch.set(name, 46);
    locals.push(lh, comp); centrals.push(ch); offset += lh.length + comp.length;
  }
  const cdSize = centrals.reduce((s, c) => s + c.length, 0); const end = new Uint8Array(22); const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true); ev.setUint32(12, cdSize, true); ev.setUint32(16, offset, true);
  return new Blob([...locals, ...centrals, end], {type: 'application/zip'});
}
function b64(bytes){ let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); }
function unb64(str){ const s = atob(str); const out = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i); return out; }

