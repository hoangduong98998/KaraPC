// Tiến trình phụ đổi giọng nói thành chữ. Nghe bằng cả hai mô hình tiếng Việt và tiếng Anh rồi trả về hai kết quả. Rảnh mười phút thì tự tắt để trả bộ nhớ.
const fs = require('fs'), path = require('path');
const LINGER = 10 * 60 * 1000, SET = { executionProviders: ['cpu'], intraOpNumThreads: 4, logSeverityLevel: 3 };
let opening = null, rest = null;
// Sắp xếp lại mô hình lớn cho chạy nhanh mất hơn mười giây trên máy yếu, nên làm một lần rồi cất cạnh file gốc. Lần sau mở thẳng bản đó.
async function openModel(ort, version, file) {
  const make = (from, more) => ort.InferenceSession.create(from, { ...SET, ...more }), quick = `${file}.${version}.nhanh`;
  if (fs.statSync(file).size < 1e7) return make(file, { graphOptimizationLevel: 'all' });
  if (fs.existsSync(quick)) try { return await make(quick, { graphOptimizationLevel: 'disabled' }); } catch { fs.rmSync(quick, { force: true }); }
  const part = `${quick}.part`; fs.rmSync(part, { force: true });
  try { const s = await make(file, { graphOptimizationLevel: 'extended', optimizedModelFilePath: part }); fs.renameSync(part, quick); return s; } catch { try { fs.rmSync(part, { force: true }); } catch { /* lần sau dọn */ } return make(file, { graphOptimizationLevel: 'extended' }); } // không ghi được ra đĩa thì vẫn dùng bình thường
}
async function open({ runtime, models }) {
  const { createListener, trim, RATE } = await import('./speech.mjs'), ort = require(runtime), { version } = require(path.join(runtime, 'package.json'));
  const listeners = await Promise.all(Object.entries(models).map(async ([lang, m]) => [lang, await createListener(ort, { ...m, tokens: fs.readFileSync(m.tokens, 'utf8'), open: (file) => openModel(ort, version, file) })]));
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
