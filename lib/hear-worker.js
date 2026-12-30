// Tiến trình phụ đổi giọng nói thành chữ. Nghe bằng cả hai mô hình tiếng Việt và tiếng Anh rồi trả về hai kết quả.
// Trên Windows, thư viện chạy mô hình mất 7 đến 9 giây để dò phần cứng ở lần mở đầu của mỗi tiến trình. Vì vậy tiến trình này được mở từ sớm rồi ở lại (khoảng 80 MB). Đã mở mô hình mà rảnh mười phút thì tự tắt để trả bộ nhớ, và được mở sớm lại.
const fs = require('fs'), os = require('os'), path = require('path');
const LINGER = 10 * 60 * 1000, SET = { executionProviders: ['cpu'], intraOpNumThreads: 4, logSeverityLevel: 3 };
let starting = null, opening = null, rest = null, working = 0;
const calm = (yes) => { try { os.setPriority(0, os.constants.priority[yes ? 'PRIORITY_BELOW_NORMAL' : 'PRIORITY_NORMAL']); } catch { /* chạy ở mức cũ */ } };

// Mở một mô hình nhỏ để thư viện dò phần cứng cho xong.
async function start({ runtime, models }) {
  const ort = require(runtime), { version } = require(path.join(runtime, 'package.json'));
  await (await ort.InferenceSession.create(models.en.joiner, SET)).release();
  return { ort, version };
}
// Sắp xếp lại mô hình lớn cho chạy nhanh tốn vài giây, nên làm một lần rồi cất cạnh file gốc. Lần sau mở thẳng bản đó.
async function openModel({ ort, version }, file) {
  const make = (from, more) => ort.InferenceSession.create(from, { ...SET, ...more }), quick = `${file}.${version}.nhanh`;
  if (fs.statSync(file).size < 1e7) return make(file, { graphOptimizationLevel: 'all' });
  if (fs.existsSync(quick)) try { return await make(quick, { graphOptimizationLevel: 'disabled' }); } catch { fs.rmSync(quick, { force: true }); }
  const part = `${quick}.part`; fs.rmSync(part, { force: true });
  try { const s = await make(file, { graphOptimizationLevel: 'extended', optimizedModelFilePath: part }); fs.renameSync(part, quick); return s; } catch { try { fs.rmSync(part, { force: true }); } catch { /* lần sau dọn */ } return make(file, { graphOptimizationLevel: 'extended' }); } // không ghi được ra đĩa thì vẫn dùng bình thường
}
async function open(set) {
  const { createListener, trim, RATE } = await import('./speech.mjs'), engine = await (starting ??= start(set));
  const listeners = await Promise.all(Object.entries(set.models).map(async ([lang, m]) => [lang, await createListener(engine.ort, { ...m, tokens: fs.readFileSync(m.tokens, 'utf8'), open: (file) => openModel(engine, file) })]));
  return async (pcm) => {
    const x = Float32Array.from(pcm, (v) => v / 32768), cut = trim(x);
    if (!cut) return { seconds: 0, heard: [] };
    const part = x.subarray(...cut), heard = [];
    for (const [lang, listen] of listeners) heard.push({ lang, ...await listen(part) });
    return { seconds: part.length / RATE, heard };
  };
}
// early: chỉ mở thư viện. Không có pcm: mở sẵn mô hình.
process.on('message', async ({ id, pcm, early, ...set }) => {
  clearTimeout(rest); working++; calm(early && working === 1);
  try {
    if (early) await (starting ??= start(set)); else opening ??= open(set);
    const answer = pcm ? await (await opening)(pcm) : (await opening, { ready: true });
    process.send({ id, ...answer });
  } catch (e) { process.send({ id, error: e.message }, () => process.exit(1)); return; } // tắt hẳn để lần sau mở lại từ đầu
  if (--working === 0 && opening) { clearTimeout(rest); rest = setTimeout(() => process.exit(0), LINGER); }
});
process.on('disconnect', () => process.exit(0));
