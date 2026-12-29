// Thu riêng tiếng micro cho bản thu tạm: một kênh, khoảng 16 kHz là đủ để đo cao độ, nên một bài 5 phút chỉ tốn chừng 10 MB bộ nhớ.
class Tape extends AudioWorkletProcessor {
  constructor() {
    super();
    this.by = Math.max(1, Math.round(sampleRate / 16000)); this.out = new Int16Array(Math.round(sampleRate / this.by / 10)); this.n = 0; this.sum = 0; this.k = 0; this.at = 0; this.hold = true;
    this.port.onmessage = ({ data }) => { if (data.hold && !this.hold) this.send(); this.hold = data.hold; };
  }
  send() { if (this.n) this.port.postMessage({ pcm: this.out.slice(0, this.n), rate: sampleRate / this.by, at: this.at }); this.n = this.k = this.sum = 0; }
  process([mic]) {
    if (this.hold) return true;
    const size = mic[0]?.length || 128;
    for (let i = 0; i < size; i++) {
      if (!this.n && !this.k) this.at = currentTime + i / sampleRate;
      for (const ch of mic) this.sum += ch[i] / mic.length;
      if (++this.k < this.by) continue;
      this.out[this.n++] = Math.max(-32768, Math.min(32767, Math.round((this.sum / this.by) * 32767)));
      this.k = this.sum = 0;
      if (this.n === this.out.length) this.send();
    }
    return true;
  }
}
registerProcessor('tape', Tape);
