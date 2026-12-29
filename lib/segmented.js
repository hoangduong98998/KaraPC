// Một file đang tải dần về đĩa. Chỗ nào trình phát cần trước thì được tải trước.
const fs = require('fs');
const { tr } = require('./lang');
const CHUNK = 1024 * 1024;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

class SegmentedFile {
  constructor({ url, headers = {}, size, file, fetch = globalThis.fetch, renew = null, pause = 500, onProgress = () => {} }) {
    Object.assign(this, { url, headers, size, file, fetch, renew, pause, onProgress });
    this.have = new Uint8Array(Math.ceil(size / CHUNK));
    this.bytes = 0;
    this.cursor = 0;
    this.waiting = new Set();
    this.abort = new AbortController();
    this.fd = fs.openSync(file, 'w+');
    this.done = this.run();
    this.done.catch(() => {}); // lỗi được báo cho người gọi qua done và read
  }

  // cursor là chỗ trình phát vừa hỏi tới, chỉ read() được đổi nó.
  nextChunk() {
    let i = this.have.indexOf(0, this.cursor);
    if (i < 0) i = this.have.indexOf(0);
    return i;
  }

  async fetchChunk(i) {
    const from = i * CHUNK, to = Math.min(this.size, from + CHUNK) - 1;
    let renewed = 0;
    for (let attempt = 1; ; attempt++) {
      try {
        const r = await this.fetch(this.url, { headers: { ...this.headers, Range: `bytes=${from}-${to}` }, signal: this.abort.signal });
        if (r.status !== 206) { await r.body?.cancel(); throw Object.assign(new Error(tr`YouTube trả về mã ${r.status}.`), { status: r.status }); }
        const buf = Buffer.from(await r.arrayBuffer());
        if (buf.length !== to - from + 1) throw new Error(tr('Đoạn tải về bị thiếu.'));
        return buf;
      } catch (e) {
        if (this.abort.signal.aborted) throw new Error(tr('Đã hủy tải.'));
        // Link YouTube vừa cấp hay bị từ chối trong giây đầu, nên thử lại link cũ trước. Vẫn không được thì link đã hết hạn, xin link mới.
        const denied = e.status === 403;
        if (attempt < (denied ? 8 : 4)) { await wait(denied ? this.pause : this.pause * 2 ** (attempt - 1)); continue; }
        if (renewed === 2 || !this.renew) throw e;
        renewed++;
        attempt = 0;
        Object.assign(this, await this.renew(e));
      }
    }
  }

  async run() {
    try {
      for (let i = this.nextChunk(); i >= 0; i = this.nextChunk()) {
        const buf = await this.fetchChunk(i);
        fs.writeSync(this.fd, buf, 0, buf.length, i * CHUNK);
        this.have[i] = 1;
        this.bytes += buf.length;
        this.wake();
        this.onProgress();
      }
    } catch (e) { this.error = e; throw e; } finally { fs.closeSync(this.fd); this.finished = true; this.wake(); }
  }

  wake() { for (const f of this.waiting) f(); this.waiting.clear(); }
  cancel() { this.abort.abort(); }

  // Đọc một khoảng byte, chờ nếu khoảng đó chưa về tới.
  async *read(from, to, signal) {
    for (let pos = from; pos <= to;) {
      const i = Math.floor(pos / CHUNK);
      if (!this.have[i]) this.cursor = i;
      while (!this.have[i]) {
        if (this.error) throw this.error;
        if (signal?.aborted) return;
        await new Promise((r) => { this.waiting.add(r); signal?.addEventListener('abort', r, { once: true }); });
      }
      const end = Math.min(to, (i + 1) * CHUNK - 1), buf = Buffer.alloc(end - pos + 1);
      const h = await fs.promises.open(this.file, 'r');
      try { await h.read(buf, 0, buf.length, pos); } finally { await h.close(); }
      yield buf;
      pos = end + 1;
    }
  }

  async head(bytes = 256 * 1024) {
    const parts = [];
    for await (const b of this.read(0, Math.min(this.size, bytes) - 1)) parts.push(b);
    return Buffer.concat(parts);
  }
}

module.exports = { SegmentedFile, CHUNK };
