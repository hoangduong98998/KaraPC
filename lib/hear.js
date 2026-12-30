// Tìm bài bằng giọng nói. Bộ nhận giọng nói tải một lần (khoảng 104 MB, thêm 115 MB thư viện chạy mô hình nếu máy chưa từng tách giọng) rồi chạy ngay trên máy, giọng nói không gửi đi đâu.
const fs = require('fs');
const path = require('path');
const { fork } = require('child_process');
const { RUNTIME, fetchRuntime, hasRuntime } = require('./split');
const { getLang, tr } = require('./lang');

const HF = 'https://huggingface.co/csukuangfj/';
// Hai mô hình Zipformer của dự án k2-fsa (icefall, sherpa-onnx), giấy phép Apache 2.0.
const MODELS = {
  vi: { from: 'sherpa-onnx-zipformer-vi-int8-2025-04-20', files: {
    encoder: ['encoder-epoch-12-avg-8.int8.onnx', 70876129, 'b3abdef7a660fea7faf5e076b3c7613b0fc98406707103784d018189bb522124'],
    decoder: ['decoder-epoch-12-avg-8.onnx', 5165084, 'd1d27cca84c824a8acf5ce6edf0f2c0880cfe295d2e69b95134de1707e1d9998'],
    joiner: ['joiner-epoch-12-avg-8.int8.onnx', 1033417, '38ec49e1c18e4feb0cad4de13e25c83a866cf56f4a66f22e8ff579d591a69a46'],
    tokens: ['tokens.txt', 25847, 'f536d03c2e95ebd2930cf0abec88e823bd17d3c1933da7ae6a82db3b80605e15'] } },
  en: { from: 'sherpa-onnx-zipformer-small-en-2023-06-26', files: {
    encoder: ['encoder-epoch-99-avg-1.int8.onnx', 26015366, '3a6ac78a31cc2c60ca8c1e2e2f43c878fbbcaf051ada4900e0a42ef8ba53d375'],
    decoder: ['decoder-epoch-99-avg-1.int8.onnx', 1307236, 'f462ab9189ba6f9b2658774e6bf3d651913de54a3833655dc5e093e2f5e4c2b6'],
    joiner: ['joiner-epoch-99-avg-1.int8.onnx', 259335, '6b183b6ec656e4d3ca6b86d0aeca992dac14df80aae6b416d7c068d0ff2bd4d7'],
    tokens: ['tokens.txt', 5048, '49e3c2646595fd907228b3c6787069658f67b17377c60aeb8619c4551b2316fb'] } },
};
const TOTAL = Object.values(MODELS).flatMap((m) => Object.values(m.files)).reduce((a, f) => a + f[1], 0);
// Thư viện onnxruntime tự gửi số liệu sử dụng về Microsoft nếu không đặt ORT_DISABLE_TELEMETRY.
const openWorker = () => fork(path.join(__dirname, 'hear-worker.js'), [], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', ORT_DISABLE_TELEMETRY: '1' }, execArgv: [], windowsHide: true, serialization: 'advanced', stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });

// Chọn giữa hai thứ tiếng: bản nào chắc hơn thì lấy. Nghe ra quá ít chữ so với độ dài câu nói thì bớt tin, vì mô hình sai thứ tiếng hay bỏ sót.
// Bản còn lại mà cũng khá chắc thì trả về ở other, để tra xem có bài nào tên gần giống không. clear: câu đó gồm toàn tiếng Việt đọc được nên đáng đưa ra luôn.
const SYLLABLE = /^(b|ch?|d|đ|g[hi]?|h|kh?|l|m|n(gh?|h)?|ph?|qu|r|s|t[hr]?|v|x)?[aăâeêioôơuưy]{1,3}(ch?|m|n[gh]?|p|t)?$/, plain = (w) => w.normalize('NFD').replace(/[\u0300\u0301\u0303\u0309\u0323]/g, '').normalize('NFC');
const readable = (text) => { const words = text.split(' '); return words.length > 2 && words.every((w) => SYLLABLE.test(plain(w))); };
function choose(heard, seconds, lang = 'vi') {
  const mark = (h) => h.sure + 0.15 * Math.min(1, h.text.length / Math.max(4, seconds * 8)) + (h.lang === lang ? 0.03 : 0);
  const [first, second] = heard.filter((h) => h.text && h.sure > 0.35).sort((a, b) => mark(b) - mark(a));
  const other = second && second.sure > 0.6 && second.text !== first.text ? second.text : '';
  return { text: first?.text || '', other, ...(other && second.lang === 'vi' && readable(other) && { clear: true }) };
}

// onChange: { percent, mb } khi đang tải bộ nhận giọng nói, null là không tải gì.
function createHearing({ tools, worker = openWorker, onChange = () => {}, onLog = () => {} }) {
  const home = path.join(tools.tools, 'nghe-1'), file = (lang, name) => path.join(home, `${lang}-${name}`), jobs = new Map(); let child = null, preparing = null, count = 0, load = null;
  const all = Object.entries(MODELS).flatMap(([lang, m]) => Object.values(m.files).map(([name, size, sha]) => ({ to: file(lang, name), url: `${HF}${m.from}/resolve/main/${name}`, size, sha })));
  const ready = () => hasRuntime(tools) && all.every((f) => fs.existsSync(f.to));
  // Tải những phần còn thiếu, nên đứt mạng giữa chừng thì lần sau tải tiếp phần còn lại.
  function prepare() {
    preparing ??= (async () => {
      const label = tr('bộ nhận giọng nói'); const extra = hasRuntime(tools) ? 0 : RUNTIME, total = TOTAL + extra; let done = 0; const missing = !ready(), show = (n) => { if (!missing) return; const percent = Math.min(100, Math.floor((n / total) * 100)); if (percent !== load?.percent) onChange(load = { percent, mb: Math.round(total / 1e6) }); };
      show(0); fs.mkdirSync(home, { recursive: true });
      const runtime = await fetchRuntime(tools, label, extra ? show : null); done = extra; show(done);
      for (const f of all) {
        if (!fs.existsSync(f.to)) await tools.fetchTo(f.url, f.to, { sha: f.sha, label, onPart: (n) => show(done + n) });
        done += f.size; show(done);
      }
      return { runtime, models: Object.fromEntries(Object.entries(MODELS).map(([lang, m]) => [lang, Object.fromEntries(Object.entries(m.files).map(([k, [name]]) => [k, file(lang, name)]))])) };
    })().finally(() => { preparing = null; load = null; onChange(null); });
    return preparing;
  }
  function open() {
    if (child?.connected) return child;
    const mine = child = worker(), end = () => { if (child === mine) child = null; for (const [id, j] of jobs) if (j.child === mine) { jobs.delete(id); j.no(new Error(tr('Bộ nhận giọng nói dừng đột ngột. Hãy thử lại.'))); } };
    mine.on('message', ({ id, ...m }) => { const j = jobs.get(id); if (!j) return; jobs.delete(id); if (m.error) j.no(new Error(m.error)); else j.ok(m); });
    mine.on('error', end); mine.on('exit', (code) => { end(); if (code === 0) early().catch(() => {}); }); // tự tắt để trả bộ nhớ thì mở sớm lại
    return mine;
  }
  const ask = (set, pcm) => new Promise((ok, no) => { const id = ++count, to = open(); jobs.set(id, { ok, no, child: to }); to.send({ id, pcm, ...set }); });
  async function early() { if (ready()) await ask({ ...await prepare(), early: true }); }
  return {
    ready, load: () => load,
    // Mở sẵn thư viện chạy mô hình lúc máy rảnh, để lần nghe đầu không phải đợi. Chưa từng dùng giọng nói thì thôi.
    early,
    // Tải nếu còn thiếu, rồi mở sẵn mô hình để lúc nói xong là có chữ ngay.
    async warm() { await ask(await prepare()); },
    // pcm: Int16Array 16 kHz, một kênh.
    async hear(pcm) {
      const from = Date.now(), { seconds, heard } = await ask(await prepare(), pcm), r = choose(heard, seconds, getLang());
      onLog('nghe giọng nói', { seconds: +seconds.toFixed(1), ms: Date.now() - from, heard: heard.map((h) => [h.lang, h.text.length, +h.sure.toFixed(2)]) }); // không ghi lại nội dung đã nói
      return r;
    },
    stop() { child?.kill(); child = null; },
  };
}
module.exports = { createHearing, choose, MODELS };
