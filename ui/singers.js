// Hộp ghi ai hát một bài: một người, hoặc hai người khi dùng hai micro. Dùng chung cho máy tính và điện thoại.
import { tr } from './lang.js';
import { icon } from './icons.js';
const el = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children); return e; };
const same = (a, b) => a.toLocaleLowerCase('vi') === b.toLocaleLowerCase('vi');

// save(bài, tên thứ nhất, tên thứ hai) trả về lời báo lỗi, hoặc trống khi đã lưu. typing: mở hộp là gõ được ngay, dùng cho máy có bàn phím.
export function createSingers({ save, typing = false }) {
  const field = (label) => { const input = el('input', { type: 'text', maxLength: 24, autocomplete: 'off', oninput: () => paint() }); return [input, el('label', { className: 'field' }, label, input)]; };
  const [one, first] = field(tr('Người hát')), [two, second] = field(tr('Hát cùng, để trống nếu hát một mình'));
  const title = el('p', { className: 'muted hint' }), names = el('div', { className: 'names', role: 'group', ariaLabel: tr('Tên đã dùng') }), note = el('p', { className: 'bad', role: 'status' });
  const form = el('form', {}, first, second, names, note, el('div', { className: 'ends' }, el('button', { type: 'button', textContent: tr('Thôi'), onclick: () => box.close() }), el('button', { className: 'primary', textContent: tr('Lưu') })));
  const box = el('dialog', { id: 'whoDialog', ariaLabel: tr('Ai hát bài này?') }, el('h2', { textContent: tr('Ai hát bài này?') }), title, form);
  let song = null;
  box.tabIndex = -1; document.body.append(box);
  const now = () => [one, two].map((x) => x.value.trim()).filter(Boolean);
  function paint() { for (const b of names.children) b.setAttribute('aria-pressed', now().some((x) => same(x, b.textContent))); }
  // Bấm một tên: chưa có thì điền vào ô trống, đủ hai người thì thay người thứ hai. Bấm lần nữa thì bỏ.
  function toggle(name) {
    const list = now(), at = list.findIndex((x) => same(x, name));
    if (at >= 0) list.splice(at, 1); else list.splice(Math.min(list.length, 1), 1, name);
    [one.value, two.value] = [list[0] || '', list[1] || '']; paint();
  }
  form.onsubmit = async (e) => { e.preventDefault(); note.textContent = await save(song, one.value.trim(), two.value.trim()) || ''; if (!note.textContent) box.close(); };
  box.onclick = (e) => { const r = box.getBoundingClientRect(); if (e.target === box && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) box.close(); }; // bấm ra ngoài hộp
  return {
    // known: các tên đã dùng, để bấm chọn thay vì gõ lại.
    open(s, known = []) {
      song = s; title.textContent = s.title; one.value = s.by || ''; two.value = s.by2 || ''; note.textContent = '';
      names.replaceChildren(...known.map((n) => el('button', { type: 'button', textContent: n, onclick: () => toggle(n) }))); names.hidden = !known.length; paint();
      box.showModal(); if (typing) one.select(); else box.focus(); // trên điện thoại thì khoan bật bàn phím, để thấy các tên có sẵn
    },
  };
}
// Nút nhỏ hiện ai hát bài này, bấm vào để sửa.
export const whoButton = (s, onclick) => el('button', { type: 'button', className: s.who ? 'whose' : 'whose none', title: tr('Ghi tên một hoặc hai người hát'), ariaLabel: `${s.who || tr('Chưa ghi ai hát')}. ${tr`Ghi tên người hát bài ${s.title}`}`, onclick }, el('span', { textContent: s.who || tr('Ai hát?') }), icon('pencil'));
