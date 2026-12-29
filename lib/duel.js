// Thi hát giữa hai bên. Chỉ giữ luật và điểm, không biết gì về cửa sổ hay micro.
// kind 'bai': mỗi bên hát bài của mình, lần lượt. kind 'chung': hai bên hát chung một bài. Bài song ca thì bên 0 hát lời nam, bên 1 hát lời nữ, số 2 là cả hai cùng hát.
const { tr } = require('./lang');
const BONUS = 3; // điểm cộng cho bên được nhiều phiếu hơn
const text = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

// Chia bài thành các đoạn thay phiên, mỗi đoạn khoảng 25 giây, số đoạn chẵn để hai bên hát bằng nhau.
// Có nốt của ca sĩ thì đổi lượt ở chỗ nghỉ giữa hai câu. Trả về [[giây bắt đầu, bên], ...]
function split(duration, notes = []) {
  const end = notes.at(-1), from = notes.length ? notes[0][0] : Math.min(20, duration * 0.08), to = end ? end[0] + end[1] : duration - Math.min(15, duration * 0.06);
  const n = Math.max(2, 2 * Math.round((to - from) / 50)), plan = [[0, 0]];
  for (let i = 1; i < n; i++) {
    const ideal = from + ((to - from) * i) / n; let cut = ideal, best = -Infinity;
    for (let k = 1; k < notes.length; k++) {
      const a = notes[k - 1][0] + notes[k - 1][1], b = notes[k][0], mid = Math.max(a, b - 0.5), value = Math.min(2, b - a) - Math.abs(mid - ideal) * 0.2;
      if (Math.abs(mid - ideal) < 10 && b - a > 0.25 && value > best) { best = value; cut = mid; }
    }
    plan.push([+cut.toFixed(2), i % 2]);
  }
  return plan;
}

// Đổi các câu [{ from, to, who }] thành các lượt [[giây bắt đầu, bên], ...]. who: 0 lời nam, 1 lời nữ, 2 cả hai.
// Không có who (bài một giọng) thì hai bên thay nhau, mỗi lượt ít nhất 8 giây để không đổi quá nhanh.
function byLines(lines, alone = false) {
  const plan = []; let side = 0, began = lines[0]?.from ?? 0, last = null;
  for (const l of lines) {
    if (alone && last && l.from - began >= 8) { side = 1 - side; began = l.from; }
    const who = alone ? side : l.who;
    // Đổi lượt ở chỗ nghỉ giữa hai câu, ngay trước khi câu sau bắt đầu.
    if (!plan.length) plan.push([0, who]);
    else if (plan.at(-1)[1] !== who) plan.push([+Math.max(l.from - 0.6, Math.min((last.to + l.from) / 2, l.from)).toFixed(2), who]);
    last = l;
  }
  return plan;
}

function createDuel({ onChange = () => {} } = {}) {
  let game = null;
  const mean = (list) => (list.length ? Math.round(list.reduce((a, b) => a + b, 0) / list.length) : null);
  const count = () => [0, 1].map((s) => [...game.votes.values()].filter((v) => v === s).length);
  const done = () => game.scores[0].length >= game.rounds && game.scores[1].length >= game.rounds;
  const side = () => (game.scores[0].length <= game.scores[1].length ? 0 : 1);
  return {
    start({ names = [], kind, rounds }) {
      const [a, b] = [0, 1].map((i) => text(names[i], 24) || tr`Bên ${i + 1}`);
      if (a === b) throw new Error(tr('Hai bên cần có tên khác nhau.'));
      game = { names: [a, b], kind: kind === 'chung' ? 'chung' : 'bai', rounds: kind === 'chung' ? 1 : Math.max(1, Math.min(5, Math.round(+rounds) || 1)), scores: [[], []], votes: new Map(), plan: null, how: '', from: '', flip: false, singing: false };
      onChange();
    },
    stop() { game = null; onChange(); },
    on: () => !!game,
    singing: () => !!game?.singing, // bài đang hát có tính vào cuộc thi không
    kind: () => game?.kind,
    names: () => game?.names,
    side: () => (game ? side() : null),
    // Một bài bắt đầu, hoặc hát lại từ đầu.
    begin() { if (game) { game.singing = true; game.plan = null; game.how = game.from = ''; onChange(); } },
    leave() { if (game?.singing) { game.singing = false; onChange(); } },
    // Chưa biết câu nào của ai thì tạm chia theo đoạn.
    plan(duration, notes) { if (game?.kind === 'chung' && game.singing && !game.plan && duration > 30) { game.plan = split(duration, notes); game.how = 'doan'; onChange(); } },
    // Đã đọc được các câu hát. how: 'mau' theo màu chữ, 'songca' theo một bản song ca khác, 'cau' là hai bên thay nhau từng câu.
    lines({ found, how, lines, from }) {
      if (game?.kind !== 'chung' || !game.singing || !found || !lines.length) return;
      Object.assign(game, { plan: byLines(lines, how === 'cau'), how, from: from?.title || '' }); onChange();
    },
    swap() { if (game?.kind === 'chung') { game.flip = !game.flip; onChange(); } },
    vote(who, choice) { if (!game) throw new Error(tr('Chưa có cuộc thi nào.')); if (![0, 1].includes(choice)) throw new Error(tr('Phiếu không hợp lệ.')); game.votes.set(text(who, 40) || 'một máy', choice); onChange(); },
    // Ghi điểm của lượt vừa hát. Bài không có điểm thì không gọi hàm này, và bên đó hát lại bài khác.
    add(points) { if (!game) return; if (game.kind === 'chung') points.forEach((p, i) => game.scores[i].push(p)); else game.scores[side()].push(points[0]); game.singing = false; onChange(); },
    done: () => !!game && done(),
    // Kết quả cuối, rồi kết thúc cuộc thi.
    finish() {
      const votes = count(), bonus = votes[0] === votes[1] ? [0, 0] : votes[0] > votes[1] ? [BONUS, 0] : [0, BONUS], points = [0, 1].map((i) => mean(game.scores[i])), total = points.map((p, i) => p + bonus[i]);
      const r = { names: game.names, points, votes, bonus, total, winner: total[0] === total[1] ? null : total[0] > total[1] ? 0 : 1 };
      game = null; onChange();
      return r;
    },
    view: () => (game ? { names: game.names, kind: game.kind, rounds: game.rounds, scores: game.scores.map(mean), sung: game.scores.map((x) => x.length), votes: count(), side: side(), singing: game.singing, how: game.how, from: game.from, flip: game.flip, plan: game.plan && game.plan.map(([t, who]) => [t, game.flip && who < 2 ? 1 - who : who]) } : null),
  };
}
module.exports = { createDuel, split, byLines };
