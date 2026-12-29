export const ROUND_MS = 25000;
export const GRACE_MS = 4000;
export const MAX_DRAW_BYTES = 64 * 1024;
export const MAX_MESSAGE_BYTES = 70 * 1024;
export const MAX_STROKES = 240;
export const MAX_POINTS = 4000;
export const REACTIONS = ['笑った','うまい','謎すぎる','好き'];
export const REASONS = ['inappropriate','personal_info','harassment','other'];
export const MODES = ['open','invite-only','closed'];
const encoder = new TextEncoder();
export const bytes = s => encoder.encode(s).length;
export const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
export function validateDrawing(v) {
  if (!Array.isArray(v) || v.length > MAX_STROKES) throw new Error('描画データが大きすぎます');
  let count = 0;
  const normalized = v.map(s => {
    if (!isObject(s) || !['p','e'].includes(s.t) || ![5,12,25].includes(s.w) || typeof s.c !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(s.c) || !Array.isArray(s.p) || !s.p.length) throw new Error('描画の形式が正しくありません');
    count += s.p.length;
    if (count > MAX_POINTS) throw new Error('描画データが大きすぎます');
    const p = s.p.map(x => {
      if (!Array.isArray(x) || x.length !== 2 || x.some(n => typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > 1)) throw new Error('描画座標が正しくありません');
      return x.map(n => Math.round(n * 10000) / 10000);
    });
    return {t:s.t,c:s.c.toLowerCase(),w:s.w,p};
  });
  if (bytes(JSON.stringify(normalized)) > MAX_DRAW_BYTES) throw new Error('描画データが大きすぎます');
  return normalized;
}
export function parseMessage(raw) {
  if (typeof raw !== 'string' || raw.length > MAX_MESSAGE_BYTES || bytes(raw) > MAX_MESSAGE_BYTES) throw new Error('送信データが大きすぎます');
  const m = JSON.parse(raw);
  if (!isObject(m) || typeof m.type !== 'string') throw new Error('送信形式が正しくありません');
  return m;
}
export const pairKey = (a,b) => [a,b].sort().join(':');
export const codePattern = /^[A-HJ-NP-Z2-9]{8}$/;
export const sidPattern = /^[a-f0-9]{64}$/;
export function randomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bag = crypto.getRandomValues(new Uint8Array(8));
  return [...bag].map(n => chars[n % chars.length]).join('');
}
export function randomId() { return [...crypto.getRandomValues(new Uint8Array(32))].map(n=>n.toString(16).padStart(2,'0')).join(''); }
