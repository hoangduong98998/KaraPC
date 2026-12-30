// Tiến trình phụ đổi giọng nói thành chữ. Nghe bằng cả hai mô hình tiếng Việt và tiếng Anh rồi trả về hai kết quả. Rảnh ba phút thì tự tắt để trả bộ nhớ.
const fs = require('fs');
const LINGER = 3 * 60 * 1000;
let opening = null, rest = null;
async function open({ runtime, models }) {
  const { createListener, trim, RATE } = await import('./speech.mjs'), ort = require(runtime);
  const listeners = await Promise.all(Object.entries(models).map(async ([lang, m]) => [lang, await createListener(ort, { ...m, tokens: fs.readFileSync(m.tokens, 'utf8') })]));
  return async (pcm) => {
    const x = Float32Array.from(pcm, (v) => v / 32768), cut = trim(x);
    if (!cut) return { seconds: 0, heard: [] };
    const part = x.subarray(...cut), heard = [];
    for (const [lang, listen] of listeners) heard.push({ lang, ...await listen(part) });
    return { seconds: part.length / RATE, heard };
  };
}
process.on('message', async ({ id, pcm, ...set }) => {
  clearTimeout(rest);
  try { opening ??= open(set); const hear = await opening; process.send({ id, ...(pcm ? await hear(pcm) : { ready: true }) }); } catch (e) { opening = null; process.send({ id, error: e.message }); }
  clearTimeout(rest); rest = setTimeout(() => process.exit(0), LINGER);
});
process.on('disconnect', () => process.exit(0));
