// Biết lúc nào người dùng nói xong để tự dừng thu: có tiếng rồi im hơn một giây. Không có tiếng nào thì đợi vài giây rồi thôi.
export function createEnding({ quiet = 1.1, patience = 6, longest = 10 } = {}) {
  let time = 0, floor = null, loud = 0, last = null;
  // level: độ to của đoạn vừa thu (RMS, 0 tới 1), dt: đoạn đó dài mấy giây. Trả về true khi nên dừng.
  return function push(level, dt) {
    const db = 20 * Math.log10(Math.max(level, 1e-5)); time += dt;
    floor = floor === null ? db : db < floor ? db : floor + 2 * dt; // mức ồn của phòng: tụt theo ngay, nhích lên chậm
    if (db > Math.max(floor + 9, -52)) { loud += dt; if (loud >= 0.2) last = time; } else if (last === null) loud = 0;
    return time >= longest || (last === null ? time >= patience : time - last >= quiet);
  };
}
