// Chọn card đồ họa để vẽ. Máy có hai card thì Windows hay giao phần mềm cho card yếu để đỡ tốn pin, mà card đó vẽ màn chiếu 4K thì đuối:
// đo trên Intel UHD 630 đã dùng khoảng 90%, có lượt bỏ cả trăm hình, còn vẽ bằng GTX 1050 thì năm lượt không bỏ hình nào. Máy một card thì lời dặn này không có tác dụng gì.
const fs = require('node:fs');
const path = require('node:path');
const BROKEN = ['crashed', 'abnormal-exit', 'launch-failed', 'oom', 'integrity-failure'];

function chooseCard({ app, dir, version, platform = process.platform, onLog = () => {} }) {
  const note = path.join(dir, 'card-do-hoa.txt'); // có file này: card mạnh từng hỏng giữa chừng ở phiên bản ghi trong file, nên để Windows tự chọn
  let failed = ''; try { failed = fs.readFileSync(note, 'utf8').trim(); } catch {}
  const strong = platform === 'win32' && failed !== version;
  if (strong) app.commandLine.appendSwitch('force_high_performance_gpu');
  app.on('child-process-gone', (_, { type, reason, exitCode }) => {
    if (type !== 'GPU' || !BROKEN.includes(reason)) return;
    onLog('phần vẽ bị hỏng giữa chừng', { reason, exitCode, strong });
    if (strong) try { fs.writeFileSync(note, version); } catch {}
  });
  return { strong };
}
// Card đang vẽ thật, để ghi vào nhật ký và phần báo lỗi.
async function cardInUse(app) {
  const { gpuDevice = [], auxAttributes } = await app.getGPUInfo('complete');
  const on = gpuDevice.find((d) => d.active) || gpuDevice[0];
  return { name: /\(([^()]*(?:\([^()]*\)[^()]*)*)\)/.exec(auxAttributes?.glRenderer || '')?.[1]?.split(', ')[1]?.replace(/\s*\(0x.*$|\s+Direct3D.*$/, '') || on?.deviceString || '', cards: gpuDevice.length };
}
module.exports = { chooseCard, cardInUse };
