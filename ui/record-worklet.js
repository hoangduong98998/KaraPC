// Gom tiếng micro (đường 0) và nhạc (đường 1) thành từng gói mẫu 16 bit, ba kênh: giọng, nhạc trái, nhạc phải.
class Record extends AudioWorkletProcessor {
  constructor() {
    super();
    this.out = new Int16Array(3 * 4800); this.n = 0; this.hold = true;
    this.port.onmessage = ({ data }) => { if (data.hold !== undefined) this.hold = data.hold; if (data.flush) { this.send(); this.port.postMessage({ flushed: true }); } };
  }
  send() { if (this.n) this.port.postMessage({ pcm: this.out.slice(0, this.n).buffer }); this.n = 0; }
  process([mic, music]) {
    if (this.hold) return true;
    const size = (mic[0] || music[0] || { length: 128 }).length, put = (x) => { this.out[this.n++] = Math.max(-32768, Math.min(32767, Math.round((x || 0) * 32767))); };
    for (let i = 0; i < size; i++) {
      let voice = 0; for (const ch of mic) voice += ch[i] / mic.length;
      put(voice); put(music[0]?.[i]); put((music[1] || music[0])?.[i]);
      if (this.n === this.out.length) this.send();
    }
    return true;
  }
}
registerProcessor('record', Record);
