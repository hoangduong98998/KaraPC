// Một luồng phụ của việc tách giọng: đổi âm thanh thành phổ, đổi phổ thành âm thanh, và đo cao độ giọng ca sĩ.
const { parentPort, workerData } = require('worker_threads');
let stft = null, voice = null;
const ready = Promise.all([import('./separate.mjs'), import('./melody.mjs')]);
parentPort.on('message', async ({ id, name, args }) => {
  try {
    const [{ createStft }, { pitches }] = await ready;
    stft ??= createStft();
    let result;
    if (name === 'before') stft.before(new Float32Array(args.mix), args.from, new Float32Array(args.input));
    if (name === 'after') stft.after(new Float32Array(args.out), new Float32Array(args.wave));
    if (name === 'voice') voice = args;
    if (name === 'pitches') result = pitches(voice, args.from, args.to);
    parentPort.postMessage({ id, result });
  } catch (e) { parentPort.postMessage({ id, error: e.message }); }
});
void workerData;
