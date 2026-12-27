(function () {
  'use strict';
  const C = Calc, A = AI;
  const KEY = 'so-chi-tieu', OLD = KEY + ':truoc', BROKEN = KEY + ':hong';
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => [...(el || document).querySelectorAll(s)];
  const view = $('#view'), dlg = $('#dlg');
  const today = () => C.toISO(new Date());
  const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const esc = v => String(v).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const fmt = n => (n || 0).toLocaleString('vi-VN'); // (-0 || 0) để không hiện "-0"
  const vnd = n => `<span class="num">${fmt(n)}&nbsp;đ</span>`;
  const short = n => n >= 1e6 ? (Math.round(n / 1e5) / 10).toLocaleString('vi-VN') + 'tr' : n >= 1000 ? Math.round(n / 1000) + 'k' : String(n);
  const monthName = ym => `Tháng ${Number(ym.slice(5))}/${ym.slice(0, 4)}`;
  const dm = iso => `${Number(iso.slice(8))}/${Number(iso.slice(5, 7))}`;
  const dueText = iso => { const n = C.daysBetween(today(), iso); return `hạn ${dm(iso)}${n < 0 ? `, quá ${-n} ngày` : n === 0 ? ', hôm nay' : `, còn ${n} ngày`}`; };
  const dateName = iso => {
    if (iso === today()) return 'Hôm nay';
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('vi-VN', { weekday: 'long', day: 'numeric', month: 'numeric' });
  };

  /* ---------- Lưu trữ ---------- */
  let state, startNote = '';
  function load() {
    let text = null;
    try { text = localStorage.getItem(KEY); } catch (e) { startNote = 'Trình duyệt đang chặn lưu dữ liệu. Những gì bạn ghi sẽ mất khi đóng trang.'; }
    if (!text) return C.defaults();
    try { return C.cleanState(JSON.parse(text)); } catch (e) {
      // Không đè lên dữ liệu đọc không được; cất riêng rồi thử bản lưu liền trước.
      try { localStorage.setItem(BROKEN, text); } catch (e2) { /* hết chỗ */ }
      try {
        const prev = C.cleanState(JSON.parse(localStorage.getItem(OLD)));
        startNote = 'Dữ liệu lần lưu cuối bị lỗi, đã mở lại bản trước đó.';
        return prev;
      } catch (e3) {
        startNote = 'Không đọc được dữ liệu đã lưu. Hãy khôi phục từ file sao lưu trong Cài đặt.';
        return C.defaults();
      }
    }
  }
  function save() {
    try {
      const now = localStorage.getItem(KEY);
      if (now) localStorage.setItem(OLD, now);
      localStorage.setItem(KEY, JSON.stringify(state));
      return true;
    } catch (e) {
      toast('Chưa lưu được vào máy. Hãy tải file sao lưu trong Cài đặt.');
      return false;
    }
  }
  function commit(msg) {
    const { fresh } = C.settle(state, Date.now());
    fresh.forEach(id => openDebts.add(id));
    const ok = save(), text = [msg, fresh.length ? 'Trả xong, giữ 1 ngày ở Đã thanh toán' : ''].filter(Boolean).join('. ');
    render(); if (ok && text) toast(text);
    return ok; // false: trình duyệt không cho lưu. Nơi gọi không hiện được toast (như màn trò chuyện) dựa vào đây để tự báo.
  }


  let toastTimer;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.classList.add('on');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 3200);
  }

  /* ---------- Điều hướng ---------- */
  const titles = { home: 'Tổng quan', list: 'Sổ chi', plan: 'Kế hoạch tháng', debts: 'Nợ và quỹ', settings: 'Cài đặt' };
  let page = 'home', ym = C.monthOf(today());
  const openDebts = new Set();
  // Hiệu ứng hiện dần chỉ chạy khi đổi trang hoặc đổi tháng, không chạy sau mỗi lần lưu.
  let enterTimer;
  function enter() { view.classList.add('enter'); clearTimeout(enterTimer); enterTimer = setTimeout(() => view.classList.remove('enter'), 1300); }
  function go(p) { page = p; render(); enter(); window.scrollTo(0, 0); view.focus({ preventScroll: true }); }
  function render() {
    const monthly = page === 'home' || page === 'list' || page === 'plan';
    $('#title').textContent = titles[page];
    $('#title').classList.toggle('sr', monthly);
    $('#month').hidden = !monthly;
    $('#month .now').textContent = monthName(ym);
    $$('[data-go]').forEach(b => b.dataset.go === page ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
    // Cho styles.css biết đang ở trang nào, để xếp cột trên màn hình rộng.
    document.body.dataset.page = page; document.body.dataset.tab = page === 'debts' ? moneyTab : '';
    const empty = !state.expenses.length && !state.debts.length && !state.goals.length && !Object.keys(state.months).length;
    view.innerHTML = (empty && page === 'home' ? '<section class="card"><h2>Đã có dữ liệu ở máy khác?</h2><p class="dim small" style="margin:0 0 12px">Dán mã hoặc chọn file sao lưu để chuyển sang máy này.</p><button class="btn primary wide" data-act="receive">Nhận dữ liệu</button></section>' : '') + (startNote ? `<p class="note">${esc(startNote)}</p>` : '') + pages[page]();
    $$('[data-part]', view).forEach(x => { x.indeterminate = true; });
  }
  const bar = (ratio, label, limit) => `<div class="bar ${ratio > 1 ? 'warn' : limit && ratio >= 0.8 ? 'near' : ''}" role="img" aria-label="${esc(label)}"><i style="width:${Math.max(0, Math.min(100, ratio * 100))}%"></i></div>`;
  // Tháng gần nhất trước tháng đang xem có phần kế hoạch nhập tay (thu nhập dự kiến hoặc số để dành), để chép sang.
  const prevPlan = () => Object.keys(state.months).filter(k => k < ym && C.hasFixedPlan(state.months[k])).sort().pop();
  // Chia trang thành các cột: điện thoại xếp chồng lên nhau, màn hình rộng đặt cạnh nhau.
  const cols = (...parts) => { const list = parts.filter(Boolean); return `<div class="cols c${list.length}">${list.map(p => `<div class="col">${p}</div>`).join('')}</div>`; };

  // Biểu tượng theo tên danh mục; danh mục tự đặt thì dùng chữ cái đầu.
  const ICONS = {
    'Ăn uống': 'M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 3c-2 1-3 4-3 9h3v9',
    'Đi lại': 'M3 17a3 3 0 1 0 6 0 3 3 0 1 0-6 0M15 17a3 3 0 1 0 6 0 3 3 0 1 0-6 0M6 17l4-7h5l3 7M13 6h3l1 4',
    'Hóa đơn': 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
    'Mua sắm': 'M5 8h14l-1 13H6zM9 11V7a3 3 0 0 1 6 0v4',
    'Giải trí': 'M4 5h16v14H4zM10 9l5 3-5 3z',
    'Sức khỏe': 'M12 20C5 15 4 12 4 9a4 4 0 0 1 8-1 4 4 0 0 1 8 1c0 3-1 6-8 11z',
    'Gia đình': 'M4 11l8-7 8 7v9H4zM10 20v-5h4v5',
    'Khác': 'M6 12h.01M12 12h.01M18 12h.01'
  };
  const HUES = [24, 205, 265, 338, 290, 150, 185, 222];
  const hue = c => `--h:${HUES[Math.max(0, state.cats.findIndex(x => x.id === c.id)) % HUES.length]}`;
  const icon = c => `<span class="ico" style="${hue(c)}" aria-hidden="true">${ICONS[c.name] ? `<svg viewBox="0 0 24 24"><path d="${ICONS[c.name]}"/></svg>` : esc([...c.name][0] || '?')}</span>`;
  function expenseRow(e, withDate) {
    const cat = state.cats.find(c => c.id === e.cat) || { name: '?' }, src = state.srcs.find(x => x.id === e.src) || { name: '?' };
    return `<button class="item" data-act="edit-expense" data-id="${e.id}">${icon(cat)}<span class="grow"><b>${esc(e.note || cat.name)}${e.need === 'muon' ? ' <i class="tag">Muốn</i>' : ''}</b><span class="meta">${withDate ? esc(dateName(e.date)) + ' · ' : ''}${esc(cat.name)} · ${esc(src.name)}</span></span>${vnd(e.amount)}</button>`;
  }
  // Một khoản thu ghi theo ngày, hiện ở trang Kế hoạch và trong thẻ "Đã ghi" của Trợ lý. Bấm vào để sửa hoặc xóa.
  const I_IN = '<svg viewBox="0 0 24 24"><path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14"/></svg>';
  const incomeRow = i => `<button class="item" data-act="edit-income" data-id="${esc(i.id)}"><span class="ico in" aria-hidden="true">${I_IN}</span><span class="grow"><b>${esc(i.name || 'Khoản thu')}</b><span class="meta">${esc(dateName(i.date))}</span></span><span class="num good">+${fmt(i.amount)}&nbsp;đ</span></button>`;
  // Tháng đang mở hết danh sách khoản thu ở trang Kế hoạch. Các tháng khác chỉ hiện vài khoản mới nhất.
  let incomeOpen = '';

  /* ---------- Sổ chi: danh sách, lịch, tìm kiếm ---------- */
  const lst = { view: 'list', q: '', cat: '', from: '', to: '' };
  const byNewest = (a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id);
  const rangeEnd = () => lst.to || lst.from;
  function listResults() {
    let items, head = '';
    if (lst.view === 'cal') {
      if (!lst.from) return '<p class="dim small center">Chạm một ngày để xem ngày đó, chạm thêm ngày nữa để lọc cả khoảng.</p>';
      items = state.expenses.filter(e => e.date >= lst.from && e.date <= rangeEnd()).sort(byNewest);
      const days = C.daysBetween(lst.from, rangeEnd()) + 1, total = C.sum(items.map(e => e.amount));
      const full = iso => `${dm(iso)}/${iso.slice(0, 4)}`;
      const cats = state.cats.map(cat => ({ cat, n: C.sum(items.filter(e => e.cat === cat.id).map(e => e.amount)) })).filter(x => x.n).sort((a, b) => b.n - a.n);
      head = `<section class="card"><div class="head"><span class="dim small">${lst.from === rangeEnd() ? esc(dateName(lst.from)) : `${full(lst.from)} – ${full(rangeEnd())}, ${days} ngày`}</span><button class="link" data-act="range-clear">Bỏ lọc</button></div><p class="figure num">${fmt(total)} đ</p>
        ${items.length ? `<p class="dim small" style="margin:0">${items.length} khoản${days > 1 ? `, trung bình ${fmt(Math.round(total / days))} đ mỗi ngày` : ''}</p>` : '<p class="dim small" style="margin:0">Không có khoản nào.</p>'}
        ${cats.length > 1 ? `<div style="margin-top:8px">${cats.map(x => `<div class="cat" style="${hue(x.cat)}">${icon(x.cat)}<div class="grow"><div class="head"><span>${esc(x.cat.name)}</span><span>${vnd(x.n)}</span></div>${bar(x.n / total, x.cat.name)}</div></div>`).join('')}</div>` : ''}</section>`;
      if (!items.length) return head;
    } else {
      items = C.expensesIn(state, ym).sort(byNewest);
      if (lst.cat) items = items.filter(e => e.cat === lst.cat);
      const words = C.plain(lst.q).split(/\s+/).filter(Boolean);
      if (words.length) items = items.filter(e => { const t = C.plain(e.note + ' ' + (state.cats.find(c => c.id === e.cat) || { name: '' }).name); return words.every(w => t.includes(w)); });
      if (!items.length) return '<p class="dim small center">Không có khoản nào khớp.</p>';
      head = `<p class="listsum"><span>${items.length} khoản</span><b>${vnd(C.sum(items.map(e => e.amount)))}</b></p>`;
    }
    return head + [...new Set(items.map(e => e.date))].map(d => {
      const of = items.filter(e => e.date === d);
      return `<section class="card"><p class="day"><span>${esc(dateName(d))}</span>${vnd(C.sum(of.map(e => e.amount)))}</p>${of.map(e => expenseRow(e)).join('')}</section>`;
    }).join('');
  }
  // Các khoảng bấm nhanh; nguồn có ngày kiểm kê thì thêm kỳ sao kê đang chạy.
  function rangePresets() {
    const t = today(), list = [['7 ngày', C.addDays(t, -6), t], ['30 ngày', C.addDays(t, -29), t], [monthName(ym).replace(/\/.*/, ''), ym + '-01', C.onDay(ym, 31)]];
    state.srcs.filter(s => s.later && s.rule === 'cycle').forEach(s => { const c = C.cycleOf(s, t); list.push([`Kỳ ${s.name}`, c.from, c.to]); });
    return list;
  }
  function calendar() {
    const totals = C.dayTotals(state, ym), max = Math.max(1, ...Object.values(totals));
    const [y, m] = ym.split('-').map(Number);
    const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7; // tuần bắt đầu từ thứ Hai
    const cells = Array.from({ length: C.daysInMonth(ym) }, (_, i) => {
      const iso = C.onDay(ym, i + 1), n = totals[iso] || 0, edge = iso === lst.from || (lst.from && iso === rangeEnd()), inside = lst.from && iso > lst.from && iso < rangeEnd();
      return `<button data-act="cal-day" data-d="${iso}" class="${iso === today() ? 'is-today' : ''} ${inside ? 'inside' : ''}" aria-pressed="${Boolean(edge)}" aria-label="Ngày ${i + 1}, ${n ? fmt(n) + ' đồng' : 'không chi'}" style="--heat:${n ? Math.round(14 + 46 * n / max) : 0}%"><span>${i + 1}</span><small class="num">${n ? short(n) : ''}</small></button>`;
    }).join('');
    return `<section class="card cal"><div class="two"><label class="field"><span>Từ ngày</span><input type="date" id="from" value="${lst.from}"></label><label class="field"><span>Đến ngày</span><input type="date" id="to" value="${lst.to}"></label></div>
      <div class="filters in">${rangePresets().map(([t, a, b]) => `<button data-act="range" data-a="${a}" data-b="${b}" aria-pressed="${lst.from === a && rangeEnd() === b}">${esc(t)}</button>`).join('')}</div>
      <div class="cal-head" aria-hidden="true">${['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map(d => `<span>${d}</span>`).join('')}</div><div class="cal-grid">${'<i></i>'.repeat(lead)}${cells}</div></section>`;
  }
  function setRange(a, b) {
    if (a && b && a > b) [a, b] = [b, a];
    lst.from = a; lst.to = b && b !== a ? b : '';
    render();
  }

  // Chi tiết một danh mục: so với tháng trước và các khoản trong tháng.
  function catDetail(id) {
    const cat = state.cats.find(c => c.id === id);
    if (!cat) return;
    const items = C.expensesIn(state, ym).filter(e => e.cat === id).sort(byNewest);
    const total = C.sum(items.map(e => e.amount));
    const prev = C.sum(C.expensesIn(state, C.addMonths(ym, -1)).filter(e => e.cat === id).map(e => e.amount));
    const diff = total - prev;
    open(`<h2>${esc(cat.name)}</h2><div class="center" style="${hue(cat)}">${icon(cat)}<p class="figure num">${fmt(total)} đ</p>
      <p class="dim small" style="margin:0">${prev ? (diff ? `${diff > 0 ? 'Nhiều hơn' : 'Ít hơn'} tháng trước ${fmt(Math.abs(diff))} đ` : 'Bằng tháng trước') : 'Tháng trước không chi'}${cat.limit ? `<br>Hạn mức ${fmt(cat.limit)} đ, ${total > cat.limit ? `vượt ${fmt(total - cat.limit)}` : `còn ${fmt(cat.limit - total)}`} đ` : ''}</p></div>
      <div>${items.map(e => expenseRow(e, true)).join('') || '<p class="dim small center">Tháng này chưa có khoản nào.</p>'}</div>
      <p class="err"></p><div class="actions"><button type="button" class="btn" data-close>Đóng</button><button type="button" class="btn primary" data-limit>Hạn mức</button></div>`, () => { });
    $('[data-limit]', dlg).addEventListener('click', () => simpleForm('cat', id));
  }

  /* ---------- Khoản cố định ---------- */
  function recurForm(id) {
    const old = state.recurs.find(x => x.id === id);
    const srcs = state.srcs.filter(s => !s.later);
    const e = old || { name: '', amount: 0, cat: state.cats[0].id, src: srcs.length ? srcs[0].id : '', need: 'can', day: 1 };
    const form = open(`<h2>${old ? 'Sửa khoản cố định' : 'Thêm khoản cố định'}</h2>
      <label class="field"><span>Tên</span><input name="name" maxlength="60" autocomplete="off" value="${esc(e.name)}" placeholder="Tiền mạng, Netflix…"></label>
      <div class="two"><label class="field"><span>Số tiền</span><input name="amount" data-money autocomplete="off" value="${e.amount ? fmt(e.amount) : ''}" placeholder="0"></label>
      <label class="field"><span>Ngày trong tháng</span><input name="day" type="number" inputmode="numeric" min="1" max="31" value="${e.day}"></label></div>
      <label class="field"><span>Danh mục</span><select name="cat">${state.cats.map(c => `<option value="${c.id}" ${c.id === e.cat ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
      <label class="field"><span>Nguồn tiền</span><select name="src">${srcs.map(s => `<option value="${s.id}" ${s.id === e.src ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>
      <p class="dim small" style="margin:0">Tới ngày, app hỏi trên Tổng quan. Bấm Ghi mới tính vào chi tiêu.</p>${buttons('Lưu', old ? 'Xóa' : '')}`, f => {
      const name = f.elements.name.value.trim(), amount = money(f, 'amount'), day = Number(f.elements.day.value);
      if (!name) return 'Nhập tên khoản.';
      if (!amount || amount < 1000) return 'Nhập số tiền từ 1.000 đ.';
      if (!Number.isInteger(day) || day < 1 || day > 31) return 'Ngày từ 1 đến 31.';
      if (!f.elements.src.value) return 'Cần một nguồn tiền không phải trả sau.';
      const next = { id: old ? old.id : uid('r'), name, amount, cat: f.elements.cat.value, src: f.elements.src.value, need: 'can', day, done: old ? old.done : C.addMonths(C.monthOf(today()), -1) };
      if (old) state.recurs[state.recurs.indexOf(old)] = next; else state.recurs.push(next);
      commit('Đã lưu');
    });
    const del = $('[data-del]', form);
    if (del) del.addEventListener('click', () => { state.recurs = state.recurs.filter(x => x.id !== old.id); dlg.close(); commit('Đã xóa khoản cố định'); });
  }

  /* ---------- Quỹ để dành ---------- */
  let moneyTab = 'debts';
  const stampDay = ms => { const s = C.toISO(new Date(ms)); return `${dm(s)}/${s.slice(0, 4)}`; };
  const paidDebts = () => state.debts.filter(d => d.doneAt && !d.gone).sort((a, b) => b.doneAt - a.doneAt);
  const moneySeg = () => `<div class="seg" role="group" aria-label="Nợ, đã thanh toán, quỹ">${[['debts', 'Khoản nợ'], ['paid', `Đã thanh toán${paidDebts().length ? ` (${paidDebts().length})` : ''}`], ['goals', 'Quỹ']].map(([v, t]) => `<button data-act="money-tab" data-v="${v}" aria-pressed="${moneyTab === v}">${t}</button>`).join('')}</div>`;
  // Lưu vết các khoản đã trả xong: chỉ xem, không có ô tích.
  function historyView() {
    const h = C.paidHistory(state);
    if (!h.count) return '';
    const fold = (id, cls, head, body) => `<details class="${cls}" data-debt="${id}" ${openDebts.has(id) ? 'open' : ''}><summary>${head}</summary>${body}</details>`;
    const fee = v => (v ? `, gồm lãi, phí ${fmt(v)} đ` : '');
    const one = ({ debt: d, total, fee: f }) => fold('h-' + d.id, 'hist', `<span class="grow"><b>${esc(d.name)}</b><small>Trả xong ${stampDay(d.doneAt)}${fee(f)}</small></span>${vnd(total)}`,
      d.items.map(i => `<div class="row"><span>${d.dueDay ? `Hạn ${dm(C.dueDate(d, i))}/${i.month.slice(0, 4)}` : monthName(i.month)}${i.paidAt ? ` <small class="dim">trả ${stampDay(i.paidAt)}</small>` : ''}</span>${vnd(i.amount)}</div>`).join(''));
    return fold('hist', 'card debt', `<span class="grow"><b>Lịch sử đã trả</b><small>${h.count} khoản${fee(h.fee)}</small></span><span class="num">${fmt(h.total)} đ</span>`,
      h.months.map(m => `<h3 class="hist-month"><span>${monthName(m.month)}</span><span class="num">${fmt(m.total)} đ</span></h3>${m.list.map(one).join('')}`).join(''));
  }
  function goalsView() {
    const add = '<button class="btn wide" data-act="edit-goal">Thêm quỹ</button>';
    if (!state.goals.length) return cols(moneySeg() + `<div class="card empty"><p>Để dành dần cho khoản lớn biết trước: Tết, sửa xe, điện thoại.</p><button class="btn primary" data-act="edit-goal">Tạo quỹ đầu tiên</button></div>`);
    const month = C.monthOf(today()), infos = state.goals.map(g => ({ g, x: C.goalInfo(g, month) }));
    const plan = state.months[month], put = C.sum(infos.map(i => i.x.thisMonth));
    return cols(moneySeg() + add + `<section class="card sum save"><p class="dim small" style="margin:0">Đã để dành</p><p class="figure num">${fmt(C.sum(infos.map(i => i.x.saved)))} đ</p><p class="dim small" style="margin:0">Tháng này đã góp ${fmt(put)} đ${plan && plan.saving ? `, kế hoạch tiết kiệm ${fmt(plan.saving)} đ` : ''}</p></section>`,
      infos.map(({ g, x }) => `<section class="card goal"><div class="head"><h2>${esc(g.name)}</h2><b class="num ${x.left ? '' : 'good'}">${x.left ? Math.floor(x.saved / g.target * 100) + '%' : 'Đủ rồi'}</b></div>
        ${bar(Math.min(1, x.saved / g.target), `${g.name}: ${fmt(x.saved)} trên ${fmt(g.target)} đồng`)}<p class="dim small" style="margin:8px 0 12px">${fmt(x.saved)} / ${fmt(g.target)} đ${x.left && g.deadline ? (x.months ? `<br>Góp ${fmt(x.perMonth)} đ mỗi tháng để kịp ${monthName(g.deadline).toLowerCase()}` : `<br><span class="bad">Đã qua hạn ${monthName(g.deadline).toLowerCase()}</span>`) : ''}</p>
        <div class="actions"><button class="btn primary" data-act="put-goal" data-id="${g.id}">Góp hoặc rút</button><button class="btn" data-act="edit-goal" data-id="${g.id}">Sửa</button></div></section>`).join(''));
  }
  function goalForm(id) {
    const old = state.goals.find(x => x.id === id);
    const form = open(`<h2>${old ? 'Sửa quỹ' : 'Thêm quỹ'}</h2><label class="field"><span>Tên quỹ</span><input name="name" maxlength="60" autocomplete="off" value="${old ? esc(old.name) : ''}" placeholder="Tết, sửa xe…"></label>
      <label class="field"><span>Cần có</span><input name="target" data-money autocomplete="off" value="${old ? fmt(old.target) : ''}" placeholder="0"></label>
      <label class="field"><span>Cần vào</span><select name="deadline"><option value="">Không gấp</option>${monthOptions(old && old.deadline ? old.deadline : '', C.monthOf(today()), 37)}</select></label>${buttons('Lưu', old ? 'Xóa' : '')}`, f => {
      const name = f.elements.name.value.trim(), target = money(f, 'target');
      if (!name) return 'Nhập tên quỹ.';
      if (!target || target < 1000) return 'Nhập số tiền cần có.';
      const g = old || { id: uid('g'), log: [] };
      g.name = name; g.target = target; g.deadline = f.elements.deadline.value;
      if (!old) state.goals.push(g);
      commit('Đã lưu');
    });
    const del = $('[data-del]', form);
    if (del) del.addEventListener('click', () => { const saved = C.goalInfo(old, C.monthOf(today())).saved; dlg.close(); confirmBox('Xóa quỹ?', `${old.name} đang có ${fmt(saved)} đ. Xóa quỹ chỉ xóa ghi chép, tiền thật của bạn không đổi.`, 'Xóa', () => { state.goals = state.goals.filter(x => x.id !== old.id); commit('Đã xóa'); }); });
  }
  function putForm(id) {
    const g = state.goals.find(x => x.id === id), saved = C.goalInfo(g, C.monthOf(today())).saved;
    open(`<h2>${esc(g.name)}</h2><label class="amount-box"><span>Đang có ${fmt(saved)} đ</span><input class="amount" name="amount" data-money inputmode="numeric" autocomplete="off" placeholder="0"></label>
      <div class="seg"><label><input type="radio" name="dir" value="1" checked><span>Góp vào</span></label><label><input type="radio" name="dir" value="-1"><span>Rút ra</span></label></div>
      <p class="dim small" style="margin:0">Không trừ vào ngân sách chi tiêu, vì kế hoạch tháng đã trừ phần tiết kiệm.</p>${buttons('Lưu')}`, f => {
      const amount = money(f, 'amount'), dir = Number(f.elements.dir.value);
      if (!amount || amount < 1000) return 'Nhập số tiền từ 1.000 đ.';
      if (dir < 0 && amount > saved) return `Quỹ chỉ có ${fmt(saved)} đ.`;
      g.log.push({ date: today(), amount: amount * dir });
      commit(dir > 0 ? 'Đã góp ' + fmt(amount) + ' đ' : 'Đã rút ' + fmt(amount) + ' đ');
    });
    $('#dlg input[name=amount]').focus();
  }
  /* Thẻ Tiết kiệm ở trang Kế hoạch. Gom hai thứ vào một chỗ:
     - Số tiết kiệm của tháng đang xem: là kế hoạch, được trừ khỏi phần để chi tiêu. Sửa bằng nút "Sửa số".
     - Các quỹ: tiền đã để dành thật cho từng việc (Tết, sửa xe), ghi bằng nút Góp. Góp vào quỹ không trừ thêm vào phần để chi tiêu.
     s: bản tổng kết của tháng đang xem (C.summary). Thẻ Quỹ ở trang Nợ, quỹ vẫn còn, là nơi đổi tên, đổi mục tiêu, xóa quỹ. */
  function savingsCard(s) {
    const cur = C.monthOf(today()), infos = state.goals.map(g => ({ g, x: C.goalInfo(g, cur) }));
    const put = C.sum(state.goals.map(g => C.goalInfo(g, ym).thisMonth)), showPut = ym <= cur || put !== 0;
    const tip = !s.saving ? `${monthName(ym)} chưa đặt số để dành. Bấm Sửa số để đặt.`
      : ym !== cur || !state.goals.length ? '' : put >= s.saving ? 'Tháng này đã góp đủ số để dành.' : `Góp thêm ${fmt(s.saving - put)} đ nữa là đủ số để dành tháng này.`;
    const funds = infos.map(({ g, x }) => {
      const hint = !x.left ? 'Đã đủ mục tiêu' : !g.deadline ? `Còn thiếu ${fmt(x.left)} đ` : x.months ? `Góp ${fmt(x.perMonth)} đ mỗi tháng để kịp ${monthName(g.deadline).toLowerCase()}` : `Đã qua hạn ${monthName(g.deadline).toLowerCase()}, còn thiếu ${fmt(x.left)} đ`;
      return `<div class="fund"><div class="head"><b>${esc(g.name)}</b><span class="num${x.left ? '' : ' good'}">${fmt(x.saved)} / ${fmt(g.target)}&nbsp;đ</span></div>
        ${bar(Math.min(1, x.saved / g.target), `${g.name}: ${fmt(x.saved)} trên ${fmt(g.target)} đồng`)}
        <div class="fund-foot"><span class="dim small">${hint}</span><button class="btn" data-act="put-goal" data-id="${g.id}" aria-label="${esc('Góp hoặc rút: ' + g.name)}">Góp</button></div></div>`;
    }).join('');
    return `<section class="card savings"><div class="card-head"><h2>Tiết kiệm</h2><button class="link" data-act="edit-saving">Sửa số</button></div>
      <div class="rows"><div class="row"><span><i class="dot k2"></i>Để dành trong tháng</span>${vnd(s.saving)}</div>${showPut && state.goals.length ? `<div class="row"><span>Đã góp vào quỹ trong tháng</span>${vnd(put)}</div>` : ''}</div>
      ${showPut && state.goals.length && s.saving > 0 ? bar(Math.min(1, put / s.saving), `Đã góp ${fmt(put)} trên ${fmt(s.saving)} đồng để dành trong tháng`) : ''}
      ${tip ? `<p class="dim small tip-line">${tip}</p>` : ''}
      <p class="sub-h"><span>Quỹ</span>${infos.length ? `<span class="num">Đang có ${fmt(C.sum(infos.map(i => i.x.saved)))}&nbsp;đ</span>` : ''}</p>
      ${funds || '<p class="dim small" style="margin:0">Chưa có quỹ nào. Quỹ là nơi ghi tiền đã để dành cho một việc biết trước: Tết, sửa xe, điện thoại.</p>'}
      <button class="btn wide" data-act="edit-goal">Thêm quỹ</button>
      ${infos.length ? '<button class="link" data-act="open-goals">Sửa hoặc xóa quỹ</button>' : ''}</section>`;
  }
  // Sửa riêng số tiết kiệm của tháng đang xem, không đụng tới thu nhập. Mở từ nút "Sửa số" ở thẻ Tiết kiệm.
  function savingForm() {
    const s = C.summary(state, ym, today());
    open(`<h2>Tiết kiệm ${monthName(ym).toLowerCase()}</h2><label class="amount-box"><span>Muốn để dành trong tháng</span><input class="amount" name="saving" data-money inputmode="numeric" autocomplete="off" value="${s.saving ? fmt(s.saving) : ''}" placeholder="0"></label>
      <p class="dim small" style="margin:0">${s.income ? `Thu nhập ${fmt(s.income)} đ, nợ phải trả ${fmt(s.due)} đ. Để dành tối đa ${fmt(s.maxSaving)} đ thì vẫn đủ trả nợ.` : `${monthName(ym)} chưa nhập thu nhập.`} Số để dành được trừ khỏi phần để chi tiêu của tháng.</p>${buttons('Lưu')}`, f => {
      const saving = money(f, 'saving');
      if (!Number.isSafeInteger(saving)) return 'Số tiết kiệm chưa đúng.';
      C.setSaving(state, ym, saving);
      commit('Đã lưu số tiết kiệm');
    });
    $('#dlg input[name=saving]').focus();
  }

  /* ---------- Các trang ---------- */
  const pages = {
    home() {
      const s = C.summary(state, ym, today());
      const over = s.hasPlan && s.left < 0;
      let label = 'còn lại', value = null, sub = '', act = '';
      if (!s.hasPlan) {
        label = 'Chưa có kế hoạch';
        sub = 'Nhập lương và số muốn tiết kiệm để biết tháng này còn lại bao nhiêu.';
        act = '<button class="btn primary" data-go="plan">Lập kế hoạch</button>';
      } else {
        value = Math.abs(s.left);
        if (s.shortage) {
          label = 'đang thiếu';
          // Tháng mới chỉ có khoản thu ghi theo ngày (chưa nhập lương, chưa đặt số để dành) thì nói theo cách khác.
          const bare = !C.hasFixedPlan(state.months[ym]);
          sub = bare ? 'Các khoản thu đã ghi chưa đủ cho nợ phải trả trong tháng.' : `Trả nợ xong để dành được tối đa ${fmt(s.maxSaving)} đ, kế hoạch đang là ${fmt(s.saving)} đ.`;
          act = `<button class="btn" data-go="plan">${bare ? 'Mở Kế hoạch' : 'Sửa kế hoạch'}</button>`;
        } else if (over) label = 'vượt ngân sách';
        else if (s.isCurrent) sub = s.leftToday < 0 ? `<span class="pill">Hôm nay <b class="bad">vượt ${fmt(-s.leftToday)} đ</b></span><span>so với mức ${fmt(s.perDay)} đ mỗi ngày</span>` : `<span class="pill">Hôm nay còn <b>${fmt(s.leftToday)} đ</b></span><span>Mức ${fmt(s.perDay)} đ mỗi ngày, còn ${s.daysLeft} ngày</span>`;
        else if (s.daysLeft) sub = `Mức mỗi ngày ${fmt(s.perDay)} đ`;
      }
      // Vòng chia theo tiền đi đâu, giống thanh ở trang Kế hoạch; chỗ giữa là số còn lại.
      const parts = s.hasPlan ? [['k1', 'Trả nợ', s.due], ['k2', 'Tiết kiệm', s.saving], ['k4', 'Đã tiêu', s.spentCash], ['k3', 'Còn lại', Math.max(0, s.left)]] : [];
      // Mỗi phần là một cung bo tròn hai đầu, giữa các cung có khe hở. Phần quá nhỏ vẫn hiện thành một chấm.
      const R = 86, W = 18, GAP = 6, MIN = W + GAP + 2, LEN = 2 * Math.PI * R, shown = parts.filter(p => p[2] > 0), whole = C.sum(shown.map(p => p[2]));
      let lens = shown.map(p => p[2] / whole * LEN);
      if (shown.length > 1) {
        const lack = C.sum(lens.map(l => Math.max(0, MIN - l))), room = C.sum(lens.map(l => Math.max(0, l - MIN)));
        lens = lens.map(l => (l < MIN ? MIN : room ? l - (l - MIN) * lack / room : l));
      }
      let turn = 0;
      const arcs = shown.map(([cls, name, v], i) => {
        const one = shown.length === 1, from = turn, dash = one ? LEN : Math.max(0.1, lens[i] - W - GAP);
        turn += lens[i];
        return `<circle class="arc ${cls}" cx="110" cy="110" r="${R}" style="--len:${dash.toFixed(1)}" stroke-dasharray="${dash.toFixed(1)} ${LEN.toFixed(1)}" transform="rotate(${(one ? -90 : (from + (W + GAP) / 2) / LEN * 360 - 90).toFixed(2)} 110 110)"><title>${name}: ${fmt(v)} đ (${Math.round(v / whole * 100)}%)</title></circle>`;
      }).join('');
      const ring = `<svg class="ring" viewBox="0 0 220 220" role="img" aria-label="${esc(value === null ? label : `${label}: ${fmt(value)} đồng`)}">
        <circle cx="110" cy="110" r="${R}"/>${arcs}
        ${value === null ? `<text x="110" y="115" class="lbl">${esc(label)}</text>` : `<text x="110" y="113" class="val ${fmt(value).length > 9 ? 'xlong' : fmt(value).length > 7 ? 'long' : ''}">${fmt(value)}</text><text x="110" y="138" class="lbl">đ ${esc(label)}</text>`}</svg>`;
      const tiles = parts.map(([cls, name, v]) => `<div class="leg"><span><i class="dot ${cls}"></i>${name}</span>${cls === 'k3' ? `<b class="${over ? 'bad' : ''}">${vnd(s.left)}</b>` : `<b>${vnd(v)}</b>`}</div>`).join('');
      const hero = `<section class="card hero${over ? ' over' : ''}">${s.hasPlan ? `<p class="income"><span>Thu nhập</span><b>${vnd(s.income)}</b></p>` : ''}${ring}${sub ? `<p class="sub">${sub}</p>` : ''}${act}
        ${s.hasPlan ? `<div class="legend">${tiles}</div>${s.spentLater ? `<p class="fine">Mua trả sau thêm ${fmt(s.spentLater)} đ, đã xếp vào các kỳ trả ở mục Nợ.</p>` : ''}${C.hasFixedPlan(state.months[ym]) ? '' : '<p class="fine">Thu nhập mới gồm các khoản thu đã ghi. Lương và số muốn để dành nhập ở trang Kế hoạch.</p>'}` : ''}</section>`;
      const cats = C.byCategory(state, ym).filter(c => c.spent || c.limit).sort((a, b) => b.spent - a.spent);
      const need = C.byNeed(state, ym);
      const last = C.lastMonths(state, ym, 6), max = Math.max(1, ...last.map(m => m.total));
      const recent = C.expensesIn(state, ym).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)).slice(0, 3);
      const unpaid = C.dueIn(state, ym).filter(d => !d.item.paid);
      const due = ym === C.monthOf(today()) ? C.recursDue(state, today()) : [];
      const vs = ym === C.monthOf(today()) ? C.vsLastMonth(state, today()) : null;
      // Nhận xét của AI chỉ hiện khi đã có key và tháng đã có khoản chi.
      const ai = A.loadCfg(), rev = ai.reviews[ym], points = rev ? A.cleanReview(rev) : [];
      const busy = reviewBusy === ym, off = reviewBusy ? 'disabled' : '';
      const review = ai.key && s.spentAll ? `<section class="card review"><div class="review-head"><h2>Nhận xét của AI</h2>${points.length ? `<button class="link" data-act="ai-review" ${off}>${busy ? 'Đang viết…' : 'Viết lại'}</button>` : ''}</div>${points.length
        ? `<ul>${points.map(p => `<li class="${p.tone}">${esc(p.text)}</li>`).join('')}</ul><p class="dim small">Viết lúc ${esc(new Date(rev.at || 0).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'numeric' }))}. Con số do app tính, lời là của AI.</p>`
        : `<p class="dim small">AI đọc các con số tổng của tháng rồi viết vài dòng. Không gửi từng khoản chi.</p><button class="btn" data-act="ai-review" ${off}>${busy ? 'Đang viết…' : 'Viết nhận xét'}</button>`}${reviewErr && reviewErr.ym === ym ? `<p class="err" role="alert">${esc(reviewErr.text)}</p>` : ''}</section>` : '';
      return cols(hero +
        due.map(({ recur: x, date }) => `<section class="card ask"><div class="grow"><b>${esc(x.name)}</b><small>${esc(dateName(date))}, ${fmt(x.amount)} đ</small></div><button class="btn" data-act="recur-skip" data-id="${x.id}">Bỏ qua</button><button class="btn primary" data-act="recur-add" data-id="${x.id}">Ghi</button></section>`).join('') +
        (vs ? `<p class="vs">${vs.now === vs.before ? 'Chi bằng cùng kỳ tháng trước' : `Chi <b class="${vs.now > vs.before ? 'bad' : 'good'}">${vs.now > vs.before ? 'nhiều hơn' : 'ít hơn'} ${short(Math.abs(vs.now - vs.before))}</b> so với cùng kỳ tháng trước`}</p>` : '') +

        (unpaid.length ? `<button class="banner" data-go="debts"><span>${unpaid.length} khoản cần trả trong tháng${unpaid[0].date ? `<small>${esc(unpaid[0].debt.name)} ${dueText(unpaid[0].date)}</small>` : ''}</span><b>${vnd(C.sum(unpaid.map(d => d.item.amount)))}</b></button>` : ''),
        `<section class="card"><h2>Theo danh mục</h2>${cats.length ? cats.map(c => `<button class="cat" data-act="cat" data-id="${c.cat.id}" style="${hue(c.cat)}">${icon(c.cat)}<div class="grow"><div class="head"><span>${esc(c.cat.name)}</span><span class="${c.ratio > 1 ? 'bad' : ''}">${vnd(c.spent)}${c.limit ? `<span class="dim small"> / ${short(c.limit)}</span>` : ''}</span></div>${bar(c.limit ? c.ratio : c.spent / Math.max(1, s.spentAll), c.cat.name, c.limit)}${c.limit && c.ratio >= 0.8 ? `<small class="${c.ratio > 1 ? 'bad' : 'warmtext'}">${c.ratio > 1 ? `Vượt ${fmt(c.spent - c.limit)} đ` : `Còn ${fmt(c.limit - c.spent)} đ`}</small>` : ''}</div></button>`).join('') : '<p class="dim" style="margin:0 0 12px">Chưa có khoản chi nào.</p><button class="btn wide" data-act="add-expense">Ghi khoản đầu tiên</button>'}</section>` + review,
        (recent.length ? `<section class="card"><h2>Mới ghi</h2>${recent.map(e => expenseRow(e, true)).join('')}<button class="link" data-go="list">Xem cả tháng</button></section>` : '') +
        (need.can + need.muon ? `<section class="card"><h2>Cần và muốn</h2><div class="split" role="img" aria-label="Cần ${fmt(need.can)} đồng, muốn ${fmt(need.muon)} đồng"><i style="flex:${need.can}"></i><i style="flex:${need.muon}"></i></div><div class="head"><span><i class="dot"></i>Cần ${vnd(need.can)}</span><span><i class="dot alt"></i>Muốn ${vnd(need.muon)}</span></div></section>` : '') +
        (last.some(m => m.total) ? `<section class="card"><h2>6 tháng gần đây</h2><div class="chart">${last.map(m => `<div class="${m.month === ym ? 'now' : ''}"><span class="num">${m.total ? short(m.total) : ''}</span><i style="height:${Math.round(m.total / max * 90)}px"></i><span>T${Number(m.month.slice(5))}</span></div>`).join('')}</div></section>` : ''));
    },

    list() {
      const all = C.expensesIn(state, ym);
      if (!all.length && !state.expenses.length) return `<div class="card empty"><p>${monthName(ym)} chưa ghi khoản nào.</p><button class="btn primary" data-act="add-expense">Ghi khoản chi</button></div>`;
      const used = state.cats.filter(c => all.some(e => e.cat === c.id));
      if (lst.cat && !used.some(c => c.id === lst.cat)) lst.cat = '';
      return cols(`<div class="seg" role="group" aria-label="Kiểu xem">${[['list', 'Danh sách'], ['cal', 'Lịch']].map(([v, t]) => `<button data-act="list-view" data-v="${v}" aria-pressed="${lst.view === v}">${t}</button>`).join('')}</div>` +
        (lst.view === 'cal' ? calendar() : `<input type="search" id="q" placeholder="Tìm nội dung, ví dụ cà phê" aria-label="Tìm khoản chi" autocomplete="off" value="${esc(lst.q)}">
        <div class="filters" role="group" aria-label="Lọc danh mục"><button data-act="list-cat" data-id="" aria-pressed="${!lst.cat}">Tất cả</button>${used.map(c => `<button data-act="list-cat" data-id="${c.id}" aria-pressed="${lst.cat === c.id}">${esc(c.name)}</button>`).join('')}</div>`),
        `<div id="results" class="stacked">${listResults()}</div>`);
    },

    plan() {
      const s = C.summary(state, ym, today()), plan = state.months[ym], from = prevPlan();
      const due = C.dueIn(state, ym);
      if (!plan) {
        const none = `<div class="card empty"><p>${monthName(ym)} chưa có kế hoạch.</p><div class="actions">${from ? `<button class="btn primary" data-act="copy-plan">Dùng như ${monthName(from).toLowerCase()}</button>` : ''}<button class="btn" data-act="edit-plan">Nhập mới</button></div><button class="link" data-act="add-income">Ghi một khoản thu</button></div>`;
        // Thẻ Tiết kiệm hiện ở mọi tháng, kể cả tháng chưa lập kế hoạch: lúc nào cũng thấy quỹ, góp được và đặt được số để dành.
        return cols(none + savingsCard(s));
      }
      const free = Math.max(0, s.budget);
      // Khoản thu có hai loại: thu nhập dự kiến nhập tay (không ghi ngày) và khoản thu ghi theo ngày, mới nhất ở trên.
      // bare: tháng này chưa có phần nhập tay, kế hoạch mới chỉ gồm các khoản thu ghi theo ngày.
      const fixed = C.fixedIncomes(plan), dated = C.datedIncomes(plan).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)), bare = !C.hasFixedPlan(plan);
      const SHOW = 6, many = dated.length > SHOW + 1, full = incomeOpen === ym, shown = many && !full ? dated.slice(0, SHOW) : dated;
      return cols(`<section class="card"><p class="dim small" style="margin:0">Thu nhập</p><p class="figure num">${fmt(s.income)} đ</p>
          <div class="stack" role="img" aria-label="Trả nợ ${fmt(s.due)} đồng, tiết kiệm ${fmt(s.saving)} đồng, chi tiêu ${fmt(free)} đồng"><i class="k1" style="flex:${s.due}"></i><i class="k2" style="flex:${s.saving}"></i><i class="k3" style="flex:${free}"></i></div>
          <div class="rows"><div class="row"><span><i class="dot k1"></i>Trả nợ</span>${vnd(s.due)}</div><div class="row"><span><i class="dot k2"></i>Tiết kiệm</span>${vnd(s.saving)}</div><div class="row"><span><i class="dot k3"></i>Để chi tiêu</span><b class="${s.budget < 0 ? 'bad' : ''}">${vnd(s.budget)}</b></div></div>
          ${s.shortage ? (bare ? `<p class="note">Thiếu <b>${fmt(s.shortage)} đ</b>: các khoản thu đã ghi chưa đủ cho nợ phải trả trong tháng.</p>` : `<p class="note">Thiếu <b>${fmt(s.shortage)} đ</b>. Muốn đủ, để dành tối đa <b>${fmt(s.maxSaving)} đ</b> tháng này.</p>`) : ''}
          ${bare ? '<p class="dim small" style="margin:0 0 10px">Thu nhập tháng này mới gồm các khoản thu đã ghi theo ngày. Có lương, khoản thu cố định hoặc muốn để dành thì nhập ở nút dưới đây.</p>' : ''}
          <button class="btn primary wide" data-act="edit-plan">Sửa thu nhập và tiết kiệm</button>${bare && from ? `<button class="btn wide" data-act="copy-plan" style="margin-top:8px">Dùng như ${monthName(from).toLowerCase()}</button>` : ''}</section>${savingsCard(s)}`,
        `<section class="card incomes"><h2>Các khoản thu</h2>
          ${fixed.length ? `${dated.length ? '<p class="sub-h"><span>Thu nhập dự kiến</span></p>' : ''}<div class="rows">${fixed.map(i => `<div class="row"><span>${esc(i.name)}</span>${vnd(i.amount)}</div>`).join('')}</div>` : ''}
          ${dated.length ? `<p class="sub-h"><span>Đã ghi theo ngày</span><span class="num">${dated.length} khoản · ${fmt(C.sum(dated.map(i => i.amount)))}&nbsp;đ</span></p><div>${shown.map(incomeRow).join('')}</div>${many ? `<button class="link" data-act="income-all">${full ? 'Thu gọn' : `Xem cả ${dated.length} khoản`}</button>` : ''}` : ''}
          ${fixed.length || dated.length ? '' : '<p class="dim" style="margin:0">Chưa có.</p>'}
          <button class="btn wide" data-act="add-income">Thêm khoản thu</button>
          ${dated.length ? '<p class="dim small" style="margin:10px 0 0">Bấm vào một khoản đã ghi theo ngày để sửa hoặc xóa.</p>' : ''}</section>`,
        `<section class="card"><h2>Phải trả trong tháng</h2><div class="rows">${due.map(d => `<div class="row"><span>${esc(d.debt.name)}${d.item.paid ? ' <span class="good small">đã trả</span>' : d.date ? ` <span class="dim small">${dueText(d.date)}</span>` : ''}</span>${vnd(d.item.amount)}</div>`).join('') || '<p class="dim" style="margin:0">Không có khoản nợ nào đến hạn.</p>'}</div><button class="link" data-go="debts">Xem khoản nợ</button></section>`);
    },

    debts() {
      if (moneyTab === 'goals') return goalsView();
      const period = C.monthOf(today());
      const add = '<button class="btn wide" data-act="edit-debt">Thêm khoản nợ</button>';
      const active = state.debts.filter(d => !d.doneAt);
      if (!active.length && moneyTab === 'debts') return cols(moneySeg() + add + `<div class="card empty"><p>Không còn khoản nợ nào. Mua bằng nguồn trả sau sẽ tự thêm vào đây.</p></div>`);
      const totals = active.map(d => C.debtTotals(d));
      const all = C.sum(totals.map(t => t.total)), paid = C.sum(totals.map(t => t.paid));
      const check = (d, i, n, withName) => `<label class="check ${i.paid ? 'done' : ''}"><input type="checkbox" data-act="paid" data-id="${d.id}" data-n="${n}" ${i.paid ? 'checked' : ''}><span>${withName ? `<b>${esc(d.name)}</b><small>${C.isOverdue(d, i, today()) ? `<span class="bad">${d.dueDay ? dueText(C.dueDate(d, i)) : `Quá hạn, ${monthName(i.month).toLowerCase()}`}</span>` : d.dueDay ? dueText(C.dueDate(d, i)) : monthName(i.month)}</small>` : d.dueDay ? `${dm(C.dueDate(d, i))}/${i.month.slice(0, 4)}` : monthName(i.month)}${!withName && i.paid && i.paidAt ? `<small>Trả ${stampDay(i.paidAt)}</small>` : ''}</span>${vnd(i.amount)}</label>`;
      // Nợ sinh từ mua trả sau gom theo hóa đơn (nguồn + ngày hạn); nợ nhập tay để riêng.
      const auto = C.autoDebtIds(state), bills = C.bills(state).filter(b => !b.settled);
      const billName = b => (b.date ? `${dm(b.date)}/${b.date.slice(0, 4)}` : monthName(b.month));
      const billRow = (b, withName) => {
        const late = C.billOverdue(b, today());
        const note = `${b.refs.length} khoản${b.done && !b.paid ? `, đã trả ${b.done}` : ''}`;
        const when = b.date ? (withName ? dueText(b.date) : dueText(b.date).replace(/^[^,]+, /, '')) : monthName(b.month);
        return `<label class="check ${b.paid ? 'done' : ''}"><input type="checkbox" data-act="bill" data-key="${esc(b.key)}" ${b.paid ? 'checked' : ''} ${b.done && !b.paid ? 'data-part' : ''}><span>${withName ? `<b>${esc(b.name)}</b>` : billName(b)}<small>${withName || !b.paid ? `<span class="${late ? 'bad' : ''}">${when}</span>, ` : ''}${note}</small></span>${vnd(b.total)}</label>`;
      };
      const manual = active.filter(d => !auto.has(d.id)), linked = active.filter(d => auto.has(d.id));
      if (moneyTab === 'paid') {
        const when = d => { const x = new Date(d.doneAt), day = C.toISO(x); return `${day === today() ? 'hôm nay' : dm(day)} ${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`; };
        const rest = d => { const h = C.hoursLeft(d, Date.now()); return h > 1 ? `còn sửa được ${h} giờ` : 'còn sửa được chưa tới 1 giờ'; };
        const list = paidDebts();
        return cols(moneySeg() + (list.length ? `<p class="dim small" style="margin:0 4px">Bấm nhầm thì bỏ tích kỳ đó, khoản nợ sẽ về lại Khoản nợ. Sau 1 ngày khoản tự chuyển vào Lịch sử và không sửa được nữa.</p>` : '<div class="card empty"><p>Chưa có khoản nào vừa trả xong. Trả hết mọi kỳ thì khoản nợ chuyển vào đây 1 ngày.</p></div>'),
          list.map(d => `<details class="card debt" data-debt="${d.id}" ${openDebts.has(d.id) ? 'open' : ''}><summary><span class="grow"><b>${esc(d.name)}</b><small>Trả xong ${when(d)}, ${rest(d)}</small></span><span class="num good">${fmt(C.debtTotals(d).total)} đ</span></summary>
          <div style="margin-top:6px">${d.items.map((i, n) => check(d, i, n)).join('')}</div><button class="link" data-act="edit-debt" data-id="${d.id}">Sửa hoặc xóa</button></details>`).join('') + historyView());
      }
      const dueNow = [];
      manual.forEach(d => d.items.forEach((i, n) => { if (!i.paid && (i.month <= period || C.isOverdue(d, i, today()))) dueNow.push({ d, i, n }); }));
      const key = x => C.dueDate(x.d, x.i) || x.i.month + '-31';
      dueNow.sort((a, b) => key(a).localeCompare(key(b)));
      const late = dueNow.filter(x => C.isOverdue(x.d, x.i, today()));
      const billsNow = bills.filter(b => !b.paid && (b.month <= period || C.billOverdue(b, today())));
      const byLeft = list => [...list].sort((a, b) => (C.debtTotals(b).left > 0) - (C.debtTotals(a).left > 0));
      const card = d => {
        const t = C.debtTotals(d), next = d.items.find(i => !i.paid);
        return `<details class="card debt" data-debt="${d.id}" ${openDebts.has(d.id) ? 'open' : ''}><summary><span class="grow"><b>${esc(d.name)}</b><small>${next ? `Kỳ tới ${d.dueDay ? dm(C.dueDate(d, next)) : monthName(next.month).toLowerCase()}: ${fmt(next.amount)} đ` : 'Đã trả xong'}</small></span><span class="num ${t.left ? '' : 'good'}">${t.left ? fmt(t.left) + ' đ' : 'Xong'}</span></summary>
          ${bar(t.total ? t.paid / t.total : 0, 'Đã trả')}${t.fee ? `<p class="dim small" style="margin:8px 0 0">Gồm lãi, phí ${fmt(t.fee)} đ${d.rate ? ` (${C.formatRate(d.rate)}% mỗi tháng)` : ''}</p>` : ''}<div style="margin-top:6px">${d.items.map((i, n) => check(d, i, n)).join('')}</div>
          <button class="link" data-act="edit-debt" data-id="${d.id}">Sửa khoản nợ</button></details>`;
      };
      return cols(moneySeg() + add + `<section class="card sum owe"><p class="dim small" style="margin:0">Còn phải trả</p><p class="figure num">${fmt(all - paid)} đ</p>${bar(all ? paid / all : 0, 'Đã trả')}<p class="dim small" style="margin:8px 0 0">Đã trả ${fmt(paid)} / ${fmt(all)} đ</p></section>` +
        (dueNow.length || billsNow.length ? `<section class="card"><h2>Cần trả đến hết tháng này</h2>${billsNow.map(b => billRow(b, true)).join('')}${dueNow.map(x => check(x.d, x.i, x.n, true)).join('')}${late.length ? `<button class="link" data-act="pay-late">Đã trả hết khoản quá hạn (${late.length})</button>` : ''}</section>` : ''),
        [...new Set(bills.map(b => b.src))].map(src => {
          const list = bills.filter(b => b.src === src), next = list.find(b => !b.paid);
          const total = C.sum(list.map(b => b.total)), left = C.sum(list.map(b => b.left)), fee = C.sum(list.flatMap(b => b.refs).map(i => i.fee || 0));
          const id = 'bill-' + src, one = linked.filter(d => state.expenses.some(e => e.debtId === d.id && e.src === src));
          return `<details class="card debt" data-debt="${id}" ${openDebts.has(id) ? 'open' : ''}><summary><span class="grow"><b>${esc(list[0].name)}</b> <small>${next ? `Hóa đơn tới ${billName(next)}: ${fmt(next.left)} đ` : 'Đã trả xong'}</small></span><span class="num ${left ? '' : 'good'}">${left ? fmt(left) + ' đ' : 'Xong'}</span></summary>
          ${bar(total ? (total - left) / total : 0, 'Đã trả')}${fee ? `<p class="dim small" style="margin:8px 0 0">Gồm lãi, phí ${fmt(fee)} đ</p>` : ''}<div style="margin-top:6px">${list.map(b => billRow(b)).join('')}</div>
          <details class="plain" data-debt="${id}-x" ${openDebts.has(id + '-x') ? 'open' : ''}><summary>Từng khoản mua (${one.length})</summary>${byLeft(one).map(d => { const x = state.expenses.find(e => e.debtId === d.id); return `<button class="item" data-act="edit-debt" data-id="${d.id}"><span class="grow"><b>${esc(x.note || (state.cats.find(c => c.id === x.cat) || { name: '' }).name)}</b><span class="meta">Mua ${dm(x.date)}, ${d.items.length} kỳ, còn ${fmt(C.debtTotals(d).left)} đ</span></span>${vnd(x.amount)}</button>`; }).join('')}</details></details>`;
        }).join(''),
        byLeft(manual).map(card).join(''));
    },

    settings() {
      const chev = '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
      return cols(`<section class="card"><h2>Chuyển sang máy khác</h2><p class="dim small" style="margin:0 0 12px">Dữ liệu chỉ nằm trên máy này. Để dùng trên iPhone: gửi ở máy cũ, rồi nhận ở máy mới.</p>
        <div class="actions"><button class="btn primary" data-act="send">Gửi dữ liệu</button><button class="btn" data-act="receive">Nhận dữ liệu</button></div></section>
      <section class="card"><h2>Danh mục và hạn mức mỗi tháng</h2><div>${state.cats.map(c => `<button class="item" data-act="edit-cat" data-id="${c.id}">${icon(c)}<span class="grow"><b>${esc(c.name)}</b></span><span class="dim">${c.limit ? vnd(c.limit) : 'Không giới hạn'}</span>${chev}</button>`).join('')}</div><button class="link" data-act="edit-cat">Thêm danh mục</button></section>`,
      `<section class="card"><h2>Khoản cố định hằng tháng</h2><div>${state.recurs.map(x => `<button class="item" data-act="edit-recur" data-id="${x.id}"><span class="grow"><b>${esc(x.name)}</b><span class="meta">Ngày ${x.day} hằng tháng</span></span>${vnd(x.amount)}${chev}</button>`).join('') || '<p class="dim small" style="margin:0">Tiền mạng, điện thoại, gói đăng ký. Tới ngày app sẽ hỏi để ghi bằng một chạm.</p>'}</div><button class="link" data-act="edit-recur">Thêm khoản cố định</button></section>
      <section class="card"><h2>Nguồn tiền</h2><div>${state.srcs.map(s => `<button class="item" data-act="edit-src" data-id="${s.id}"><span class="grow"><b>${esc(s.name)}</b></span><span class="dim small">${!s.later ? 'Trừ ngay' : s.rule === 'cycle' ? `Kiểm kê ${s.stmtDay}, trả ${s.dueDay}` : s.rule === 'same' ? 'Cùng ngày tháng sau' : 'Trả sau'}</span>${chev}</button>`).join('')}</div><button class="link" data-act="edit-src">Thêm nguồn tiền</button></section>`,
      aiCard() + `<section class="card"><h2>Sao lưu</h2><p class="dim small" style="margin:0 0 12px">Xóa dữ liệu trình duyệt, xóa biểu tượng app hoặc mất máy là mất hết. Hãy tải file sao lưu mỗi tuần.</p>
        <div class="actions"><button class="btn" data-act="export">Tải file sao lưu</button><button class="btn" data-act="csv">Xuất CSV cho Excel</button></div></section>
      <button class="btn danger wide" data-act="wipe">Xóa tất cả trên máy này</button>`);
    }
  };

  /* ---------- Hộp thoại ---------- */
  function open(html, onSubmit) {
    dlg.innerHTML = `<form novalidate>${html}</form>`;
    const form = $('form', dlg);
    form.addEventListener('submit', ev => {
      ev.preventDefault();
      const msg = onSubmit(form);
      if (msg) $('.err', form).textContent = msg; else if ($('form', dlg) === form) dlg.close(); // onSubmit có thể đã mở hộp hỏi lại
    });
    const actions = $('.actions', form), title = $('h2', form), ok = actions && $('.primary', actions);
    if (ok && !form.hasAttribute('data-confirm') && !$('[data-confirm]', form)) {
      const top = document.createElement('div');
      top.className = 'sheet-top';
      top.append($('[data-close]', actions), title, ok);
      form.prepend(top);
      const del = $('[data-del]', actions);
      if (del) { del.className = 'del'; actions.replaceWith(del); } else actions.remove();
    }
    if (dlg.open) dlg.close();
    dlg.showModal();
    dlg.scrollTop = 0;
    return form;

  }
  const buttons = (ok, del) => `<p class="err" role="alert"></p><div class="actions">${del ? `<button type="button" class="btn danger" data-del>${del}</button>` : ''}<button type="button" class="btn" data-close>Hủy</button><button class="btn primary">${ok}</button></div>`;
  function confirmBox(title, text, ok, fn) {
    const form = open(`<h2>${esc(title)}</h2><p data-confirm style="margin:0">${esc(text)}</p>${buttons(ok)}`, () => { fn(); });
    // Nút xác nhận việc xóa tô màu đỏ, để khó bấm nhầm hơn.
    if (ok.startsWith('Xóa')) form.querySelector('.btn.primary').classList.add('warn');
  }
  const monthOptions = (selected, from, count) => {
    const list = Array.from({ length: count }, (_, i) => C.addMonths(from, i));
    if (selected && !list.includes(selected)) list.unshift(selected);
    return list.map(m => `<option value="${m}" ${m === selected ? 'selected' : ''}>${monthName(m)}</option>`).join('');
  };
  function money(form, name) {
    const n = C.parseMoney(form.elements[name].value);
    return Number.isSafeInteger(n) && n <= 1e11 ? n : NaN;
  }
  // Rời ô thì hiện lại số có dấu chấm, vd 35k -> 35.000
  dlg.addEventListener('focusout', ev => {
    if (!ev.target.matches('[data-money]')) return;
    const n = C.parseMoney(ev.target.value);
    if (n) ev.target.value = fmt(n);
  });

  const makeDebt = (src, e, id, n, start, rate) => {
    const cat = state.cats.find(c => c.id === e.cat), due = C.firstDue(src, e.date).dueDay;
    return { id, ...(due ? { dueDay: due } : {}), name: `${src.name}: ${e.note || cat.name}`.slice(0, 300), items: C.buildItems(src.fees, e.amount, n, start, rate || 0, { date: e.date, dueDay: due }), ...(rate ? { rate } : {}) };
  };
  /* ---------- Ghi, sửa, xóa một khoản chi trong sổ ----------
     Dùng chung cho form Sửa khoản chi và cho Trợ lý AI (sửa, xóa bằng lời), để hai nơi luôn theo cùng một luật về khoản nợ trả sau.
     Các hàm này chưa lưu xuống máy; nơi gọi tự gọi commit. */
  // Khoản nợ trả sau gắn với một khoản chi, cùng kỳ trả đang có của nó: số kỳ, tháng kỳ đầu, lãi phí. Không gắn thì null.
  function linkOf(e) {
    const debt = e && e.debtId && state.debts.find(d => d.id === e.debtId);
    return debt ? { debt, count: debt.items.length, first: debt.items[0] ? debt.items[0].month : C.firstDue(state.srcs.find(s => s.id === e.src), e.date).month, rate: debt.rate || 0 } : null;
  }
  // Không đụng tới tiền, nguồn và kỳ trả thì giữ nguyên các kỳ, kể cả kỳ đã chỉnh tay.
  const keepsDebt = (link, old, next, n, start, rate) => Boolean(link) && C.isLater(state, next.src) && next.src === old.src && next.amount === old.amount && n === link.count && start === link.first && rate === link.rate;
  /* Ghi khoản chi `next` vào sổ: thêm mới khi old rỗng, hoặc thay cho khoản cũ `old` (cùng mã).
     n, start, rate: số kỳ, tháng kỳ đầu và lãi phí; chỉ dùng khi nguồn của next là trả sau.
     Trả về '' nếu được, hoặc câu báo lý do không ghi được (khi đó sổ chưa đổi gì). check = true: chỉ xem có ghi được không, không đổi gì. */
  function putExpense(old, next, n, start, rate, check) {
    const link = linkOf(old), linked = link && link.debt, keep = keepsDebt(link, old, next, n, start, rate);
    if (linked && !keep && linked.gone) return 'Khoản trả sau này đã thanh toán xong nên không đổi số tiền, nguồn hay kỳ được nữa.';
    if (linked && !keep && linked.items.some(i => i.paid)) return 'Khoản trả sau này đã có kỳ trả rồi. Hãy bỏ tích hoặc sửa các kỳ ở mục Nợ.';
    if (check) return '';
    const src = state.srcs.find(s => s.id === next.src);
    if (keep) {
      next.debtId = linked.id;
      const due = C.firstDue(src, next.date).dueDay;
      if (next.date !== old.date && due) linked.dueDay = due;
    } else {
      if (linked) state.debts = state.debts.filter(d => d.id !== linked.id);
      if (C.isLater(state, next.src)) {
        const debt = makeDebt(src, next, linked ? linked.id : uid('d'), n, start, rate);
        state.debts.push(debt); next.debtId = debt.id;
      }
    }
    const at = old ? state.expenses.findIndex(e => e.id === old.id) : -1;
    if (at >= 0) state.expenses[at] = next; else state.expenses.push(next);
    return '';
  }
  // Xóa một khoản chi khỏi sổ, cùng khoản nợ trả sau của nó. Trả về '' nếu được, hoặc câu báo lý do không xóa được. check = true: chỉ xem.
  function dropExpense(old, check) {
    const link = linkOf(old), linked = link && link.debt;
    if (linked && !linked.gone && linked.items.some(i => i.paid)) return 'Khoản trả sau này đã có kỳ trả rồi. Hãy xóa khoản nợ ở mục Nợ trước.';
    if (check) return '';
    state.expenses = state.expenses.filter(x => x.id !== old.id);
    if (linked) state.debts = state.debts.filter(d => d.id !== linked.id);
    return '';
  }
  // Số kỳ chọn được: theo biểu phí của nguồn, chưa có biểu phí thì danh sách chung.
  const tenors =(src, extra) => [...new Set((src && src.fees ? Object.keys(src.fees.rates).map(Number) : src && !src.id ? [...Array.from({ length: 24 }, (_, i) => i + 1), 36, 48, 60] : [1, 2, 3, 6, 9, 12]).concat(extra || []))].sort((a, b) => a - b);
  function schedHTML(items, due) {
    const total = C.sum(items.map(i => i.amount)), fee = C.sum(items.map(i => i.fee || 0));
    const at = m => (due ? `${dm(C.onDay(m, due))}/${m.slice(0, 4)}` : monthName(m));
    const near = (a, b) => Math.abs(a - b) < 10, last = items.length - 1;
    const same = last > 0 && items.every((i, k) => near(i.amount, items[0].amount) || (last > 1 && k === last));
    const evenFee = last > 0 && fee && items.every(i => near(i.fee || 0, items[0].fee || 0));
    return `<p class="sched-sum">${same ? `<b>${fmt(items[0].amount)} đ</b> mỗi kỳ` : items.length === 1 ? `<b>${fmt(total)} đ</b>` : `Kỳ đầu <b>${fmt(items[0].amount)} đ</b>`}<span>${fee ? `${evenFee ? `Gồm ${fmt(items[0].fee)} đ phí mỗi kỳ. ` : ''}Tổng lãi, phí ${fmt(fee)} đ. Tổng trả ${fmt(total)} đ` : 'Không lãi, phí'}</span></p>` +
      (items.length > 1 ? `<details><summary>Xem ${items.length} kỳ</summary>${items.map(i => `<div class="row"><span>${at(i.month)}${i.fee ? ` <small class="dim">phí ${fmt(i.fee)}</small>` : ''}</span>${vnd(i.amount)}</div>`).join('')}</details>` : '');
  }
  /* ---------- Phần tính kỳ trả, dùng chung cho khoản chi và khoản nợ ---------- */
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const planFields = () => `<div class="field" data-plan hidden style="gap:12px">
      <div class="two"><label class="field"><span>Trả trong</span><select name="count"></select></label><label class="field"><span>Kỳ đầu</span><select name="first"></select></label></div>
      <p class="due" data-due style="margin:0"></p>
      <div class="rate-row"><span data-ratetext></span><button type="button" class="link" data-rateedit>Sửa</button></div>
      <div class="field" data-ratein hidden style="gap:8px"><label class="field"><span>Lãi, phí % mỗi tháng (ghi đúng số app vay hiện)</span><input name="rate" inputmode="decimal" autocomplete="off"></label><label class="check" data-remember hidden><input type="checkbox" name="remember" checked><span>Nhớ % này cho những lần sau</span></label></div>
      <div class="sched" data-sched hidden></div></div>`;
  function rateText(src, n, rate) {
    if (!rate) return 'Không lãi, phí';
    const p = C.formatRate(rate) + '%', type = src.fees ? src.fees.type : 'flat';
    if (type === 'flat') return `Phí ${p} mỗi kỳ`;
    if (type === 'upfront') return `Phí ${p} × ${n} tháng, thu ở kỳ đầu${src.fees.min ? `, tối thiểu ${fmt(src.fees.min)} đ` : ''}`;
    if (type === 'daily') return `Lãi ${p} mỗi tháng (${C.formatRate(Math.round(C.trueRate(rate, n) * 12000) / 10)}%/năm)`;
    return `Lãi ${p} mỗi tháng trên dư nợ`;
  }
  // was: các giá trị đã lưu khi sửa { src, count, first, rate }
  function planBox(form, was) {
    const f = form.elements, box = $('[data-plan]', form), at = s => $(s, box);
    let srcKey = null, stamp = '', rateKey = '', pickedFirst = false, ownRate = false;
    box.addEventListener('input', ev => { if (ev.target === f.first) pickedFirst = true; if (ev.target === f.rate) ownRate = true; });
    at('[data-rateedit]').addEventListener('click', () => { at('[data-ratein]').hidden = false; f.rate.focus(); f.rate.select(); });
    function sync(src, date, amount) {
      box.hidden = !src || !src.later || !ISO.test(date);
      if (box.hidden) return;
      const initial = srcKey === null, auto = C.firstDue(src, date);
      if (srcKey !== src.id) {
        if (!initial) pickedFirst = false;
        const mine = was && was.src === src.id, list = tenors(src, mine ? was.count : []), now = initial && mine ? was.count : Number(f.count.value);
        f.count.innerHTML = list.map(k => `<option value="${k}" ${k === (list.includes(now) ? now : list[0]) ? 'selected' : ''}>${k} kỳ</option>`).join('');
      }
      // Đổi ngày hoặc nguồn thì tính lại kỳ đầu, trừ khi người dùng đã tự chọn tháng.
      if (stamp !== src.id + date) {
        const want = initial && was ? was.first : pickedFirst ? f.first.value : auto.month;
        f.first.innerHTML = monthOptions(want, C.monthOf(date), 14); stamp = src.id + date;
      }
      // Đổi nguồn hoặc số kỳ thì lấy lại % theo biểu phí; khoản đang sửa giữ % đã lưu.
      const n = Number(f.count.value), key = src.id + '|' + n;
      if (rateKey !== key) {
        f.rate.value = C.formatRate(initial && was ? was.rate : C.rateOf(src.fees, n));
        rateKey = key; ownRate = false; at('[data-ratein]').hidden = true;
      }
      srcKey = src.id;
      const rate = C.parseRate(f.rate.value), bad = Number.isNaN(rate), start = f.first.value;
      const on = m => (auto.dueDay ? `${dm(C.onDay(m, auto.dueDay))}/${m.slice(0, 4)}` : monthName(m).toLowerCase());
      at('[data-due]').textContent = n > 1 ? `Trả từ ${on(start)} đến ${on(C.addMonths(start, n - 1))}` : `Phải trả ${on(start)}`;
      at('[data-ratetext]').textContent = bad ? 'Lãi, phí chưa đúng' : rateText(src, n, rate);
      at('[data-remember]').hidden = !ownRate || bad || !src.id || rate === C.rateOf(src.fees, n);
      const sched = at('[data-sched]');
      sched.hidden = bad || !(amount >= 1000) || (n === 1 && !rate);
      if (!sched.hidden) {
        const open = $('details', sched) && $('details', sched).open;
        sched.innerHTML = schedHTML(C.buildItems(src.fees, amount, n, start, rate, { date, dueDay: auto.dueDay }), auto.dueDay);
        if (open && $('details', sched)) $('details', sched).open = true;
      }
    }
    function learn(src) {
      const n = Number(f.count.value), rate = C.parseRate(f.rate.value);
      if (!ownRate || !src.id || !f.remember.checked || rate === C.rateOf(src.fees, n)) return;
      if (!src.fees) src.fees = { type: 'flat', rates: Object.fromEntries(tenors(src).map(k => [k, 0])) };
      src.fees.rates[n] = rate;
    }
    return { sync, learn };
  }
  function expenseForm(id) {
    const old = state.expenses.find(e => e.id === id);
    const linked = old && old.debtId && state.debts.find(d => d.id === old.debtId);
    const last = state.expenses[state.expenses.length - 1];
    const e = old || { date: today(), note: '', cat: '', src: last ? last.src : state.srcs[0].id, amount: 0, need: 'can' };
    const chip = (name, value, label, on) => `<label><input type="radio" name="${name}" value="${value}" ${on ? 'checked' : ''}><span>${esc(label)}</span></label>`;
    const count = linked ? linked.items.length : 1, oldRate = linked ? linked.rate || 0 : 0;
    const srcOf = v => state.srcs.find(s => s.id === v);
    const first = linked && linked.items[0] ? linked.items[0].month : C.firstDue(srcOf(e.src), e.date).month;
    const form = open(`<h2>${old ? 'Sửa khoản chi' : 'Ghi khoản chi'}</h2>
      <label class="amount-box"><span>Số tiền (đ)</span><input class="amount" name="amount" inputmode="numeric" data-money autocomplete="off" value="${e.amount ? fmt(e.amount) : ''}" placeholder="0"></label>
      <div class="chips" data-guess></div>
      <input name="note" maxlength="120" autocomplete="off" value="${esc(e.note)}" placeholder="Nội dung, ví dụ cơm trưa" aria-label="Nội dung">
      <fieldset class="field"><legend>Tiêu cho gì</legend><div class="picks">${state.cats.map(c => `<label style="${hue(c)}"><input type="radio" name="cat" value="${c.id}" ${c.id === e.cat ? 'checked' : ''}>${icon(c)}<span>${esc(c.name)}</span></label>`).join('')}</div></fieldset>
      <div class="two"><input type="date" name="date" value="${e.date}" aria-label="Ngày chi"><div class="seg" role="radiogroup" aria-label="Cần hay muốn">${chip('need', 'can', 'Cần', e.need === 'can')}${chip('need', 'muon', 'Muốn', e.need === 'muon')}</div></div>
      <fieldset class="field"><legend>Nguồn tiền</legend><div class="chips tight">${state.srcs.map(s => chip('src', s.id, s.name, s.id === e.src)).join('')}</div></fieldset>
      ${planFields()}
      ${buttons('Lưu', old ? 'Xóa' : '')}`, f => {
      const amount = money(f, 'amount');
      if (!amount) return 'Nhập số tiền, ví dụ 35000 hoặc 35k.';
      if (amount < 1000) return `${fmt(amount)} đ có phải thiếu số 0 không? Gõ ${fmt(amount)}k nếu là ${fmt(amount * 1000)} đ.`;
      if (!f.elements.cat.value) return 'Chọn khoản này tiêu cho gì.';
      const date = f.elements.date.value;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return 'Chọn ngày chi.';
      const next = { id: old ? old.id : uid('e'), date, note: f.elements.note.value.trim(), cat: f.elements.cat.value, src: f.elements.src.value, amount, need: f.elements.need.value };
      const later = C.isLater(state, next.src);
      const n = Number(f.elements.count.value), start = f.elements.first.value, rate = later ? C.parseRate(f.elements.rate.value) : 0;
      if (Number.isNaN(rate)) return 'Lãi, phí mỗi tháng từ 0 đến 20%.';
      // Luật về khoản nợ trả sau (giữ các kỳ, làm lại, hay chặn vì đã có kỳ trả) nằm ở putExpense, dùng chung với Trợ lý AI.
      const bad = putExpense(old, next, n, start, rate);
      if (bad) return bad;
      if (later) plan.learn(srcOf(next.src));
      ym = C.monthOf(date);
      commit(old ? 'Đã sửa' : 'Đã ghi ' + fmt(amount) + ' đ');
    });
    const guess = $('[data-guess]', form), input = form.elements.amount;
    const plan = planBox(form, linked ? { src: e.src, count, first, rate: oldRate } : null);
    const sync = () => {
      const raw = input.value.trim(), n = /^\d{1,4}$/.test(raw) ? Number(raw) : 0;
      guess.innerHTML = n ? [1e3, 1e4, 1e5, 1e6].map(k => n * k).filter(v => v >= 1000 && v <= 5e7).slice(0, 3).map(v => `<button type="button" data-v="${v}">${fmt(v)}</button>`).join('') : '';
      guess.hidden = !n;
      plan.sync(srcOf(form.elements.src.value), form.elements.date.value, C.parseMoney(input.value));
    };
    // Giữ gợi ý khi bấm: chặn mất tiêu điểm trước khi nút nhận được cú bấm.
    guess.addEventListener('pointerdown', ev => ev.preventDefault());
    guess.addEventListener('click', ev => { const b = ev.target.closest('[data-v]'); if (b) { input.value = fmt(Number(b.dataset.v)); sync(); } });
    form.addEventListener('input', sync); sync();
    form.elements.date.addEventListener('change', sync);
    const del = $('[data-del]', form);
    if (del) del.addEventListener('click', () => {
      const bad = dropExpense(old, true);
      if (bad) { $('.err', form).textContent = bad; return; }
      dlg.close();
      confirmBox('Xóa khoản chi?', `${old.note || 'Khoản chi'}: ${fmt(old.amount)} đ${linked ? '. Các kỳ trả sau của nó cũng bị xóa.' : ''}`, 'Xóa', () => {
        const stop = dropExpense(old);
        if (stop) { toast(stop); return; }
        commit('Đã xóa');
      });
    });
    if (!old) input.focus();

  }

  // Ghi, sửa hoặc xóa một khoản thu ghi theo ngày. Khoản thu nằm trong kế hoạch của tháng có ngày nhận và cộng vào thu nhập của tháng đó.
  function incomeForm(id) {
    const hit = C.findIncome(state, id), old = hit && hit.item;
    // Ghi mới khi đang xem một tháng khác thì gợi ý ngày đầu của tháng đó, kẻo khoản thu rơi vào tháng này.
    const x = old || { name: '', amount: 0, date: ym === C.monthOf(today()) ? today() : ym + '-01' };
    const form = open(`<h2>${old ? 'Sửa khoản thu' : 'Ghi khoản thu'}</h2>
      <label class="amount-box"><span>Số tiền nhận (đ)</span><input class="amount" name="amount" inputmode="numeric" data-money autocomplete="off" value="${x.amount ? fmt(x.amount) : ''}" placeholder="0"></label>
      <div class="chips" data-guess></div>
      <input name="label" maxlength="120" autocomplete="off" value="${esc(x.name)}" placeholder="Tiền gì, ví dụ bán hàng" aria-label="Tên khoản thu">
      <label class="field"><span>Ngày nhận</span><input type="date" name="date" value="${x.date}"></label>
      <p class="dim small" style="margin:0">Khoản thu được cộng vào thu nhập của tháng có ngày nhận.</p>
      ${buttons('Lưu', old ? 'Xóa' : '')}`, f => {
      const amount = money(f, 'amount');
      if (!amount) return 'Nhập số tiền, ví dụ 400000 hoặc 400k.';
      if (amount < 1000) return `${fmt(amount)} đ có phải thiếu số 0 không? Gõ ${fmt(amount)}k nếu là ${fmt(amount * 1000)} đ.`;
      const date = f.elements.date.value;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return 'Chọn ngày nhận.';
      ym = C.putIncome(state, { id: old ? old.id : uid('i'), name: f.elements.label.value.trim() || 'Khoản thu', amount, date });
      commit(old ? 'Đã sửa' : 'Đã ghi khoản thu ' + fmt(amount) + ' đ');
    });
    // Gợi ý số tiền khi mới gõ vài chữ số, như ở form khoản chi: gõ 15 thì gợi ý 15.000, 150.000, 1.500.000, 15.000.000.
    const guess = $('[data-guess]', form), input = form.elements.amount;
    const sync = () => {
      const raw = input.value.trim(), n = /^\d{1,4}$/.test(raw) ? Number(raw) : 0;
      guess.innerHTML = n ? [1e3, 1e4, 1e5, 1e6].map(k => n * k).filter(v => v <= 5e8).map(v => `<button type="button" data-v="${v}">${fmt(v)}</button>`).join('') : '';
      guess.hidden = !n;
    };
    guess.addEventListener('pointerdown', ev => ev.preventDefault());
    guess.addEventListener('click', ev => { const b = ev.target.closest('[data-v]'); if (b) { input.value = fmt(Number(b.dataset.v)); sync(); } });
    input.addEventListener('input', sync); sync();
    const del = $('[data-del]', form);
    if (del) del.addEventListener('click', () => {
      dlg.close();
      confirmBox('Xóa khoản thu?', `${old.name || 'Khoản thu'}: ${fmt(old.amount)} đ, nhận ngày ${fullDate(old.date)}. Thu nhập của ${monthName(hit.ym).toLowerCase()} sẽ giảm đi chừng đó.`, 'Xóa', () => {
        const now = C.findIncome(state, id);
        if (now) C.removeIncome(state, now.ym, now.k);
        commit('Đã xóa');
      });
    });
    if (!old) input.focus();
  }

  // Danh sách dòng thêm bớt được, dùng chung cho thu nhập và kỳ trả nợ.
  function lineList(form, sel, makeLine, items) {
    const box = $(sel, form);
    const add = item => { const d = document.createElement('div'); d.className = 'line'; d.innerHTML = makeLine(item) + '<button type="button" class="icon-btn" aria-label="Bỏ dòng"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>'; box.append(d); };
    box.addEventListener('click', ev => { if (ev.target.closest('.icon-btn')) ev.target.closest('.line').remove(); });
    items.forEach(add);
    return { add, clear: () => { box.innerHTML = ''; }, lines: () => $$('.line', box) };
  }

  function planForm() {
    const plan = state.months[ym], fixed = C.fixedIncomes(plan), dated = C.datedIncomes(plan);
    let list;
    // Form này chỉ sửa phần nhập tay của kế hoạch: thu nhập dự kiến và số muốn để dành. Khoản thu ghi theo ngày được giữ nguyên.
    const form = open(`<h2>${monthName(ym)}</h2><div class="field"><span>Thu nhập dự kiến (lương, thu cố định)</span><div class="field" data-lines></div><button type="button" class="link" data-add>Thêm dòng</button></div>
      ${dated.length ? `<p class="dim small" style="margin:0">Ngoài ra tháng này có ${dated.length} khoản thu ghi theo ngày, tổng ${fmt(C.sum(dated.map(i => i.amount)))} đ. Chúng được giữ nguyên và cộng thêm vào thu nhập.</p>` : ''}
      <label class="field"><span>Muốn tiết kiệm</span><input name="saving" data-money autocomplete="off" value="${plan && plan.saving ? fmt(plan.saving) : ''}" placeholder="0"></label>${buttons('Lưu', C.hasFixedPlan(plan) ? 'Xóa' : '')}`, f => {
      const incomes = [];
      for (const l of list.lines()) {
        const name = $('[data-name]', l).value.trim(), text = $('[data-money]', l).value, amount = C.parseMoney(text);
        if (!name && !text.trim()) continue;
        if (!Number.isSafeInteger(amount)) return 'Có khoản thu ghi sai số tiền.';
        incomes.push({ name: name || 'Thu nhập', amount });
      }
      const saving = money(f, 'saving');
      if (!Number.isSafeInteger(saving)) return 'Số tiết kiệm chưa đúng.';
      state.months[ym] = { incomes: incomes.concat(C.datedIncomes(state.months[ym])), saving };
      commit('Đã lưu kế hoạch');
    });
    list = lineList(form, '[data-lines]', i => `<input data-name aria-label="Tên khoản thu" maxlength="60" value="${esc(i.name)}" placeholder="Lương"><input data-money aria-label="Số tiền" autocomplete="off" value="${i.amount ? fmt(i.amount) : ''}" placeholder="0">`, fixed.length ? fixed : [{ name: 'Lương', amount: 0 }]);
    $('[data-add]', form).addEventListener('click', () => list.add({ name: '', amount: 0 }));
    const del = $('[data-del]', form);
    // Xóa kế hoạch chỉ xóa phần nhập tay. Khoản thu ghi theo ngày là tiền đã nhận nên vẫn ở lại.
    if (del) del.addEventListener('click', () => {
      dlg.close();
      confirmBox('Xóa kế hoạch?', `Thu nhập dự kiến và số tiết kiệm của ${monthName(ym).toLowerCase()} sẽ bị xóa.${dated.length ? ` ${dated.length} khoản thu ghi theo ngày vẫn giữ.` : ''} Khoản chi và nợ vẫn giữ.`, 'Xóa', () => {
        const kept = C.datedIncomes(state.months[ym]);
        if (kept.length) state.months[ym] = { incomes: kept, saving: 0 }; else delete state.months[ym];
        commit('Đã xóa');
      });
    });
  }

  const dueDayOf = (f, field) => { const v = f.elements[field || 'dueDay'].value.trim(); if (!v) return 0; const n = Number(v); return Number.isInteger(n) && n >= 1 && n <= 31 ? n : NaN; };
  function debtForm(id) {
    const old = state.debts.find(d => d.id === id);
    const bought = old && state.expenses.find(e => e.debtId === old.id);
    const now = C.monthOf(today());
    const other = { id: '', name: 'Vay người quen, khác', later: true };
    const kinds = state.srcs.filter(s => s.later).concat(other);
    const flat = s => C.plain(s).replace(/\s/g, '');
    const guess = name => kinds.find(s => s.id && flat(name).includes(flat(s.name)));
    const was = old && old.items.length ? { src: ((old.src && kinds.find(s => s.id === old.src)) || guess(old.name) || other).id, count: old.items.length, first: old.items[0].month, rate: old.rate || 0 } : null;
    const firstDate = !was ? today() : old.date || C.onDay(C.addMonths(was.first, -1), old.dueDay || 1);
    const total0 = old ? C.sum(old.items.map(i => i.amount - (i.fee || 0))) : 0;
    let list, plan, applied = false, filled = false, picked = false;
    const nameField = `<label class="field"><span>Tên${old ? '' : ' (trống thì lấy tên nguồn)'}</span><input name="name" maxlength="120" autocomplete="off" value="${old ? esc(old.name) : ''}" placeholder="SEasy, vay bạn…"></label>`;
    const dueField = `<label class="field" data-dueday><span>Ngày đến hạn mỗi tháng (trống nếu không cố định)</span><input name="dueDay" type="number" inputmode="numeric" min="1" max="31" value="${old && old.dueDay ? old.dueDay : ''}"></label>`;
    const calc = `<fieldset class="field"><legend>Vay ở đâu</legend><div class="chips tight">${kinds.map(s => `<label><input type="radio" name="kind" value="${s.id}" ${was && was.src === s.id ? 'checked' : ''}><span>${esc(s.name)}</span></label>`).join('')}</div></fieldset>
      <label class="field"><span>Ngày vay</span><input type="date" name="date" value="${firstDate}"></label>${planFields()}`;
    const amountBox = `<label class="amount-box"><span>Số tiền vay (đ)</span><input class="amount" name="total" inputmode="numeric" data-money autocomplete="off" value="${total0 ? fmt(total0) : ''}" placeholder="0"></label>`;
    const lines = `<div class="field" data-manual ${old ? '' : 'hidden'}><span>Các kỳ phải trả</span><div class="field" data-lines></div><button type="button" class="link" data-add>Thêm kỳ</button></div>`;
    const form = open(`<h2>${old ? 'Sửa khoản nợ' : 'Thêm khoản nợ'}</h2>
      ${old ? nameField + dueField + (bought ? '<button type="button" class="btn" data-bought>Đổi số tiền, số kỳ, lãi ở khoản chi</button>' : `<details class="recalc"><summary>Tính lại theo lãi, phí</summary><div class="field" data-calc style="gap:12px"><p class="dim small" style="margin:0">Đổi các ô này thì các kỳ bên dưới được tính lại.</p>${amountBox}${calc}</div></details>`) + lines
        : amountBox + calc + nameField + dueField + '<button type="button" class="link" data-split>Sửa tay từng kỳ</button>' + lines}${buttons('Lưu', old ? 'Xóa' : '')}`, f => {
      const src = kindOf(), p = bought ? null : readPlan();
      const items = [];
      if (!$('[data-manual]', f).hidden) for (const l of list.lines()) {
        const amount = C.parseMoney($('[data-money]', l).value);
        if (!Number.isSafeInteger(amount)) return 'Có kỳ ghi sai số tiền.';
        if (!amount) continue;
        const fee = Math.min(amount, Number($('[data-fee]', l).value) || 0);
        items.push({ month: $('select', l).value, amount, paid: $('[data-paid]', l).value !== '0', ...(Number($('[data-paid]', l).value) > 1 ? { paidAt: Number($('[data-paid]', l).value) } : {}), ...(fee ? { fee } : {}) });
      }
      const usePlan = old ? applied : !items.length || filled;
      if (usePlan && p.error) return p.error;
      if (!items.length && !old) items.push(...p.items);
      if (!items.length) return 'Thêm ít nhất một kỳ phải trả.';
      const name = f.elements.name.value.trim() || (!old && src && src.id ? src.name : '');
      if (!name) return 'Nhập tên khoản nợ.';
      const due = !old && usePlan ? p.due : dueDayOf(f);
      if (Number.isNaN(due)) return 'Ngày đến hạn từ 1 đến 31.';
      items.sort((a, b) => a.month.localeCompare(b.month));
      const debt = old || { id: uid('d') };
      debt.name = name; debt.items = items;
      if (due) debt.dueDay = due; else delete debt.dueDay;
      if (usePlan) {
        debt.date = p.date;
        if (src.id) debt.src = src.id; else delete debt.src;
        if (p.rate) debt.rate = p.rate; else delete debt.rate;
        plan.learn(src);
      }
      if (!old) state.debts.push(debt);
      commit('Đã lưu');
    });
    function kindOf() { const on = $('input[name="kind"]:checked', form); return on ? kinds.find(s => s.id === on.value) : null; }
    // Đọc số tiền, nguồn vay, số kỳ, lãi và dựng lịch trả.
    function readPlan() {
      const f = form.elements, src = kindOf(), total = money(form, 'total'), date = f.date.value;
      if (Number.isNaN(total)) return { error: 'Số tiền chưa đúng.' };
      if (!total) return { error: 'Nhập số tiền vay, ví dụ 2000000 hoặc 2tr.' };
      if (total < 1000) return { error: `${fmt(total)} đ có phải thiếu số 0 không? Gõ ${fmt(total)}k nếu là ${fmt(total * 1000)} đ.` };
      if (!src) return { error: 'Chọn khoản này vay ở đâu.' };
      if (!ISO.test(date)) return { error: 'Chọn ngày vay.' };
      const n = Number(f.count.value), rate = C.parseRate(f.rate.value);
      if (Number.isNaN(rate)) return { error: 'Lãi, phí mỗi tháng từ 0 đến 20%.' };
      const auto = C.firstDue(src, date).dueDay, due = auto || dueDayOf(form);
      if (Number.isNaN(due)) return { error: 'Ngày đến hạn từ 1 đến 31.' };
      return { items: C.buildItems(src.fees, total, n, f.first.value, rate, { date, dueDay: auto }), n, rate, due, date };
    }
    const start = old && old.items.length && old.items[0].month < now ? old.items[0].month : C.addMonths(now, -3);
    list = lineList(form, '[data-lines]', i => `<select aria-label="Tháng">${monthOptions(i.month, start, 48)}</select><span><input type="hidden" data-paid value="${i.paid ? i.paidAt || 1 : 0}"><input type="hidden" data-fee value="${i.fee || 0}"><input data-money aria-label="Số tiền" autocomplete="off" value="${i.amount ? fmt(i.amount) : ''}" placeholder="0"></span>`, old ? old.items : []);
    $('[data-add]', form).addEventListener('click', () => {
      const all = list.lines(), prev = all.length && $('select', all[all.length - 1]).value;
      list.add({ month: prev ? C.addMonths(prev, 1) : now, amount: 0, paid: false });
    });
    if (bought) $('[data-bought]', form).addEventListener('click', () => expenseForm(bought.id));
    else {
      const f = form.elements;
      plan = planBox(form, was);
      const sync = ev => {
        const t = ev && ev.target;
        if (t && t.name === 'kind') picked = true;
        if (t && t.name === 'name' && !old && !picked) { const s = guess(f.name.value), r = s && $(`input[name="kind"][value="${s.id}"]`, form); if (r) r.checked = true; }
        const src = kindOf();
        plan.sync(src, f.date.value, C.parseMoney(f.total.value));
        if (!old) $('[data-dueday]', form).hidden = Boolean(src && ISO.test(f.date.value) && C.firstDue(src, f.date.value).dueDay);
        if (!t) return;
        if (old) {
          // Đang sửa: đổi phần tính thì dựng lại các kỳ, giữ dấu đã trả theo tháng.
          if (!t.closest('[data-calc]') || t.name === 'remember') return;
          const p = readPlan();
          if (p.error) return;
          const paid = new Map(list.lines().map(l => [$('select', l).value, Number($('[data-paid]', l).value)]).filter(x => x[1]));
          list.clear(); p.items.forEach(i => list.add({ ...i, paid: paid.has(i.month), paidAt: paid.get(i.month) > 1 ? paid.get(i.month) : 0 }));
          f.dueDay.value = p.due || ''; applied = true;
        } else if (filled && !t.closest('[data-manual]') && !['name', 'dueDay', 'remember'].includes(t.name)) {
          // Đổi số tiền, số kỳ… sau khi đã chia tay thì bỏ các kỳ cũ, tránh lưu số không khớp.
          list.clear(); filled = false; $('[data-manual]', form).hidden = true; $('[data-split]', form).hidden = false;
        }
      };
      form.addEventListener('input', sync); sync();
      f.date.addEventListener('change', sync);
      if (!old) $('[data-split]', form).addEventListener('click', ev => {
        const p = readPlan();
        $('.err', form).textContent = '';
        list.clear(); filled = !p.error; if (filled) p.items.forEach(list.add);
        $('[data-manual]', form).hidden = false; ev.target.hidden = true;
      });
      if (!old) f.total.focus();
    }
    const del = $('[data-del]', form);
    if (del) del.addEventListener('click', () => { dlg.close(); confirmBox('Xóa khoản nợ?', `${old.name} và toàn bộ các kỳ sẽ bị xóa. Khoản chi đã ghi vẫn giữ.`, 'Xóa', () => {
      state.debts = state.debts.filter(d => d.id !== old.id);
      state.expenses.forEach(e => { if (e.debtId === old.id) delete e.debtId; });
      commit('Đã xóa');
    }); });
  }

  function simpleForm(kind, id) {
    const isCat = kind === 'cat', list = isCat ? state.cats : state.srcs, old = list.find(x => x.id === id);
    const num = (name, value) => `<input name="${name}" type="number" inputmode="numeric" min="1" max="31" value="${value || ''}">`;
    const form = open(`<h2>${isCat ? 'Danh mục' : 'Nguồn tiền'}</h2><label class="field"><span>Tên</span><input name="name" maxlength="40" autocomplete="off" value="${old ? esc(old.name) : ''}"></label>
      ${isCat ? `<label class="field"><span>Hạn mức mỗi tháng (trống là không giới hạn)</span><input name="limit" data-money autocomplete="off" value="${old && old.limit ? fmt(old.limit) : ''}"></label>` : `<label class="check"><input type="checkbox" name="later" ${old && old.later ? 'checked' : ''}><span>Trả sau: chưa trừ ngân sách lúc mua, tự xếp thành kỳ trả</span></label>
      <div class="field" data-rule style="gap:14px"><label class="field"><span>Cách tính ngày trả</span><select name="rule">${[['cycle', 'Theo ngày kiểm kê (SPayLater, thẻ tín dụng)'], ['same', 'Đúng ngày này tháng sau (SEasy)'], ['', 'Tháng sau, tự chọn']].map(([v, t]) => `<option value="${v}" ${v === ((old && old.rule) || '') ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <div class="two" data-days><label class="field" data-stmt><span>Ngày kiểm kê</span>${num('stmtDay', old && old.stmtDay)}</label><label class="field"><span>Hạn trả</span>${num('dueDay', old && old.dueDay)}</label></div>
      <p class="dim small" style="margin:0" data-hint></p>
      <label class="field"><span>Lãi, phí trả góp</span><select name="ftype">${[['', 'Không tính'], ['flat', 'Phí mỗi kỳ trên số tiền ban đầu'], ['upfront', 'Phí thu một lần ở kỳ đầu'], ['emi', 'Trả đều, lãi trên dư nợ còn lại'], ['reduce', 'Gốc chia đều, lãi giảm dần'], ['daily', 'Trả đều, lãi theo ngày (SEasy)']].map(([v, t]) => `<option value="${v}" ${v === ((old && old.fees && old.fees.type) || '') ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <div class="field" data-fees style="gap:14px"><label class="field"><span>Số kỳ: % mỗi tháng</span><textarea name="rates" rows="3" autocomplete="off" spellcheck="false" placeholder="3: 2,95; 6: 2,95">${old && old.fees ? esc(C.formatRates(old.fees.rates)) : ''}</textarea></label>
      <label class="field" data-min><span>Phí tối thiểu</span><input name="fmin" data-money autocomplete="off" value="${old && old.fees && old.fees.min ? fmt(old.fees.min) : ''}" placeholder="0"></label></div>
      <label class="field"><span>Điền theo biểu phí có sẵn (tra 30/11/2026)</span><select name="preset"><option value="">Chọn…</option>${Object.keys(C.PRESETS).map(k => `<option value="${k}">${esc(C.PRESETS[k].name)}</option>`).join('')}</select></label></div>`}
      ${buttons('Lưu', old ? 'Xóa' : '')}`, f => {
      const name = f.elements.name.value.trim();
      if (!name) return 'Nhập tên.';
      const next = { id: old ? old.id : uid(isCat ? 'c' : 's'), name };
      const put = () => { if (old) list[list.indexOf(old)] = next; else list.push(next); };
      if (isCat) { next.limit = money(f, 'limit'); if (!Number.isSafeInteger(next.limit)) return 'Hạn mức chưa đúng.'; put(); commit('Đã lưu'); return ''; }
      next.later = f.elements.later.checked;
      if (next.later) {
        const rule = f.elements.rule.value, due = dueDayOf(f), st = dueDayOf(f, 'stmtDay');
        if (rule !== 'same') {
          if (Number.isNaN(due)) return 'Hạn trả từ 1 đến 31.';
          if (rule === 'cycle' && (!due || !st || Number.isNaN(st))) return 'Nhập ngày kiểm kê và hạn trả, từ 1 đến 31.';
          if (due) next.dueDay = due;
        }
        if (rule) next.rule = rule;
        if (rule === 'cycle') next.stmtDay = st;
        const type = f.elements.ftype.value;
        if (type) {
          const rates = C.parseRates(f.elements.rates.value), min = money(f, 'fmin');
          if (!rates) return 'Biểu phí ghi như 3: 2,95; 6: 2,95 (số kỳ 1–60, từ 0 đến 20%).';
          if (Number.isNaN(min)) return 'Phí tối thiểu chưa đúng.';
          next.fees = { type, rates, ...(type === 'upfront' && min ? { min } : {}) };
        }
      }
      const used = old ? state.expenses.filter(e => e.src === old.id) : [];
      if (old && old.later !== next.later && (used.length || state.recurs.some(x => x.src === old.id))) {
        if (!next.later || state.recurs.some(x => x.src === old.id)) return 'Nguồn này đang được dùng nên không đổi kiểu được. Hãy tạo nguồn mới.';
        confirmBox('Đổi thành trả sau?', `${used.length} khoản đã ghi bằng ${old.name} sẽ thành khoản trả sau, ngày trả tính theo quy tắc mới, và không còn trừ vào tháng mua.`, 'Đổi', () => {
          put();
          used.forEach(e => { const debt = makeDebt(next, e, uid('d'), 1, C.firstDue(next, e.date).month); state.debts.push(debt); e.debtId = debt.id; });
          commit('Đã đổi');
        });
        return '';
      }
      put(); commit('Đã lưu');
    });
    if (!isCat) {
      const sync = () => {
        const f = form.elements, rule = f.rule.value;
        $('[data-rule]', form).hidden = !f.later.checked;
        $('[data-days]', form).hidden = rule === 'same';
        $('[data-stmt]', form).hidden = rule !== 'cycle';
        $('[data-fees]', form).hidden = !f.ftype.value; $('[data-min]', form).hidden = f.ftype.value !== 'upfront';
        const s = { rule, stmtDay: Number(f.stmtDay.value), dueDay: Number(f.dueDay.value) };
        const ok = n => Number.isInteger(n) && n >= 1 && n <= 31;
        $('[data-hint]', form).textContent = rule === 'same' ? 'Ví dụ mua 24/10 thì trả 24/11. Mua ngày 29, 30, 31 thì dời sang ngày 1 (30/11 trả 1/1).'
          : rule === 'cycle' && ok(s.stmtDay) && ok(s.dueDay) ? `Mua tới hết ngày ${s.stmtDay}/10 trả ${dm(C.firstDueDate(s, '2026-10-01'))}; mua sau ngày ${s.stmtDay}/10 trả ${dm(C.firstDueDate(Object.assign({}, s), '2026-10-31'))}.` : '';
      };
      form.elements.preset.addEventListener('change', () => {
        const p = C.PRESETS[form.elements.preset.value];
        if (!p) return;
        form.elements.ftype.value = p.fees.type; form.elements.rates.value = C.formatRates(p.fees.rates); form.elements.fmin.value = p.fees.min ? fmt(p.fees.min) : '';
        sync();
      });
      form.addEventListener('input', sync); sync();
    }
    const del = $('[data-del]', form);
    if (del) del.addEventListener('click', () => {
      if (state.expenses.concat(state.recurs).some(e => e[isCat ? 'cat' : 'src'] === old.id)) { $('.err', form).textContent = 'Đang có khoản chi dùng mục này nên không xóa được.'; return; }
      if (list.length === 1) { $('.err', form).textContent = 'Cần giữ ít nhất một mục.'; return; }
      list.splice(list.indexOf(old), 1); dlg.close(); commit('Đã xóa');
    });
  }

  /* ---------- Chuyển dữ liệu giữa các máy ---------- */
  // Mã gồm "SCT1." + dữ liệu nén ở dạng chữ, dán qua Zalo hay Ghi chú đều không hỏng ký tự.
  const toB64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const fromB64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
  async function packData() {
    const raw = new TextEncoder().encode(JSON.stringify(state));
    if (typeof CompressionStream === 'undefined') return 'SCT0.' + toB64(raw);
    return 'SCT1.' + toB64(await pipe(raw, new CompressionStream('gzip')));
  }
  async function unpackData(text) {
    const t = text.trim();
    if (t.startsWith('{')) return t;
    const m = t.replace(/\s+/g, '').match(/SCT([01])\.([\w-]+)/);
    if (!m) throw new Error('Không thấy mã dữ liệu. Mã bắt đầu bằng SCT1.');
    if (m[1] === '1' && typeof DecompressionStream === 'undefined') throw new Error('iPhone cần iOS 16.4 trở lên để đọc mã. Hãy dùng file sao lưu.');
    try {
      const bytes = fromB64(m[2]);
      return new TextDecoder('utf-8', { fatal: true }).decode(m[1] === '1' ? await pipe(bytes, new DecompressionStream('gzip')) : bytes);
    } catch (e) { throw new Error('Mã bị thiếu hoặc sai. Hãy sao chép lại toàn bộ mã.'); }
  }
  async function sendForm() {
    const code = await packData();
    const form = open(`<h2>Gửi dữ liệu</h2><p class="small" style="margin:0"><b>Cách 1.</b> Sao chép mã, gửi cho chính bạn, rồi dán vào app trên máy mới.</p>
      <textarea readonly rows="4" aria-label="Mã dữ liệu">${esc(code)}</textarea>
      ${code.length > 1800 ? `<p class="small dim" style="margin:0">Mã dài ${fmt(code.length)} ký tự, tin nhắn có thể cắt bớt. Nên dùng cách 2.</p>` : ''}
      <button type="button" class="btn ${code.length > 1800 ? '' : 'primary'} wide" data-copy>Sao chép mã</button>
      <p class="small" style="margin:0"><b>Cách 2.</b> Lưu file, đưa sang máy mới qua iCloud Drive hoặc Zalo.</p>
      <button type="button" class="btn ${code.length > 1800 ? 'primary' : ''} wide" data-file>Lưu file</button>
      <p class="small dim" style="margin:0">Mã và file chứa lương, nợ của bạn. Chỉ gửi cho chính mình.</p>
      <div class="actions"><button type="button" class="btn" data-close>Đóng</button></div>`, () => { });
    $('[data-copy]', form).addEventListener('click', async () => {
      const box = $('textarea', form);
      try { await navigator.clipboard.writeText(code); } catch (e) { box.focus(); box.select(); try { document.execCommand('copy'); } catch (e2) { /* người dùng tự sao chép */ } }
      $('[data-copy]', form).textContent = 'Đã sao chép';
    });
    $('[data-file]', form).addEventListener('click', () => acts.export());
  }
  function receiveForm() {
    const form = open(`<h2>Nhận dữ liệu</h2><label class="field"><span>Dán mã từ máy cũ</span><textarea name="code" rows="4" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="SCT1.…"></textarea></label>
      <button type="button" class="btn wide" data-file>Hoặc chọn file sao lưu</button>
      <p class="small dim" style="margin:0">Dữ liệu đang có trên máy này sẽ bị thay thế, app sẽ hỏi lại trước khi làm.</p>${buttons('Nhận')}`, f => {
      const text = f.elements.code.value;
      if (!text.trim()) return 'Dán mã hoặc chọn file.';
      unpackData(text).then(json => { dlg.close(); restore(json); }, e => { $('.err', f).textContent = e.message; });
      return ' ';
    });
    $('[data-file]', form).addEventListener('click', () => { dlg.close(); $('#file').click(); });
  }

  /* ---------- Trợ lý AI ----------
     Phần nói chuyện với AI nằm ở ai.js. Ở đây chỉ là giao diện: màn trò chuyện, thẻ đề xuất, nút lưu.
     AI chỉ đề xuất. Phải bấm Lưu thì mới ghi vào sổ; sửa, xóa khoản đã ghi cũng vậy, phải bấm Sửa hoặc Xóa trên thẻ. */
  const I_CAM = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>';
  const I_SEND = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg>';
  const I_SET = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/></svg>';
  const I_STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l1.8 4.9 4.9 1.8-4.9 1.8L12 16.4l-1.8-4.9L5.3 9.7l4.9-1.8zM18.5 14.5l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z"/></svg>';
  const I_OK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const I_BELL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2.2 2.2 0 0 0 4 0"/></svg>';
  const I_TRASH = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V4.5h4V7M7 7l.8 12.5h8.4L17 7M10.3 11v5M13.7 11v5"/></svg>';
  const I_PEN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 19.5l1-4.2L16 4.8a2.2 2.2 0 0 1 3.2 3.2L8.7 18.5zM14.3 6.5l3.2 3.2"/></svg>';
  const srcById = id => state.srcs.find(s => s.id === id) || state.srcs[0];
  const catById = id => state.cats.find(c => c.id === id) || state.cats[state.cats.length - 1];
  const optionsOf = (list, id) => list.map(x => `<option value="${x.id}" ${x.id === id ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
  const fullDate = iso => `${dm(iso)}/${iso.slice(0, 4)}`;
  const aiSay = e => (e instanceof A.AIError ? e.message : 'Có lỗi khi xử lý: ' + e.message);
  let aiJob = null, aiUrls = [], reviewBusy = '', reviewErr = null;
  // Cuộc trò chuyện với Trợ lý: một mảng các tin, cứ một tin của người dùng rồi tới một tin của trợ lý.
  // Nạp từ máy khi mở Trợ lý lần đầu, lưu lại sau mỗi thay đổi. Nó nằm riêng, không vào file sao lưu (xem ai.js).
  let chat = null;
  // Lần sửa, xóa bằng lời gần nhất: thẻ nào (m), sổ trước đó (before) và sổ ngay sau đó (after), để bấm Hoàn tác.
  // Chỉ nằm trong bộ nhớ: tải lại trang là mất, và chỉ dùng được khi sổ vẫn y như lúc vừa đổi xong.
  let chatUndo = null;
  // backToChat: từ màn trò chuyện bấm sang một hộp khác (sửa một khoản chi, cài đặt Trợ lý). Hộp đó đóng thì mở lại cuộc trò chuyện.
  let backToChat = false;
  // Đóng hộp thoại thì hủy yêu cầu đang chờ và thu hồi ảnh xem trước.
  dlg.addEventListener('close', () => {
    if (aiJob) aiJob.abort();
    aiUrls.forEach(u => URL.revokeObjectURL(u)); aiUrls = [];
    if (dlg.open) return; // hộp thoại chỉ đổi nội dung (đóng rồi mở lại ngay), chưa đóng hẳn
    if (backToChat) { backToChat = false; if (A.loadCfg().key) assistant(); }
  });

  // Thẻ trong trang Cài đặt.
  function aiCard() {
    const cfg = A.loadCfg();
    return `<section class="card"><h2>Trợ lý AI</h2><p class="dim small" style="margin:0 0 12px">${cfg.key ? `Đang bật với key ${esc(A.keyTail(cfg.key))}, mô hình ${esc(A.modelOf(cfg.model).name)}.` : 'Trò chuyện để ghi khoản chi và khoản thu, sửa hoặc xóa khoản chi đã ghi, hỏi sổ, hỏi cách làm, gửi ảnh sao kê hoặc ảnh chụp màn hình, quét thông báo ngân hàng; thêm nhận xét tháng. Cần API key của riêng bạn và có mạng.'}</p>
      <div class="actions">${cfg.key ? '<button class="btn primary" data-act="assistant">Mở Trợ lý</button><button class="btn" data-act="ai-setup">Đổi key, mô hình</button>' : '<button class="btn primary" data-act="ai-setup">Bật Trợ lý AI</button>'}</div></section>`;
  }

  /* Màn trò chuyện. Mỗi tin là một khối có data-m là số thứ tự của nó trong mảng chat.
     Thẻ đề xuất, thẻ đọc ảnh và thẻ quét thông báo giữ trạng thái ngay trong tin đó (status: open, saved, dropped),
     nên nhiều thẻ cùng mở vẫn không lẫn nhau, và đóng app mở lại vẫn còn. */
  function assistant() {
    if (!A.loadCfg().key) { aiSetup(); return; }
    // Chữ mờ trong ô gõ: bình thường, và khi đang giữ ảnh chờ gửi.
    const ASK_HINT = 'Gõ khoản thu chi hoặc câu hỏi', PIC_HINT = 'Hỏi gì về ảnh này? Không bắt buộc';
    if (!chat) chat = A.loadChat();
    const over = chat.length - A.CHAT_MAX;
    if (over > 0) chat.splice(0, over + (over % 2)); // bỏ bớt lượt cũ, luôn bỏ trọn cặp hỏi và đáp
    dlg.innerHTML = `<form novalidate class="chat">
      <div class="sheet-top"><button type="button" class="btn" data-close>Đóng</button><h2>Trợ lý AI</h2><span class="chat-tools"><button type="button" class="btn" data-x="new" aria-label="Xóa cuộc trò chuyện" title="Xóa cuộc trò chuyện">${I_TRASH}<span>Xóa</span></button><button type="button" class="icon-btn" data-act="ai-setup" aria-label="Cài đặt Trợ lý AI" title="Cài đặt Trợ lý AI">${I_SET}</button></span></div>
      <div class="chat-log" role="log" aria-label="Cuộc trò chuyện" tabindex="-1"></div>
      <div class="chat-foot">
        <div class="chat-pre"></div>
        <p class="err" role="alert"></p>
        <div class="chat-box">
          <div class="chat-opts"><button type="button" class="opt cam" data-x="pick" aria-label="Gửi ảnh">${I_CAM}<span>Gửi ảnh</span></button><button type="button" class="opt note" data-x="notes" aria-label="Quét thông báo">${I_BELL}<span><span class="long">Quét </span>thông báo</span></button><label class="opt model"><span data-model></span><select name="model" aria-label="Mô hình AI">${A.MODELS.map(m => `<option value="${m.id}">${esc(`${m.short} · ${m.tag}`)}</option>`).join('')}</select></label></div>
          <div class="chat-in"><textarea name="q" rows="1" maxlength="${A.MAX_TEXT}" aria-label="Tin nhắn cho Trợ lý" placeholder="${ASK_HINT}"></textarea><button class="send" aria-label="Gửi">${I_SEND}</button></div>
        </div>
        <input type="file" name="pics" accept="image/*" multiple hidden>
        <input type="file" name="notes" accept=".txt,text/plain" hidden>
      </div>
    </form>`;
    const form = $('form', dlg), f = form.elements, log = $('.chat-log', form), pre = $('.chat-pre', form), err = $('.err', form);
    const sendBtn = $('.send', form), pickBtn = $('[data-x="pick"]', form), noteBtn = $('[data-x="notes"]', form), newBtn = $('[data-x="new"]', form), modelText = $('[data-model]', form);
    // held: ảnh đã chọn, chờ bấm gửi. sentPics: ảnh của lần gửi gần nhất, giữ lại để bấm Thử lại. picking: đang thu nhỏ ảnh vừa chọn.
    let held = [], heldUrls = [], sentPics = [], pickNo = 0, picking = false;
    // Quét thông báo. fileNotes: mọi thông báo của file vừa chọn. sentNotes: các thông báo của lần gửi gần nhất (để Thử lại).
    // leftNotes: thông báo mới chưa gửi vì mỗi lần chỉ gửi A.NOTES_MAX cái. noteAgain: lần gửi này là đọc lại thông báo đã xử lý.
    let fileNotes = [], sentNotes = [], leftNotes = [], noteAgain = false;
    const store = () => A.saveChat(chat);
    const node = i => $(`[data-m="${i}"]`, log);

    /* ----- Vẽ từng loại tin ----- */
    const tenorOf = p => { const src = srcById(p.src); if (!src.later) return 0; const list = tenors(src); return list.includes(p.n) ? p.n : list.includes(p.periods) ? p.periods : list[0]; };
    // Một câu tả lịch trả sau, tính đúng như lúc lập khoản nợ (makeDebt): n kỳ, kỳ đầu vào tháng start, lãi phí rate.
    function laterText(src, amount, date, n, start, rate) {
      const due = C.firstDue(src, date).dueDay, items = C.buildItems(src.fees, amount, n, start, rate || 0, { date, dueDay: due }), fee = C.sum(items.map(i => i.fee || 0));
      const when = due ? fullDate(C.onDay(start, due)) : monthName(start).toLowerCase();
      return `Trả sau ${n} kỳ, kỳ đầu ${when}: ${fmt(items[0].amount)} đ. ${fee ? `Tổng lãi, phí ${fmt(fee)} đ.` : 'Không lãi, phí.'}`;
    }
    function laterLine(p) {
      const src = srcById(p.src), n = tenorOf(p);
      return laterText(src, p.amount, p.date, n, C.firstDue(src, p.date).month, C.rateOf(src.fees, n)) + (p.periods && !p.n && !tenors(src).includes(p.periods) ? ` Nguồn này không có ${p.periods} kỳ.` : '');
    }
    // Dòng nhỏ dưới mỗi câu trả lời: mô hình nào trả lời, tốn khoảng bao nhiêu. Bấm vào thì xem app đã gửi gì cho AI.
    const meta = m => (m.sent.length ? `<details class="plain ai-sent"><summary>${esc([A.modelLabel(m.model), m.cost ? `khoảng ${fmt(m.cost)} đ` : '', 'đã gửi gì?'].filter(Boolean).join(' · '))}</summary>${m.sent.map(t => `<pre>${esc(t)}</pre>`).join('')}</details>` : '');
    const rowsHTML = list => list.slice(0, 30).map(e => expenseRow(e, true).replace('<button ', '<button type="button" ')).join('');
    // Số khoản của một thẻ: "3 khoản", "1 khoản thu", hoặc "2 khoản chi và 1 khoản thu".
    const countText = (outs, ins) => (ins ? `${outs ? `${outs} khoản chi và ` : ''}${ins} khoản thu` : `${outs} khoản`);
    // Thẻ sau khi đã lưu: đọc lại từ sổ theo mã khoản chi và mã khoản thu, nên sửa hay xóa ở nơi khác thì ở đây cũng đổi theo.
    function savedHTML(m, from) {
      const rows = m.ids.map(id => state.expenses.find(e => e.id === id)).filter(Boolean), inIds = m.inIds || [], got = inIds.map(id => C.findIncome(state, id)).filter(Boolean).map(h => h.item);
      const gone = m.ids.length + inIds.length - rows.length - got.length, sumOf = list => fmt(C.sum(list.map(x => x.amount)));
      // Chỉ hiện tổng tiền khi thẻ gồm một loại và chưa khoản nào bị xóa: cộng chung tiền chi với tiền thu thì vô nghĩa.
      const total = gone || (rows.length && got.length) ? '' : rows.length ? ` · ${sumOf(rows)} đ` : got.length ? ` · ${sumOf(got)} đ` : '';
      return `<div class="box"><p class="done">${I_OK}<span>Đã ghi ${countText(m.ids.length, inIds.length)}${from}${total}</span></p>
        ${rows.length ? `<div>${rowsHTML(rows)}</div>` : ''}${rows.length > 30 ? `<p class="dim small">Còn ${rows.length - 30} khoản nữa, xem ở Sổ chi.</p>` : ''}
        ${got.length ? `<div>${got.slice(0, 30).map(i => incomeRow(i).replace('<button ', '<button type="button" ')).join('')}</div>` : ''}${got.length > 30 ? `<p class="dim small">Còn ${got.length - 30} khoản thu nữa, xem ở trang Kế hoạch.</p>` : ''}
        ${gone ? `<p class="dim small">${gone} khoản đã bị xóa khỏi sổ sau đó.</p>` : ''}
        ${m.unsaved ? '<p class="err">Chưa lưu được vào máy. Hãy tải file sao lưu trong Cài đặt.</p>' : rows.length || got.length ? '<p class="dim small">Bấm vào một khoản để sửa hoặc xóa.</p>' : ''}</div>`;
    }
    // Chữ trên nút Lưu của một thẻ: "Lưu 2 khoản · 75.000 đ", "Lưu 1 khoản thu · 400.000 đ", hoặc "Lưu 2 khoản chi và 1 khoản thu".
    const saveText = (outs, ins) => {
      const sumOf = list => `${fmt(C.sum(list.map(x => x.amount)))}&nbsp;đ`;
      return outs.length && ins.length ? `Lưu ${countText(outs.length, ins.length)}` : ins.length ? `Lưu ${ins.length} khoản thu · ${sumOf(ins)}` : outs.length ? `Lưu ${outs.length} khoản · ${sumOf(outs)}` : 'Chưa chọn khoản nào';
    };
    // Tên hiện trên một dòng của thẻ đọc ảnh, thẻ quét thông báo. Khoản chi chưa có tên thì lấy tên danh mục.
    const rowName = x => x.note || (x.flow === 'in' ? 'Khoản thu' : catById(x.cat).name);
    // Nút bút của một dòng, nằm ngay dưới số tiền: bấm thì hiện ô gõ để đổi tên dòng đó trước khi lưu (xem startRename).
    const penBtn = (x, k) => `<button type="button" class="icon-btn rename" data-x="rename" data-k="${k}" aria-label="${esc('Đổi tên: ' + rowName(x))}" title="Đổi tên">${I_PEN}</button>`;
    /* Một dòng tiền vào trong thẻ đề xuất, thẻ đọc ảnh, thẻ quét thông báo. Lưu thì nó thành một khoản thu ghi theo ngày.
       f: tên trường của ô tích. when: chữ chỉ ngày. warn: lời nhắc. extra: phần thêm ở dưới (nguyên văn thông báo). pen: nút đổi tên, chỉ thẻ đọc ảnh và thẻ quét thông báo mới có.
       had: app thấy khoản này đã có trong sổ. near: nó giống một khoản thu nhập dự kiến đã nhập sẵn (ai.js, matchIncomes). Hai loại này không tích sẵn. */
    function inHTML(x, k, f, when, warn, extra, pen) {
      // Hai nhãn ngắn thay cho một nhãn dài, để màn hình hẹp tự xuống dòng giữa hai nhãn mà không tràn mép thẻ.
      const tag = `<i class="tag in">Tiền vào</i>${x.had ? ' <i class="tag had">Đã có trong sổ</i>' : x.near ? ' <i class="tag">Có thể đã có</i>' : ''}`;
      const why = x.had ? `Khớp với: ${x.had.name || 'Khoản thu'}, ${x.had.date ? dm(x.had.date) : 'thu nhập dự kiến ở Kế hoạch'}`
        : x.near ? `Giống khoản "${x.near.name || 'Thu nhập'}" ${fmt(x.near.amount)} đ đã nhập sẵn ở Kế hoạch. Nếu là một thì đừng tích, kẻo cộng hai lần.` : '';
      const label = `<label class="check"><input type="checkbox" data-k="${k}" data-f="${f}" ${x.on ? 'checked' : ''}><span><b>${esc(x.note || 'Khoản thu')}</b><small>${esc(when)} ${tag}</small>${warn ? `<small class="warmtext">${esc(warn)}</small>` : ''}${why ? `<small>${esc(why)}</small>` : ''}</span><span class="num good">+${fmt(x.amount)}&nbsp;đ</span></label>`;
      return `<div class="prop${x.on ? '' : ' off'}">
          ${pen ? `<div class="prop-top">${label}${pen}</div>` : label}
          ${extra || ''}
        </div>`;
    }
    // Tháng của các dòng tiền vào đã có thu nhập dự kiến nhập tay ở Kế hoạch: nói rõ là khoản thu lưu ở đây được cộng thêm vào số đó.
    function plusHint(ins) {
      const months = [...new Set(ins.filter(x => !x.had).map(x => C.monthOf(x.date)))].filter(k => C.fixedIncomes(state.months[k]).some(i => i.amount > 0)).sort();
      if (!months.length) return '';
      const k = months.pop(), fixed = C.fixedIncomes(state.months[k]).filter(i => i.amount > 0);
      return `<p class="dim small">Khoản thu lưu ở đây được cộng thêm vào thu nhập dự kiến của ${esc(monthName(k).toLowerCase())} (${esc(fixed.slice(0, 3).map(i => i.name).join(', '))}${fixed.length > 3 ? '…' : ''}: ${fmt(C.sum(fixed.map(i => i.amount)))}&nbsp;đ).</p>`;
    }
    // Đề xuất khoản chi và khoản thu: mỗi dòng có ô tích. Khoản chi chọn lại được danh mục, nguồn tiền và số kỳ.
    function propsHTML(m) {
      const ins = m.ins || [];
      if (m.status === 'saved') return savedHTML(m, '');
      if (m.status === 'dropped') return `<p class="say soft">${m.swapped ? 'Đề xuất này đã được thay bằng đề xuất mới bên dưới.' : `Đã bỏ đề xuất ${countText(m.items.length, ins.length)}, chưa ghi gì vào sổ.`} <button type="button" class="link inline" data-x="reopen">Mở lại</button></p>`;
      const on = m.items.filter(p => p.on), inOn = ins.filter(p => p.on);
      return `${m.say ? `<p class="say txt">${esc(m.say)}</p>` : ''}<div class="box"><div class="props">${m.items.map((p, k) => {
        const src = srcById(p.src), cat = catById(p.cat), list = src.later ? tenors(src) : [];
        const warn = [p.flags.includes('date') ? 'AI ghi ngày lạ, app đã đổi thành hôm nay' : '', p.flags.includes('cat') ? 'chưa rõ danh mục, bạn chọn lại nhé' : ''].filter(Boolean).join('; ');
        return `<div class="prop${p.on ? '' : ' off'}">
          <label class="check"><input type="checkbox" data-k="${k}" data-f="on" ${p.on ? 'checked' : ''}><span><b>${esc(p.note || cat.name)}${p.need === 'muon' ? ' <i class="tag">Muốn</i>' : ''}</b><small>${esc(dateName(p.date))}${warn ? ` · <span class="warmtext">${esc(warn)}</span>` : ''}</small></span>${vnd(p.amount)}</label>
          <div class="prop-set"><select data-k="${k}" data-f="cat" aria-label="Danh mục">${optionsOf(state.cats, cat.id)}</select><select data-k="${k}" data-f="src" aria-label="Nguồn tiền">${optionsOf(state.srcs, src.id)}</select>${list.length > 1 ? `<select data-k="${k}" data-f="n" aria-label="Số kỳ">${list.map(n => `<option value="${n}" ${n === tenorOf(p) ? 'selected' : ''}>${n} kỳ</option>`).join('')}</select>` : ''}</div>
          ${src.later ? `<p class="dim small">${esc(laterLine(p))}</p>` : ''}
        </div>`;
      }).join('')}${ins.map((p, k) => inHTML(p, k, 'in', dateName(p.date), p.flags.includes('date') ? 'AI ghi ngày lạ, app đã đổi thành hôm nay' : '')).join('')}</div>
      ${m.dropped ? `<p class="dim small">Bỏ qua ${m.dropped} khoản vì số tiền không hợp lệ (app nhận từ 1.000 đ).</p>` : ''}${plusHint(ins)}
      <div class="actions pair"><button type="button" class="btn" data-x="drop">Bỏ</button><button type="button" class="btn primary" data-x="save" ${on.length + inOn.length ? '' : 'disabled'}>${saveText(on, inOn)}</button></div>
      <p class="dim small center">Chưa ghi gì vào sổ cho tới khi bạn bấm Lưu.</p></div>`;
    }
    // Tính thử trả góp: AI chỉ đọc ra giá và số kỳ, còn lịch trả do app tính theo biểu phí của từng nguồn.
    function whatifHTML(m) {
      const w = m.whatif, one = w.src && state.srcs.find(s => s.id === w.src && s.later), list = one ? [one] : state.srcs.filter(s => s.later), day = today();
      const cards = list.map(src => {
        const all = tenors(src), usual = [3, 6, 12].filter(k => all.includes(k)), first = C.firstDue(src, day);
        const ks = w.periods ? [all.includes(w.periods) ? w.periods : all.reduce((a, b) => (Math.abs(b - w.periods) < Math.abs(a - w.periods) ? b : a))] : usual.length ? usual : all.slice(0, 3);
        return `<section class="what"><h3>${esc(src.name)}</h3>${w.periods && !all.includes(w.periods) ? `<p class="dim small">Nguồn này không có ${w.periods} kỳ, app tính kỳ gần nhất.</p>` : ''}${ks.map(k => {
          const rate = C.rateOf(src.fees, k), items = C.buildItems(src.fees, w.amount, k, first.month, rate, { date: day, dueDay: first.dueDay });
          return `<div class="sched"><p class="what-k"><b>${k} kỳ</b><span>${esc(rateText(src, k, rate))}</span></p>${schedHTML(items, first.dueDay)}<button type="button" class="link" data-x="take" data-src="${esc(src.id)}" data-n="${k}">Ghi khoản mua này</button></div>`;
        }).join('')}</section>`;
      }).join('');
      return `<p class="say">${esc(w.note || 'Món này')}: <b>${fmt(w.amount)} đ</b>. App tính theo biểu phí bạn đã đặt cho từng nguồn trả sau, coi như mua hôm nay.</p>${cards || '<p class="dim">Bạn chưa có nguồn tiền trả sau nào. Thêm ở Cài đặt, mục Nguồn tiền.</p>'}<p class="dim small">Đây là tính thử, chưa ghi gì vào sổ.</p>`;
    }
    // Hỏi theo điều kiện: AI chỉ hiểu câu hỏi, app tự lọc và tự cộng nên con số luôn khớp với sổ lúc đang xem.
    function lookupHTML(m) {
      const q = m.query, r = A.lookup(state, q), cat = q.cat && state.cats.find(c => c.id === q.cat), src = q.src && state.srcs.find(s => s.id === q.src);
      const cond = [`Từ ${fullDate(q.from)} đến ${fullDate(q.to)}`, cat ? `danh mục ${cat.name}` : '', src ? `nguồn ${src.name}` : '', q.need === 'can' ? 'khoản cần' : q.need === 'muon' ? 'khoản muốn' : '', q.words.length ? `nội dung có chữ: ${q.labels.join(', ')}` : ''].filter(Boolean).join(' · ');
      return `<div class="ai-total"><span>${esc(cond)}</span><b>${vnd(r.total)}</b><small>${r.count} khoản</small></div>
        ${r.count ? `<div class="box">${rowsHTML(r.rows)}${r.count > 30 ? `<p class="dim small">Còn ${r.count - 30} khoản nữa, xem ở Sổ chi.</p>` : ''}</div>` : '<p class="dim">Không có khoản nào khớp.</p>'}
        <p class="dim small">Con số này do app tự lọc và cộng từ sổ. AI chỉ giúp hiểu câu hỏi.</p>`;
    }
    // Đọc ảnh: AI chép các dòng giao dịch, app dò với sổ ngay trên máy.
    const FLOW = { in: 'Tiền vào', debt: 'Trả nợ, trả góp', other: 'Không rõ' };
    const cashOf = () => { const cash = state.srcs.filter(s => !s.later); return cash.length ? cash : state.srcs; };
    function scanHTML(m) {
      if (m.status === 'saved') return savedHTML(m, ' từ ảnh');
      const rows = m.rows, n = rows.length;
      if (m.status === 'dropped') return `<p class="say soft">Đã bỏ ${n} dòng đọc từ ảnh, chưa ghi gì vào sổ. <button type="button" class="link inline" data-x="reopen">Mở lại</button></p>`;
      if (!n) return `<p class="say">${esc(m.message || 'AI không thấy giao dịch nào trong ảnh. Muốn hỏi về tấm ảnh thì gửi lại, kèm một câu hỏi.')}</p>`;
      const on = rows.filter(x => x.on), outOn = on.filter(x => x.flow !== 'in'), inOn = on.filter(x => x.flow === 'in');
      const fresh = rows.filter(x => x.flow === 'out' && !x.match).length, inNew = rows.filter(x => x.flow === 'in' && !x.had).length, had = rows.filter(x => x.match || x.had).length, rest = n - fresh - inNew - had;
      const pool = cashOf(), src = pool.find(s => s.id === m.src) || pool[0];
      return `<p class="say">Đọc được ${n} dòng: <b>${fresh} khoản chi chưa ghi</b>${inNew ? `, <b>${inNew} khoản tiền vào chưa ghi</b>` : ''}, ${had} đã có trong sổ${rest ? `, ${rest} dòng khác` : ''}.${m.dropped ? ` Bỏ qua ${m.dropped} dòng vì số tiền không hợp lệ.` : ''}${m.message ? ' ' + esc(m.message) : ''}</p>
        <div class="box">${rows.some(x => x.flow !== 'in') ? `<label class="field"><span>Ghi các khoản chi đã chọn vào nguồn</span><select data-f="scansrc">${optionsOf(pool, src.id)}</select></label>` : ''}
        <div class="props">${rows.map((x, k) => {
          const hit = x.match && state.expenses.find(e => e.id === x.match), cat = catById(x.cat);
          if (x.flow === 'in') return inHTML(x, k, 'on', x.flags.length ? 'Không rõ ngày, tạm ghi hôm nay' : dateName(x.date), '', '', penBtn(x, k));
          const tag = hit ? '<i class="tag had">Đã có trong sổ</i>' : x.flow === 'out' ? '<i class="tag new">Chưa ghi</i>' : `<i class="tag">${FLOW[x.flow]}</i>`;
          return `<div class="prop${x.on ? '' : ' off'}">
            <div class="prop-top"><label class="check"><input type="checkbox" data-k="${k}" data-f="on" ${x.on ? 'checked' : ''}><span><b>${esc(x.note || cat.name)}</b><small>${esc(x.flags.length ? 'Không rõ ngày, tạm ghi hôm nay' : dateName(x.date))} ${tag}</small>${hit ? `<small>Khớp với: ${esc(hit.note || catById(hit.cat).name)}, ${esc(dm(hit.date))}</small>` : ''}</span>${vnd(x.amount)}</label>${penBtn(x, k)}</div>
            <div class="prop-set"><select data-k="${k}" data-f="cat" aria-label="Danh mục">${optionsOf(state.cats, cat.id)}</select></div>
          </div>`;
        }).join('')}</div>${plusHint(rows.filter(x => x.flow === 'in'))}
        <div class="actions pair"><button type="button" class="btn" data-x="drop">Bỏ</button><button type="button" class="btn primary" data-x="save" ${on.length ? '' : 'disabled'}>${saveText(outOn, inOn)}</button></div>
        <p class="dim small center">So lại số tiền với ảnh trước khi lưu. AI có thể đọc nhầm chữ số. Bấm hình cây bút để đổi tên một khoản.</p></div>`;
    }
    /* Quét thông báo: AI chép giao dịch từ chữ của thông báo, app so số tiền với chữ gốc rồi dò với sổ.
       Mỗi dòng đổi được tên bằng nút bút; khoản chi chọn lại được danh mục, nguồn tiền và số kỳ như thẻ đề xuất; bên dưới là nguyên văn thông báo để bạn đối chiếu. */
    // Dòng "còn N thông báo chưa đọc" chỉ đúng ở tin cuối cùng. Thẻ cũ hơn thì phần còn lại đã được đọc ở bên dưới rồi.
    const lastMsg = i => i === chat.length - 1;
    const moreHTML = (m, i) => (m.left && lastMsg(i) ? `<p class="dim small">Còn ${m.left} thông báo chưa đọc. ${leftNotes.length ? '<button type="button" class="link inline" data-x="notes-more">Đọc tiếp</button>' : 'Bấm Quét thông báo để đọc tiếp.'}</p>` : '');
    function notesHTML(m, i) {
      if (m.status === 'saved') return savedHTML(m, ' từ thông báo') + moreHTML(m, i);
      const rows = m.rows, n = rows.length;
      if (m.status === 'dropped') return m.swapped ? '<p class="say soft">Thẻ này đã được thay bằng lần quét mới bên dưới.</p>'
        : `<p class="say soft">Đã bỏ qua ${m.count} thông báo này, chưa ghi gì vào sổ. Lần quét sau sẽ không hỏi lại. <button type="button" class="link inline" data-x="reopen">Mở lại</button></p>${moreHTML(m, i)}`;
      if (!n) return `<p class="say">Đã đọc ${m.count} thông báo, không thấy giao dịch nào.${m.message ? ' ' + esc(m.message) : ''}</p>${moreHTML(m, i)}`;
      const on = rows.filter(x => x.on), outOn = on.filter(x => x.flow !== 'in'), inOn = on.filter(x => x.flow === 'in');
      const fresh = rows.filter(x => x.flow === 'out' && !x.match).length, inNew = rows.filter(x => x.flow === 'in' && !x.had).length, had = rows.filter(x => x.match || x.had).length, rest = n - fresh - inNew - had;
      return `<p class="say">Đọc ${m.count} thông báo${m.again ? ' gần nhất' : ' mới'}, có ${n} giao dịch: <b>${fresh} khoản chi chưa ghi</b>${inNew ? `, <b>${inNew} khoản tiền vào chưa ghi</b>` : ''}, ${had} đã có trong sổ${rest ? `, ${rest} dòng khác` : ''}.${m.dropped ? ` Bỏ qua ${m.dropped} dòng AI đọc không hợp lệ.` : ''}${m.message ? ' ' + esc(m.message) : ''}${m.left && lastMsg(i) ? ` Còn ${m.left} thông báo chưa đọc.` : ''}</p>
        <div class="box"><div class="props">${rows.map((x, k) => {
          const hit = x.match && state.expenses.find(e => e.id === x.match), cat = catById(x.cat), src = srcById(x.src), list = src.later ? tenors(src) : [];
          const tag = hit ? '<i class="tag had">Đã có trong sổ</i>' : x.flow === 'out' ? '<i class="tag new">Chưa ghi</i>' : `<i class="tag">${FLOW[x.flow]}</i>`;
          const warn = [x.flags.includes('amount') ? 'Không thấy số tiền này trong thông báo, bạn so lại nhé' : '', x.flags.includes('date') || x.flags.includes('nodate') ? 'Không rõ ngày, tạm ghi hôm nay' : ''].filter(Boolean).join('. ');
          if (x.flow === 'in') return inHTML(x, k, 'on', dateName(x.date), warn, x.raw ? `<blockquote class="raw">${esc(x.raw)}</blockquote>` : '', penBtn(x, k));
          return `<div class="prop${x.on ? '' : ' off'}">
            <div class="prop-top"><label class="check"><input type="checkbox" data-k="${k}" data-f="on" ${x.on ? 'checked' : ''}><span><b>${esc(x.note || cat.name)}</b><small>${esc(dateName(x.date))} ${tag}</small>${warn ? `<small class="warmtext">${esc(warn)}</small>` : ''}${hit ? `<small>Khớp với: ${esc(hit.note || catById(hit.cat).name)}, ${esc(dm(hit.date))}</small>` : ''}</span>${vnd(x.amount)}</label>${penBtn(x, k)}</div>
            <div class="prop-set"><select data-k="${k}" data-f="cat" aria-label="Danh mục">${optionsOf(state.cats, cat.id)}</select><select data-k="${k}" data-f="src" aria-label="Nguồn tiền">${optionsOf(state.srcs, src.id)}</select>${list.length > 1 ? `<select data-k="${k}" data-f="n" aria-label="Số kỳ">${list.map(t => `<option value="${t}" ${t === tenorOf(x) ? 'selected' : ''}>${t} kỳ</option>`).join('')}</select>` : ''}</div>
            ${src.later ? `<p class="dim small">${esc(laterLine(x))}</p>` : ''}
            ${x.raw ? `<blockquote class="raw">${esc(x.raw)}</blockquote>` : ''}
          </div>`;
        }).join('')}</div>${plusHint(rows.filter(x => x.flow === 'in'))}
        <div class="actions pair"><button type="button" class="btn" data-x="drop">Bỏ</button><button type="button" class="btn primary" data-x="save" ${on.length ? '' : 'disabled'}>${saveText(outOn, inOn)}</button></div>
        <p class="dim small center">Chữ trong khung xám là nguyên văn thông báo. Bấm hình cây bút để đổi tên một khoản. Chưa ghi gì vào sổ cho tới khi bạn bấm Lưu.</p></div>`;
    }
    /* Sửa, xóa khoản đã ghi. AI chỉ đưa điều kiện tìm và những gì cần đổi; app tự tìm trong sổ (ai.js, candidates).
       Mỗi dòng của thẻ giữ mã của một khoản chi. Lúc thẻ còn mở, phần "trước" luôn đọc từ sổ đang có,
       nên bạn sửa tay ở Sổ chi thì thẻ cũng đổi theo. Sổ chỉ đổi khi bạn bấm nút Sửa hoặc Xóa của thẻ. */
    const nameOf = (list, id) => { const x = list.find(v => v.id === id); return x ? x.name : 'đã xóa'; };
    const needName = v => (v === 'muon' ? 'Muốn' : 'Cần');
    // Bản chụp một khoản chi để so trước với sau. n: số kỳ trả sau, 0 nếu không phải khoản trả sau.
    const snap = (e, n) => ({ note: e.note, amount: e.amount, date: e.date, cat: e.cat, src: e.src, need: e.need, n: n || 0 });
    // Các dòng "trước → sau" giữa hai bản chụp. Chỉ hiện trường nào khác đi.
    function diffHTML(a, b) {
      const rows = [
        ['Nội dung', a.note || '(trống)', b.note || '(trống)', a.note !== b.note],
        ['Số tiền', `${fmt(a.amount)} đ`, `${fmt(b.amount)} đ`, a.amount !== b.amount],
        ['Ngày', fullDate(a.date), fullDate(b.date), a.date !== b.date],
        ['Danh mục', nameOf(state.cats, a.cat), nameOf(state.cats, b.cat), a.cat !== b.cat],
        ['Nguồn tiền', nameOf(state.srcs, a.src), nameOf(state.srcs, b.src), a.src !== b.src],
        ['Loại', needName(a.need), needName(b.need), a.need !== b.need],
        ['Trả sau', a.n ? `${a.n} kỳ` : 'không', b.n ? `${b.n} kỳ` : 'không', a.n !== b.n]
      ].filter(r => r[3]);
      return rows.length ? `<ul class="diff">${rows.map(r => `<li aria-label="${esc(`${r[0]}: trước là ${r[1]}, sau là ${r[2]}`)}"><span>${r[0]}</span><div><s>${esc(r[1])}</s><i aria-hidden="true">→</i><b>${esc(r[2])}</b></div></li>`).join('')}</ul>` : '';
    }
    const findText = q => [q.from && q.to ? (q.from === q.to ? `ngày ${fullDate(q.from)}` : `từ ${fullDate(q.from)} đến ${fullDate(q.to)}`) : q.from ? `từ ${fullDate(q.from)}` : q.to ? `đến ${fullDate(q.to)}` : '',
      q.words.length ? `nội dung có chữ: ${q.labels.join(', ')}` : '', q.cat ? `danh mục ${nameOf(state.cats, q.cat)}` : '', q.src ? `nguồn ${nameOf(state.srcs, q.src)}` : '', q.amount ? `số tiền ${fmt(q.amount)} đ` : ''].filter(Boolean).join(' · ');
    /* Dòng x của thẻ sẽ làm gì với khoản chi của nó, tính theo sổ đang có. ok: làm được. why: lý do không làm được.
       Với khoản trả sau, số kỳ, kỳ đầu và lãi phí được chọn như form Sửa khoản chi vẫn chọn:
       cùng nguồn, cùng ngày thì giữ kỳ đầu cũ; cùng nguồn, cùng số kỳ thì giữ lãi phí cũ; còn lại tính theo biểu phí của nguồn. */
    function changeOf(m, x) {
      const e = state.expenses.find(v => v.id === x.id);
      if (!e) return { ok: false, why: 'Khoản này không còn trong sổ.' };
      const link = linkOf(e);
      if (m.action === 'delete') { const why = dropExpense(e, true); return { ok: !why, why, e, link }; }
      const p = A.patch(e, m.set, state), next = Object.assign({ id: e.id }, p.next), src = state.srcs.find(s => s.id === next.src), later = Boolean(src && src.later);
      let n = 0, start = '', rate = 0, list = [];
      if (later) {
        const same = Boolean(link) && next.src === e.src;
        list = tenors(src, same ? [link.count] : []);
        n = list.includes(x.n) ? x.n : list.includes(m.set.periods) ? m.set.periods : link && list.includes(link.count) ? link.count : list[0];
        start = same && next.date === e.date ? link.first : C.firstDue(src, next.date).month;
        rate = same && n === link.count ? link.rate : C.rateOf(src.fees, n);
      }
      // rebuild: khoản nợ trả sau sẽ được lập mới hoặc làm lại theo số kỳ đang chọn. Không có gì khác đi thì không coi là một lần sửa.
      const rebuild = later && !keepsDebt(link, e, next, n, start, rate), noop = !p.diff.length && (!rebuild || (!link && !m.set.periods && !x.n));
      // Người dùng xin chia kỳ nhưng nguồn tiền của khoản này không phải loại trả sau: app không tự đoán nguồn, chỉ nói rõ.
      const noLater = Boolean(!later && m.set.periods);
      const why = noop ? (noLater ? `Khoản này trả bằng ${nameOf(state.srcs, next.src)}, không phải nguồn trả sau, nên không chia ${m.set.periods} kỳ được. Hãy nói kèm tên nguồn trả sau.` : 'Khoản này đã đúng như vậy rồi, không có gì để sửa.') : putExpense(e, next, n, start, rate, true);
      return { ok: !why, why, e, link, next, src, later, list, n, start, rate, rebuild, noLater, noPeriods: Boolean(later && m.set.periods && !x.n && !list.includes(m.set.periods)) };
    }
    // Phần đầu của một dòng: tên khoản, ngày, danh mục, nguồn tiền và số tiền, giống một dòng ở Sổ chi.
    const headOf = e => `<b>${esc(e.note || nameOf(state.cats, e.cat))}${e.need === 'muon' ? ' <i class="tag">Muốn</i>' : ''}</b><small>${esc(`${dateName(e.date)} · ${nameOf(state.cats, e.cat)} · ${nameOf(state.srcs, e.src)}`)}</small>`;
    const FLAG = { amount: 'số tiền mới không hợp lệ (app nhận từ 1.000 đ)', date: 'ngày mới không hợp lệ', cat: 'danh mục mới không có trong danh sách của bạn', src: 'nguồn tiền mới không có trong danh sách của bạn' };
    function changeHTML(m) {
      const del = m.action === 'delete', verb = del ? 'xóa' : 'sửa', Verb = del ? 'Xóa' : 'Sửa';
      if (m.status === 'saved') {
        const done = m.rows.filter(x => x.done && x.was), canUndo = Boolean(chatUndo) && chatUndo.m === m && JSON.stringify(state) === chatUndo.after;
        return `<div class="box"><p class="done">${I_OK}<span>Đã ${verb} ${done.length} khoản${del ? ` · ${fmt(C.sum(done.map(x => x.was.amount)))} đ` : ''}</span></p>
          <div class="changed">${done.map(x => {
            const e = !del && state.expenses.find(v => v.id === x.id), v = del || !x.now ? x.was : x.now;
            return `<div>${e ? rowsHTML([e]) : `<div class="item was"><span class="grow"><b>${del ? `<s>${esc(v.note || nameOf(state.cats, v.cat))}</s>` : esc(v.note || nameOf(state.cats, v.cat))}</b><span class="meta">${esc(`${dateName(v.date)} · ${nameOf(state.cats, v.cat)} · ${nameOf(state.srcs, v.src)}`)}${del ? '' : ' · đã bị xóa khỏi sổ sau đó'}</span></span>${del ? `<s>${vnd(v.amount)}</s>` : vnd(v.amount)}</div>`}${!del && x.now ? diffHTML(x.was, x.now) : ''}</div>`;
          }).join('')}</div>
          ${m.unsaved ? '<p class="err">Chưa lưu được vào máy. Hãy tải file sao lưu trong Cài đặt.</p>' : ''}
          ${canUndo ? `<p class="dim small">Lỡ tay? <button type="button" class="link inline" data-x="undo">Hoàn tác</button> ngay bây giờ. Sau khi sổ có thay đổi khác hoặc app được mở lại thì không hoàn tác được nữa.</p>` : del ? '<p class="dim small">Muốn ghi lại thì gõ: ghi lại khoản vừa xóa.</p>' : done.some(x => state.expenses.some(v => v.id === x.id)) ? '<p class="dim small">Bấm vào một khoản để sửa tiếp hoặc xóa.</p>' : ''}</div>`;
      }
      const cond = findText(m.find);
      if (!m.rows.length) return `${m.say ? `<p class="say txt">${esc(m.say)}</p>` : ''}<p class="say">Mình không tìm thấy khoản nào trong sổ khớp với: ${esc(cond)}. Bạn nói thêm ngày, số tiền hoặc tên khoản nhé. Sổ chưa đổi gì.</p>`;
      if (m.status === 'dropped') return `<p class="say soft">${m.swapped ? 'Yêu cầu này đã được thay bằng yêu cầu mới bên dưới.' : `Đã bỏ yêu cầu ${verb} này, sổ không đổi gì.`} <button type="button" class="link inline" data-x="reopen">Mở lại</button></p>`;
      const views = m.rows.map(x => changeOf(m, x)), picked = views.filter((v, k) => v.ok && m.rows[k].on), can = views.filter(v => v.ok).length, many = m.rows.length > 1;
      const flags = m.flags.map(c => FLAG[c]).filter(Boolean);
      const lead = !can ? (many ? `Có ${m.rows.length + m.more} khoản khớp, nhưng không khoản nào ${verb} được. Lý do ghi ở từng dòng.` : `Khoản này không ${verb} được. Lý do ghi ngay bên dưới.`)
        : m.loose ? `Mình không thấy khoản nào có chữ “${m.find.labels[0] || ''}”. ${many ? `Đây là ${m.rows.length} khoản khớp phần còn lại (${findText(Object.assign({}, m.find, { words: [], labels: [] }))}). Tích vào khoản bạn muốn ${verb}.` : `Chỉ có khoản này khớp phần còn lại. Tích vào nếu đúng là nó.`}`
        : many ? `Có ${m.rows.length + m.more} khoản khớp${m.more ? `, mình hiện ${m.rows.length} khoản mới nhất` : ''}. Tích vào khoản bạn muốn ${verb}.`
          : del ? 'Mình tìm thấy khoản này trong sổ. Bạn xem lại rồi bấm Xóa.' : 'Mình tìm thấy khoản này trong sổ. Bạn xem trước và sau khi sửa rồi bấm Sửa.';
      return `${m.say ? `<p class="say txt">${esc(m.say)}</p>` : ''}<p class="say">${esc(lead)}${many && can > 1 && picked.length < can ? ' <button type="button" class="link inline" data-x="all">Chọn tất cả</button>' : ''}</p>
        <div class="box"><p class="dim small">Tìm theo: ${esc(cond)}</p><div class="props">${m.rows.map((x, k) => {
          const v = views[k], on = v.ok && x.on;
          if (!v.e) return `<div class="prop off"><label class="check"><input type="checkbox" disabled aria-label="Khoản không còn trong sổ"><span><b>Khoản này không còn trong sổ</b></span></label></div>`;
          const after = del ? null : snap(v.next, v.later ? v.n : 0);
          return `<div class="prop${v.ok ? '' : ' off'}">
            <label class="check"><input type="checkbox" data-k="${k}" data-f="on" ${on ? 'checked' : ''} ${v.ok ? '' : 'disabled'}><span>${headOf(v.e)}${v.why ? `<small class="warmtext">${esc(v.why)}</small>` : ''}</span>${vnd(v.e.amount)}</label>
            ${on && !del ? diffHTML(snap(v.e, v.link ? v.link.count : 0), after) : ''}
            ${on && !del && v.rebuild && v.list.length > 1 ? `<div class="prop-set"><select data-k="${k}" data-f="n" aria-label="Số kỳ">${v.list.map(t => `<option value="${t}" ${t === v.n ? 'selected' : ''}>${t} kỳ</option>`).join('')}</select></div>` : ''}
            ${on && !del && v.rebuild ? `<p class="dim small">${esc(laterText(v.src, v.next.amount, v.next.date, v.n, v.start, v.rate))}${v.noPeriods ? ` Nguồn này không có ${m.set.periods} kỳ.` : ''}${v.link ? ' Các kỳ trả sau của khoản này được tính lại.' : ''}</p>` : ''}
            ${on && !del && v.link && !v.later ? '<p class="dim small">Các kỳ trả sau của khoản này sẽ bị xóa.</p>' : ''}
            ${on && !del && v.noLater ? `<p class="warmtext small">${esc(nameOf(state.srcs, v.next.src))} không phải nguồn trả sau, nên app bỏ qua phần ${m.set.periods} kỳ.</p>` : ''}
            ${on && del && v.link ? '<p class="dim small">Các kỳ trả sau của nó cũng bị xóa.</p>' : ''}
          </div>`;
        }).join('')}</div>
        ${m.more ? `<p class="dim small">Còn ${m.more} khoản khớp nữa không hiện ở đây. Nói rõ thêm ngày hoặc số tiền để thu hẹp.</p>` : ''}
        ${flags.length ? `<p class="warmtext small">App bỏ qua một phần yêu cầu: ${esc(flags.join('; '))}.</p>` : ''}
        <div class="actions pair"><button type="button" class="btn" data-x="drop">Bỏ</button><button type="button" class="btn primary${del ? ' warn' : ''}" data-x="apply" ${picked.length ? '' : 'disabled'}>${picked.length ? (del ? `Xóa ${picked.length} khoản · ${fmt(C.sum(picked.map(v => v.e.amount)))}&nbsp;đ` : `Sửa ${picked.length} khoản`) : can ? 'Chưa chọn khoản nào' : `Không có khoản nào ${verb} được`}</button></div>
        <p class="dim small center">${can ? `Sổ chưa đổi gì cho tới khi bạn bấm ${Verb}.` : 'Sổ không đổi gì.'}</p></div>`;
    }
    /* Đề xuất tiết kiệm: đặt số tiết kiệm của một tháng, góp vào quỹ, rút khỏi quỹ, lập quỹ mới.
       AI chỉ nói bạn muốn làm gì. Số trước và sau do app tính bằng A.runSaves trên một bản chép của sổ;
       bấm Lưu thì chính hàm đó chạy trên sổ thật (applySave), nên điều bạn thấy ở đây đúng là điều được ghi. */
    const fundLabel = name => (/^quỹ(\s|$)/i.test(name) ? name : 'quỹ ' + name);
    const saveTitle = (x, name) => (x.ym ? `Tiết kiệm ${monthName(x.ym).toLowerCase()}` : x.type === 'fund_new' ? `Lập ${fundLabel(x.name)}` : `${x.type === 'fund_in' ? 'Góp vào' : 'Rút khỏi'} ${name ? fundLabel(name) : 'quỹ'}`);
    const saveSub = x => (x.type === 'month_set' ? 'Đặt số để dành của tháng' : x.type === 'month_add' ? 'Tăng số để dành của tháng' : x.type === 'month_sub' ? 'Giảm số để dành của tháng'
      : x.type === 'fund_new' ? `Mục tiêu ${fmt(x.amount)} đ${x.deadline ? `, cần đủ vào ${monthName(x.deadline).toLowerCase()}` : ''}` : dateName(x.date));
    const saveAmount = x => (x.type === 'fund_new' ? '' : x.type === 'month_set' ? vnd(x.amount)
      : x.type === 'month_add' || x.type === 'fund_in' ? `<span class="num good">+${fmt(x.amount)}&nbsp;đ</span>` : `<span class="num">−${fmt(x.amount)}&nbsp;đ</span>`);
    // Dòng "trước → sau" của một việc. Với số tiết kiệm của tháng thì có thêm dòng Để chi tiêu, khi tháng đó đã có thu nhập.
    function saveDiff(x, r) {
      const li = (label, a, b) => `<li aria-label="${esc(`${label}: trước là ${a}, sau là ${b}`)}"><span>${label}</span><div><s>${esc(a)}</s><i aria-hidden="true">→</i><b>${esc(b)}</b></div></li>`, d = n => `${fmt(n)} đ`;
      if (x.type === 'fund_new') return '';
      if (x.ym) return `<ul class="diff wide">${li('Tiết kiệm', d(r.before), d(r.after))}${Number.isFinite(r.left0) && Number.isFinite(r.left1) ? li('Để chi tiêu', d(r.left0), d(r.left1)) : ''}</ul>`;
      return `<ul class="diff wide">${li('Trong quỹ', d(r.before), d(r.after))}</ul>`;
    }
    function saveHTML(m) {
      if (m.status === 'saved') {
        const done = m.items.filter(x => x.done && x.res), missed = m.items.filter(x => x.on && !x.done).length;
        const canUndo = Boolean(chatUndo) && chatUndo.m === m && JSON.stringify(state) === chatUndo.after;
        return `<div class="box"><p class="done">${I_OK}<span>Đã lưu ${done.length} thay đổi</span></p>
          <div class="changed flat">${done.map(x => `<div><div class="item was"><span class="grow"><b>${esc(saveTitle(x, x.res.name))}</b><span class="meta">${esc(saveSub(x))}</span></span>${saveAmount(x)}</div>${saveDiff(x, x.res)}</div>`).join('')}</div>
          ${missed ? `<p class="dim small">${missed} việc không làm được nên app bỏ qua.</p>` : ''}
          ${m.unsaved ? '<p class="err">Chưa lưu được vào máy. Hãy tải file sao lưu trong Cài đặt.</p>' : ''}
          ${canUndo ? '<p class="dim small">Lỡ tay? <button type="button" class="link inline" data-x="undo">Hoàn tác</button> ngay bây giờ. Sau khi sổ có thay đổi khác hoặc app được mở lại thì không hoàn tác được nữa.</p>' : '<p class="dim small">Xem và sửa tiếp ở trang Kế hoạch, thẻ Tiết kiệm.</p>'}</div>`;
      }
      if (m.status === 'dropped') return `<p class="say soft">${m.swapped ? 'Đề xuất này đã được thay bằng đề xuất mới bên dưới.' : 'Đã bỏ đề xuất tiết kiệm này, sổ không đổi gì.'} <button type="button" class="link inline" data-x="reopen">Mở lại</button></p>`;
      const res = A.runSaves(A.draftOf(state), m.items, today(), () => uid('g')), can = res.filter(r => r.ok).length;
      return `${m.say ? `<p class="say txt">${esc(m.say)}</p>` : ''}<div class="box"><div class="props saves">${m.items.map((x, k) => {
        const r = res[k], bad = x.on && !r.ok, g = x.fund && state.goals.find(v => v.id === x.fund);
        const flags = [x.flags.includes('month') ? 'AI ghi tháng lạ, app lấy tháng đang mở' : '', x.flags.includes('date') ? 'AI ghi ngày lạ, app đã đổi thành hôm nay' : '', x.flags.includes('deadline') ? 'AI ghi hạn lạ, app để là không gấp' : ''].filter(Boolean).join('; ');
        const why = bad ? r.why + (r.pick ? (state.goals.length ? ' Bạn chọn quỹ ở dưới nhé.' : ' Lập quỹ trước ở trang Kế hoạch, thẻ Tiết kiệm.') : '') : '';
        const notes = !r.ok ? '' : x.ym ? `${r.cut ? `<p class="dim small">${monthName(x.ym)} chỉ đang để dành ${fmt(r.before)} đ nên giảm về 0.</p>` : ''}${r.bare ? `<p class="warmtext small">${monthName(x.ym)} chưa nhập thu nhập. Số tiết kiệm vẫn được lưu, bạn nhập thu nhập ở trang Kế hoạch sau.</p>` : r.short ? `<p class="warmtext small">Sau khi đổi, thu nhập ${monthName(x.ym).toLowerCase()} không đủ cho trả nợ và tiết kiệm, thiếu ${fmt(r.short)} đ.</p>` : ''}`
          : x.type === 'fund_new' ? '' : `<p class="dim small">Mục tiêu ${fmt(r.target)} đ, ${r.after >= r.target ? 'đã đủ' : `còn thiếu ${fmt(r.target - r.after)} đ`}.</p>`;
        const pick = x.ym ? `<div class="prop-set"><select data-k="${k}" data-f="ym" aria-label="Tháng">${monthOptions(x.ym, C.monthOf(today()), 13)}</select></div>`
          : x.type !== 'fund_new' && (r.pick || g) && state.goals.length > (g ? 1 : 0) ? `<div class="prop-set"><select data-k="${k}" data-f="fund" aria-label="Quỹ">${g ? '' : '<option value="">Chọn quỹ</option>'}${optionsOf(state.goals, g ? g.id : '')}</select></div>` : '';
        return `<div class="prop${x.on ? '' : ' off'}">
          <label class="check"><input type="checkbox" data-k="${k}" data-f="on" ${x.on && r.ok ? 'checked' : ''} ${bad ? 'disabled' : ''}><span><b>${esc(saveTitle(x, r.name || x.name))}</b><small>${esc(saveSub(x))}${flags ? ` · <span class="warmtext">${esc(flags)}</span>` : ''}</small>${why ? `<small class="warmtext">${esc(why)}</small>` : ''}</span>${saveAmount(x)}</label>
          ${r.ok ? saveDiff(x, r.bare ? { before: r.before, after: r.after } : r) : ''}${x.on ? pick : ''}${notes}
        </div>`;
      }).join('')}</div>
      ${m.dropped ? `<p class="dim small">Bỏ qua ${m.dropped} việc vì thiếu số tiền hoặc thiếu tên quỹ.</p>` : ''}
      <div class="actions pair"><button type="button" class="btn" data-x="drop">Bỏ</button><button type="button" class="btn primary" data-x="save" ${can ? '' : 'disabled'}>${can ? `Lưu ${can} thay đổi` : m.items.some(x => x.on) ? 'Chưa lưu được việc nào' : 'Chưa chọn việc nào'}</button></div>
      <p class="dim small center">Sổ chưa đổi gì cho tới khi bạn bấm Lưu.</p></div>`;
    }
    // Chỉ thử lại được câu cuối cùng. Câu gửi ảnh hay thông báo thì chúng phải còn trong bộ nhớ (chưa đóng Trợ lý).
    const canRetry = i => { const u = chat[i - 1]; return Boolean(u) && (!u.pics || sentPics.length === u.pics) && (!u.notes || sentNotes.length === u.notes); };
    // Nút làm tiếp do AI đề nghị (ai.js, trường offer). Chỉ hiện dưới câu trả lời mới nhất.
    const OFFER = { photo: ['pick', I_CAM, 'Gửi ảnh chụp màn hình'], notes_guide: ['notes-guide', I_BELL, 'Xem các bước cài Phím tắt'], notes_pick: ['notes-pick', I_BELL, 'Chọn file thông báo'] };
    const offerHTML = k => { const o = OFFER[k]; return o ? `<button type="button" class="btn offer" data-x="${o[0]}">${o[1]}<span>${o[2]}</span></button>` : ''; };
    function msgHTML(m, i) {
      if (m.role === 'user') return `<div class="msg me" data-m="${i}">${m.pics ? `${I_CAM}<span>Đã gửi ${m.pics} ảnh</span>${m.text.trim() ? '\n' + esc(m.text) : ''}` : m.notes ? `${I_BELL}<span>Đã đưa ${m.notes} thông báo</span>` : esc(m.text)}</div>`;
      let body;
      if (m.kind === 'expenses') body = propsHTML(m);
      else if (m.kind === 'whatif') body = whatifHTML(m);
      else if (m.kind === 'lookup') body = lookupHTML(m);
      else if (m.kind === 'scan') body = scanHTML(m);
      else if (m.kind === 'notes') body = notesHTML(m, i);
      else if (m.kind === 'change') body = changeHTML(m);
      else if (m.kind === 'save') body = saveHTML(m);
      else if (m.kind === 'error') {
        const last = i === chat.length - 1, u = chat[i - 1], again = last && canRetry(i);
        body = `<p class="say ${m.soft ? 'soft' : 'bad'}">${esc(m.text)}${last && u && !again ? (u.pics ? ' Muốn gửi lại thì chọn lại ảnh.' : u.notes ? ' Muốn đọc lại thì bấm Quét thông báo.' : '') : ''}</p>${again ? '<button type="button" class="link" data-x="again">Thử lại</button>' : ''}`;
      } else body = `<p class="say txt">${esc(m.say)}</p>${m.kind === 'answer' ? '<p class="dim small">Con số lấy từ bảng do app tính sẵn. Lời diễn giải là của AI và có thể sai, bạn đối chiếu ở Tổng quan hoặc Kế hoạch nhé.</p>' : ''}${m.offer && i === chat.length - 1 ? offerHTML(m.offer) : ''}`;
      return `<div class="msg bot" data-m="${i}">${body}${meta(m)}</div>`;
    }
    const hello = () => `<div class="chat-hello"><span class="ico" aria-hidden="true">${I_STAR}</span><p><b>Chào bạn.</b> Gõ khoản chi, khoản thu, hỏi về sổ, nhờ sửa hay xóa khoản chi, đặt tiết kiệm, góp quỹ. Chưa rõ cách làm thì cứ hỏi, hoặc gửi ảnh chụp màn hình cho Trợ lý xem.</p>
      <div class="chips">${['ăn bún 45k, bán hàng được 400k', 'Tháng này ăn uống hết bao nhiêu?', 'Sửa khoản cà phê hôm qua thành 35k', 'Tháng sau để dành 2 triệu', 'Hướng dẫn mình bật Quét thông báo', 'Mua tai nghe 2 triệu trả góp 6 kỳ thì sao?'].map(t => `<button type="button" data-x="ex">${esc(t)}</button>`).join('')}</div>
      <p class="dim small">Gửi cho AI: câu bạn gõ, ảnh bạn chọn, tên danh mục, tên nguồn tiền, tên quỹ, trang và tháng đang mở. Câu hỏi thì thêm bảng số của tháng này, tháng đang mở và kế hoạch các tháng tới. Từ câu thứ hai, kèm tóm tắt vài lượt gần nhất.</p></div>`;


    /* ----- Danh sách tin ----- */
    function draw() { log.innerHTML = chat.length ? chat.map(msgHTML).join('') : hello(); newBtn.disabled = !chat.length; }
    function redraw(i) { const old = node(i); if (old) old.outerHTML = msgHTML(chat[i], i); }
    // Chưa có tin nào thì đứng ở đầu lời chào: màn hình thấp vẫn thấy được câu chào và các gợi ý trước.
    const toEnd = () => { log.scrollTop = chat.length ? log.scrollHeight : 0; };
    // Thêm một tin vào cuối. Hộp thoại đã đóng thì chỉ lưu, lần mở sau sẽ thấy.
    function push(m) {
      const before = chat.length - 1;
      chat.push(m); store();
      if (!form.isConnected) return;
      $$('.chat-hello, .ask-new, .tip', log).forEach(x => x.remove());
      // Tin cuối cũ không còn là tin cuối: dòng báo lỗi mất nút Thử lại, thẻ thông báo mất nút Đọc tiếp, câu trả lời mất nút làm tiếp.
      if (before >= 0 && (chat[before].kind === 'error' || chat[before].kind === 'notes' || chat[before].offer)) redraw(before);
      log.insertAdjacentHTML('beforeend', msgHTML(m, chat.length - 1));
      const el = log.lastElementChild, prev = el.previousElementSibling;
      el.classList.add('new');
      // Câu trả lời dài thì cuộn tới đầu câu hỏi để đọc từ trên xuống. Ngắn thì cuộn xuống cuối.
      if (m.role === 'ai' && prev && el.offsetHeight > log.clientHeight - 60) log.scrollTop = prev.offsetTop - 12; else toEnd();
    }
    const busy = on => { sendBtn.disabled = on; pickBtn.disabled = on; noteBtn.disabled = on; f.model.disabled = on; newBtn.disabled = on || !chat.length; };
    // Chờ AI trả lời tin cuối cùng (tin của người dùng). Xong thì thêm câu trả lời; lỗi hoặc bấm Dừng thì thêm một dòng báo.
    async function run(label, job) {
      if (aiJob) return;
      const mine = aiJob = new AbortController();
      err.textContent = ''; busy(true);
      log.insertAdjacentHTML('beforeend', `<div class="msg bot wait"><div class="ai-wait"><i class="spin" aria-hidden="true"></i><span>${esc(label)}</span><button type="button" class="btn" data-x="stop">Dừng</button></div></div>`);
      toEnd();
      let answer;
      try { answer = await job(mine.signal); } catch (e) {
        answer = { role: 'ai', kind: 'error', at: Date.now(), cost: 0, model: '', sent: [], text: e.code === 'stopped' ? 'Đã dừng, chưa có câu trả lời.' : aiSay(e), soft: e.code === 'stopped' };
      }
      if (aiJob === mine) aiJob = null;
      const wait = $('.wait', log);
      if (wait) wait.remove();
      push(answer);
      if (form.isConnected) busy(false);
    }
    // Hỏi AI cho tin cuối cùng trong mảng, là tin của người dùng.
    function reply() {
      const u = chat[chat.length - 1], at = chat.length - 2;
      if (u.pics) return run('Đang xem ảnh, có thể mất nửa phút…', async signal => {
        const r = await A.scan(sentPics, state, today(), signal, u.text, A.memory(chat.slice(0, -1), state), undefined, { ym, page: titles[page] });
        const head = { role: 'ai', at: Date.now(), cost: r.cost, model: r.model, sent: r.sent };
        // Ảnh không phải sao kê hay hóa đơn (ví dụ ảnh chụp màn hình gửi để hỏi cách làm): AI trả lời bằng lời.
        // seen là mấy chữ AI tả tấm ảnh, giữ lại để câu sau AI còn nhớ, vì ảnh không được lưu và không gửi lại.
        if (!r.rows.length && r.say) return Object.assign(head, { kind: 'chat', say: r.say }, r.seen ? { seen: r.seen } : {}, r.offer ? { offer: r.offer } : {});
        // Tích sẵn khoản chi chưa có trong sổ, và khoản tiền vào chưa có trong sổ mà cũng không giống thu nhập dự kiến nào đã nhập sẵn.
        r.rows.forEach(x => { x.on = x.flow === 'out' ? !x.match : x.flow === 'in' && !x.had && !x.near; });
        return Object.assign(head, { kind: 'scan', rows: r.rows, dropped: r.dropped, message: r.message, src: r.src || A.defaultSrc(state).id, status: 'open', ids: [], inIds: [], pics: u.pics });
      });

      if (u.notes) return run('Đang đọc thông báo…', async signal => {
        const batch = sentNotes, again = noteAgain, left = leftNotes.length, noteIds = batch.map(x => x.id);
        const r = await A.notes(batch, state, today(), signal, again ? [] : A.loadNotes().made);
        // Tích sẵn khoản chi và khoản tiền vào chưa có trong sổ. Dòng mà số tiền không thấy trong thông báo, hoặc giống thu nhập dự kiến đã nhập sẵn, thì để bạn tự quyết.
        r.rows.forEach(x => { x.on = (x.flow === 'out' ? !x.match : x.flow === 'in' && !x.had && !x.near) && !x.flags.includes('amount'); });
        // Thẻ chưa lưu nào có chung thông báo với lần quét này thì đóng hẳn, kẻo lưu cả hai thành trùng. Thẻ không chung thông báo nào thì giữ nguyên.
        const now = new Set(noteIds);
        chat.forEach((old, k) => { if (old.kind === 'notes' && old.status !== 'saved' && !old.swapped && old.rows.length && old.noteIds.some(id => now.has(id))) { old.status = 'dropped'; old.swapped = true; if (form.isConnected) redraw(k); } });
        if (!r.rows.length) A.markNotes(noteIds); // không có gì để duyệt thì coi như đã xử lý xong
        return { role: 'ai', kind: 'notes', at: Date.now(), cost: r.cost, model: r.model, sent: r.sent, rows: r.rows, dropped: r.dropped, message: r.message, status: 'open', ids: [], inIds: [], noteIds, count: batch.length, left, swapped: false, again };
      });
      return run('Đang hỏi AI…', async signal => {
        // Gửi kèm trang và tháng đang mở phía sau màn chat, để AI biết bạn đang nhìn gì mà không phải nhờ chụp màn hình.
        const r = await A.ask(u.text, state, today(), signal, A.memory(chat.slice(0, -1), state), undefined, { ym, page: titles[page] });
        const m = { role: 'ai', kind: r.kind, at: Date.now(), cost: r.cost, model: r.model, sent: r.sent };
        if (r.kind === 'expenses') {
          Object.assign(m, { items: r.items.map(x => Object.assign({ on: true, n: 0 }, x)), ins: r.ins.map(x => Object.assign({}, x, { on: !x.had && !x.near })), status: 'open', ids: [], inIds: [], dropped: r.dropped, say: r.say, swapped: false });
          // AI báo đây là bản sửa của đề xuất liền trước: cất đề xuất cũ đi, kẻo lưu cả hai thành trùng.
          const old = chat[at];
          if (r.replace && old && old.kind === 'expenses' && old.status === 'open') { old.status = 'dropped'; old.swapped = true; if (form.isConnected) redraw(at); }
        } else if (r.kind === 'change') {
          // App tự tìm khoản cần sửa, xóa ngay trên máy. Đúng một khoản khớp thì tích sẵn; nhiều khoản, hoặc khớp lỏng, thì để bạn tự tích.
          const found = A.candidates(state, r.find);
          Object.assign(m, { action: r.action, find: r.find, set: r.set, flags: r.flags, rows: found.rows.map(e => ({ id: e.id, on: found.count === 1 && !found.loose, n: 0, done: false, was: null, now: null })), more: found.more, loose: found.loose, status: 'open', say: r.say, swapped: false });
          // AI báo đây là bản sửa lại của yêu cầu liền trước còn đang chờ: cất thẻ cũ đi cho khỏi lẫn.
          const old = chat[at];
          if (r.replace && old && old.kind === 'change' && old.status === 'open') { old.status = 'dropped'; old.swapped = true; if (form.isConnected) redraw(at); }
        } else if (r.kind === 'save') {
          // Đề xuất tiết kiệm: mọi việc được tích sẵn, sổ chỉ đổi khi bạn bấm Lưu.
          Object.assign(m, { items: r.items.map(x => Object.assign({ on: true, done: false }, x)), dropped: r.dropped, status: 'open', say: r.say, swapped: false });
          // AI báo đây là bản sửa lại của đề xuất tiết kiệm liền trước còn đang chờ: cất thẻ cũ đi, kẻo lưu cả hai.
          const old = chat[at];
          if (r.replace && old && old.kind === 'save' && old.status === 'open') { old.status = 'dropped'; old.swapped = true; if (form.isConnected) redraw(at); }
        } else if (r.kind === 'whatif') m.whatif = r.whatif;
        else if (r.kind === 'lookup') m.query = r.query;
        else { m.say = r.say; if (r.offer) m.offer = r.offer; }
        return m;
      });
    }
    // Ô gõ tự cao lên theo số dòng, tối đa khoảng 5 dòng rồi mới cuộn.
    const grow = () => { f.q.style.height = 'auto'; const h = f.q.scrollHeight; f.q.style.height = h ? Math.min(h, 132) + 'px' : ''; };
    function send() {
      const text = f.q.value.trim();
      if (aiJob) return;
      if (picking) { err.textContent = 'Ảnh đang được chuẩn bị, chờ một chút rồi gửi.'; return; }
      // Đang giữ ảnh thì nút gửi là gửi ảnh, kèm câu đang gõ nếu có.
      if (held.length) { sendPics(); return; }
      if (!text) { err.textContent = 'Gõ một khoản thu, chi hoặc một câu hỏi.'; f.q.focus(); return; }
      f.q.value = ''; grow();
      push({ role: 'user', text, pics: 0, at: Date.now() });
      reply();
    }

    function again(i) {
      if (aiJob || i !== chat.length - 1 || chat[i].kind !== 'error' || !canRetry(i)) return;
      chat.pop(); store();
      const old = node(i);
      if (old) old.remove();
      reply();
    }

    /* ----- Lưu đề xuất vào sổ. Trợ lý vẫn mở để hỏi tiếp, nên báo kết quả ngay trong thẻ. ----- */
    // ids: mã các khoản chi vừa ghi. inIds: mã các khoản thu vừa ghi. dates: ngày của tất cả, để chuyển sang xem tháng mới nhất trong đó.
    function saved(i, ids, dates, inIds) {
      const m = chat[i];
      ym = C.monthOf(dates.sort().pop());
      m.ids = ids; m.inIds = inIds; m.status = 'saved'; m.unsaved = !commit('');
      store(); redraw(i);
    }
    // Ghi một dòng đề xuất thành một khoản chi trong sổ, trả về mã của nó. Nguồn trả sau thì tạo luôn khoản nợ với số kỳ đã chọn.
    function addExpense(p) {
      const src = srcById(p.src), e = { id: uid('e'), date: p.date, note: p.note, cat: catById(p.cat).id, src: src.id, amount: p.amount, need: p.need };
      if (src.later) {
        const n = tenorOf(p), debt = makeDebt(src, e, uid('d'), n, C.firstDue(src, p.date).month, C.rateOf(src.fees, n));
        state.debts.push(debt); e.debtId = debt.id;
      }
      state.expenses.push(e);
      return e.id;
    }
    // Ghi một dòng tiền vào thành một khoản thu ghi theo ngày, trả về mã của nó. Khoản thu nằm ở tháng của ngày nhận và cộng vào thu nhập tháng đó.
    function addIncome(p) {
      const id = uid('i');
      C.putIncome(state, { id, name: p.note || 'Khoản thu', amount: p.amount, date: p.date });
      return id;
    }
    function saveProps(i) {
      const m = chat[i], list = m.items.filter(p => p.on), ins = (m.ins || []).filter(p => p.on);
      if (m.status !== 'open' || !(list.length + ins.length)) return;
      saved(i, list.map(p => addExpense(p)), list.concat(ins).map(p => p.date), ins.map(p => addIncome(p)));
    }
    // Lưu thẻ quét thông báo: ghi các dòng đã chọn, rồi nhớ là các thông báo này đã xử lý và các khoản này sinh ra từ thông báo.
    function saveNotes(i) {
      const m = chat[i], on = m.rows.filter(x => x.on), list = on.filter(x => x.flow !== 'in'), ins = on.filter(x => x.flow === 'in');
      if (m.status !== 'open' || !on.length) return;
      const made = list.map(x => addExpense(x)), inIds = ins.map(x => addIncome(x));
      A.markNotes(m.noteIds, made.concat(inIds));
      saved(i, made, on.map(x => x.date), inIds);
    }
    function saveScan(i) {
      const m = chat[i], on = m.rows.filter(x => x.on), list = on.filter(x => x.flow !== 'in'), ins = on.filter(x => x.flow === 'in'), pool = cashOf(), src = pool.find(s => s.id === m.src) || pool[0];
      if (m.status !== 'open' || !on.length) return;
      saved(i, list.map(x => {
        const e = { id: uid('e'), date: x.date, note: x.note, cat: catById(x.cat).id, src: src.id, amount: x.amount, need: x.need };
        state.expenses.push(e);
        return e.id;
      }), on.map(x => x.date), ins.map(x => addIncome(x)));
    }
    /* ----- Đổi tên một dòng ngay trên thẻ đọc ảnh hoặc thẻ quét thông báo, trước khi lưu -----
       Bấm nút bút thì ô gõ hiện ngay dưới dòng đó. Gõ tới đâu, tên trên dòng đổi tới đó; gõ trống thì giữ tên cũ.
       Ở đây không vẽ lại cả thẻ: vẽ lại đúng lúc ngón tay đang bấm một nút khác của thẻ (ví dụ nút Lưu) sẽ làm hụt cú bấm đó. */
    function nameRow(t) {
      const box = t.closest('[data-m]'), m = box ? chat[Number(box.dataset.m)] : null;
      const x = m && m.status === 'open' && (m.kind === 'scan' || m.kind === 'notes') ? m.rows[Number(t.dataset.k)] : null;
      return x ? { x, row: t.closest('.prop') } : null;
    }
    function startRename(b) {
      const r = nameRow(b);
      if (!r) return;
      let box = $('.prop-name input', r.row);
      // Mỗi lúc chỉ mở một ô gõ. Ô đang mở ở dòng khác thì đóng lại; tên gõ ở đó đã được lưu từng chữ.
      $$('.prop-name', log).forEach(el => { if (!r.row.contains(el)) el.remove(); });
      if (!box) {
        b.parentElement.insertAdjacentHTML('afterend', `<div class="prop-name"><input type="text" data-k="${b.dataset.k}" data-f="note" data-was="${esc(r.x.note)}" value="${esc(r.x.note)}" maxlength="120" autocomplete="off" enterkeyhint="done" aria-label="Tên khoản" placeholder="Tên khoản"><button type="button" class="btn" data-x="rename-ok">Xong</button></div>`);
        box = $('.prop-name input', r.row);
      }
      box.focus(); box.setSelectionRange(0, box.value.length);
    }
    // Chép tên đang gõ vào dòng của thẻ và vào chữ đậm trên dòng, rồi lưu ngay: app có bị tắt giữa chừng thì tên vừa gõ vẫn còn.
    function typeName(t) {
      const r = nameRow(t);
      if (!r) return;
      r.x.note = A.rename(t.value, t.dataset.was);
      $('.check b', r.row).textContent = rowName(r.x);
      $('.rename', r.row).setAttribute('aria-label', 'Đổi tên: ' + rowName(r.x));
      store();
    }
    function endRename(t) {
      if (!t) return;
      typeName(t);
      const row = t.closest('.prop');
      t.closest('.prop-name').remove();
      // Máy có chuột và bàn phím: trả con trỏ bàn phím về nút bút. Màn cảm ứng thì thôi, kẻo nút bút hiện viền như đang được chọn.
      const pen = row && $('.rename', row);
      if (pen && matchMedia('(pointer: fine)').matches) pen.focus({ preventScroll: true });
    }
    /* ----- Sửa, xóa khoản đã ghi: chỉ chạy khi bạn bấm nút Sửa hoặc Xóa của thẻ ----- */
    // Sổ đổi thì các thẻ khác (tra sổ, thẻ đã ghi) cũng phải vẽ lại, vì chúng đọc thẳng từ sổ.
    const redrawAll = () => chat.forEach((_, k) => redraw(k));
    function applyChange(i) {
      const m = chat[i];
      if (!m || m.kind !== 'change' || m.status !== 'open') return;
      const before = JSON.stringify(state);
      let count = 0, last = '';
      m.rows.forEach(x => {
        if (!x.on) return;
        const v = changeOf(m, x); // tính lại theo sổ ngay lúc bấm, từng dòng một
        if (!v.ok) return;
        const was = snap(v.e, v.link ? v.link.count : 0);
        if (m.action === 'delete') { if (dropExpense(v.e)) return; x.now = null; }
        else {
          if (putExpense(v.e, v.next, v.n, v.start, v.rate)) return;
          x.now = snap(v.next, v.later ? v.n : 0);
          if (v.next.date > last) last = v.next.date;
        }
        x.done = true; x.was = was; count += 1;
      });
      if (!count) { redraw(i); return; }
      if (last) ym = C.monthOf(last);
      m.status = 'saved'; m.unsaved = !commit('');
      // Giữ lại sổ trước và sau lần đổi này để hoàn tác. Chỉ hoàn tác được khi sổ vẫn y như lúc vừa đổi xong.
      chatUndo = { m, before, after: JSON.stringify(state) };
      store(); redrawAll();
    }
    function undoChange(i) {
      const m = chat[i], u = chatUndo;
      if (!m || !u || u.m !== m || m.status !== 'saved' || JSON.stringify(state) !== u.after) { if (m) redraw(i); return; }
      try { state = C.cleanState(JSON.parse(u.before)); } catch (e) { err.textContent = 'Không hoàn tác được: ' + e.message; return; }
      chatUndo = null;
      if (m.kind === 'save') m.items.forEach(x => { x.done = false; delete x.res; });
      else m.rows.forEach(x => { x.done = false; x.was = null; x.now = null; });
      m.status = 'open'; m.unsaved = false;
      err.textContent = commit('') ? '' : 'Đã hoàn tác, nhưng chưa lưu được vào máy. Hãy tải file sao lưu trong Cài đặt.';
      store(); redrawAll();
    }
    /* ----- Tiết kiệm: số tiết kiệm của tháng và quỹ chỉ đổi khi bạn bấm Lưu trên thẻ ----- */
    function applySave(i) {
      const m = chat[i];
      if (!m || m.kind !== 'save' || m.status !== 'open') return;
      // Chạy đúng hàm đã dùng để tính phần xem trước, lần này trên sổ thật. Việc nào không làm được thì sổ không đổi ở việc đó.
      const before = JSON.stringify(state), res = A.runSaves(state, m.items, today(), () => uid('g'));
      let count = 0, month = '';
      m.items.forEach((x, k) => {
        const r = res[k];
        if (!r.ok) return;
        x.done = true; count += 1;
        x.res = Object.assign({ before: r.before, after: r.after, name: r.name || '' }, x.ym && !r.bare ? { left0: r.left0, left1: r.left1 } : {}, r.target ? { target: r.target } : {});
        if (x.ym) month = x.ym;
      });
      if (!count) { redraw(i); return; }
      // Trang phía sau chuyển sang tháng vừa đổi, để đóng màn chat là thấy ngay con số mới.
      if (month) ym = month;
      m.status = 'saved'; m.unsaved = !commit('');
      chatUndo = { m, before, after: JSON.stringify(state) };
      store(); redrawAll();
    }
    // Bấm "Ghi khoản mua này" ở thẻ tính thử: thêm một đề xuất mới bên dưới, không cần hỏi lại AI.
    function take(i, srcId, n) {
      const w = chat[i].whatif, src = state.srcs.find(s => s.id === srcId);
      if (aiJob || !w || !src) return;
      push({ role: 'user', text: `Ghi khoản mua này: ${w.note || 'món đồ'}, ${n} kỳ, ${src.name}`, pics: 0, at: Date.now() });
      push({ role: 'ai', kind: 'expenses', at: Date.now(), cost: 0, model: '', sent: [], items: [{ note: w.note, amount: w.amount, date: today(), cat: A.fallbackCat(state).id, src: src.id, need: 'muon', periods: n, n, flags: ['cat'], on: true }], ins: [], status: 'open', ids: [], inIds: [], dropped: 0, say: '', swapped: false });
    }

    /* ----- Ảnh: chọn ảnh, xem lại rồi mới gửi ----- */
    function unpick() { heldUrls.forEach(u => URL.revokeObjectURL(u)); aiUrls = aiUrls.filter(u => !heldUrls.includes(u)); held = []; heldUrls = []; pre.innerHTML = ''; f.q.placeholder = ASK_HINT; }
    async function pick(files) {
      const list = files.slice(0, A.MAX_IMAGES), mine = ++pickNo;
      if (!list.length || aiJob) return;
      unpick();
      err.textContent = files.length > A.MAX_IMAGES ? `Mỗi lần tối đa ${A.MAX_IMAGES} ảnh, app lấy ${A.MAX_IMAGES} ảnh đầu.` : '';
      pre.innerHTML = '<div class="ai-wait"><i class="spin" aria-hidden="true"></i><span>Đang chuẩn bị ảnh…</span></div>';
      picking = true;
      try {
        const ready = [];
        for (const file of list) ready.push(await A.shrink(file));
        if (mine !== pickNo || !form.isConnected) return; // đã chọn lại ảnh khác, hoặc đã đóng Trợ lý
        picking = false;
        held = ready; heldUrls = list.map(file => URL.createObjectURL(file)); aiUrls.push(...heldUrls);
        f.q.placeholder = PIC_HINT;
        pre.innerHTML = `<div class="chat-pics"><div class="ai-pics">${heldUrls.map((u, k) => `<img src="${u}" alt="Ảnh ${k + 1}">`).join('')}</div>
          <p class="dim small">Cả tấm ảnh sẽ được gửi cho AI, gồm mọi thứ nhìn thấy trong ảnh như số dư, số tài khoản, tên người. Muốn hỏi về ảnh thì gõ câu hỏi vào ô bên dưới rồi gửi.${held.some(p => p.small) ? ' Có ảnh rất dài nên bị thu nhỏ nhiều, chữ có thể khó đọc. Nên chụp từng màn hình.' : ''}</p>
          <div class="actions pair"><button type="button" class="btn" data-x="unpick">Bỏ</button><button type="button" class="btn primary" data-x="scan">Gửi ${held.length} ảnh</button></div></div>`;
        toEnd(); // khung xem trước làm phần tin nhắn thấp đi, cuộn lại để vẫn thấy tin mới nhất
      } catch (e) { if (mine === pickNo) { picking = false; pre.innerHTML = ''; err.textContent = aiSay(e); } }
    }
    function sendPics() {
      if (!held.length || aiJob) return;
      const text = f.q.value.trim();
      sentPics = held;
      unpick();
      f.q.value = ''; grow(); err.textContent = '';
      push({ role: 'user', text, pics: sentPics.length, at: Date.now() });
      reply();
    }


    /* ----- Quét thông báo ngân hàng -----
       Web app không đọc được thông báo của iPhone. Một Phím tắt trên iPhone chép thông báo của app ngân hàng vào một file văn bản;
       ở đây bạn chọn file đó, app tách ra từng thông báo (ai.js, parseNotes) và chỉ gửi những cái chưa xử lý. */
    // Khung nhắn tạm trong màn chat (hướng dẫn, báo không có gì mới). Nó không nằm trong cuộc trò chuyện và không được lưu.
    function tip(html) {
      $$('.chat-hello, .ask-new, .tip', log).forEach(x => x.remove());
      log.insertAdjacentHTML('beforeend', `<div class="msg bot tip new"><div class="box">${html}</div></div>`);
      const el = log.lastElementChild;
      if (el.offsetHeight > log.clientHeight - 24) log.scrollTop = el.offsetTop - 12; else toEnd();
    }
    function closeTip() { $$('.tip', log).forEach(x => x.remove()); if (!chat.length) draw(); }
    const guideLink = '<button type="button" class="link" data-x="notes-guide">Xem hướng dẫn cài Phím tắt</button>';
    // Các bước lấy từ ai.js (NOTES_STEPS), cùng một nguồn với điều AI được dặn. Chữ nằm giữa hai dấu ` là thứ phải gõ đúng từng ký tự.
    const stepHTML = s => esc(s).split('`').map((part, k) => (k % 2 ? `<code>${part}</code>` : part)).join('');
    function guide() {
      tip(`<p><b>Quét thông báo ngân hàng</b></p>
        <p>App web không tự đọc được thông báo của iPhone, kể cả khi bạn kéo Trung tâm thông báo xuống. Bạn tạo một phím tắt để iPhone tự chép thông báo của app ngân hàng vào một file (cần iOS 27 trở lên). Sau đó mỗi lần bấm Quét thông báo, bạn chỉ việc chọn file đó.</p>
        <p><b>Làm một lần trên iPhone</b></p>
        <ol class="steps">${A.NOTES_STEPS.map(s => `<li>${stepHTML(s)}</li>`).join('')}</ol>
        <p class="dim small">Các bước này viết theo tài liệu của Apple cho iOS 27 và chưa được thử trên máy thật, nên tên nút trên máy bạn có thể khác. Kẹt ở bước nào, bạn chụp màn hình rồi bấm Gửi ảnh: Trợ lý nhìn ảnh và chỉ bước kế tiếp.</p>
        <p class="dim small">Chưa cài cũng dùng được: kéo Trung tâm thông báo xuống, chụp màn hình các thông báo của ngân hàng rồi bấm Gửi ảnh.</p>
        <p class="dim small">Mỗi lần quét, chữ của các thông báo mới được gửi tới Anthropic để đọc, gồm số tiền, số dư và tên người chuyển hoặc nhận nếu thông báo có ghi. App chỉ đề xuất, bạn bấm Lưu thì mới ghi vào sổ.</p>
        <div class="actions pair"><button type="button" class="btn" data-x="tip-no">Đóng</button><button type="button" class="btn primary" data-x="notes-pick">Chọn file thông báo</button></div>
        <button type="button" class="link" data-x="notes-help">Nhờ Trợ lý chỉ từng bước</button>`);
    }
    // Nhờ Trợ lý dẫn từng bước: gửi luôn một câu hỏi soạn sẵn.
    function askGuide() {
      if (aiJob) return;
      closeTip();
      push({ role: 'user', text: 'Hướng dẫn mình cài Quét thông báo trên iPhone, từng bước một.', pics: 0, at: Date.now() });
      reply();
    }

    // Gửi một đợt thông báo cho AI đọc. again: đọc lại những cái đã xử lý (khi đó không có phần "còn lại").
    function scanNotes(list, again) {
      if (aiJob || !list.length) return;
      sentNotes = list.slice(0, A.NOTES_MAX); leftNotes = again ? [] : list.slice(A.NOTES_MAX); noteAgain = again;
      push({ role: 'user', text: '', pics: 0, notes: sentNotes.length, at: Date.now() });
      reply();
    }
    // Đã có danh sách thông báo của file: gửi những cái mới, hoặc báo là không có gì mới.
    function offerNotes() {
      A.markNotes([], [], true); // đã đọc được file, lần sau bấm nút là mở thẳng chỗ chọn file
      const all = fileNotes, fresh = A.freshNotes(all, A.loadNotes().seen);
      if (fresh.length) { scanNotes(fresh, false); return; }
      tip(`<p>File có ${all.length} thông báo, không có cái nào mới. Giao dịch vừa xong mà chưa thấy thì chờ vài giây cho iCloud cập nhật file rồi quét lại.</p>
        <div class="actions pair"><button type="button" class="btn" data-x="tip-no">Đóng</button><button type="button" class="btn" data-x="notes-again">Đọc lại ${Math.min(all.length, A.NOTES_MAX)} cái gần nhất</button></div>${guideLink}`);
    }
    async function readNotes(file) {
      if (!file || aiJob) return;
      err.textContent = '';
      const big = file.size > A.FILE_MAX;
      let text = '';
      try { text = await (big ? file.slice(file.size - A.FILE_MAX) : file).text(); } catch (e) { err.textContent = 'Không đọc được file này. Hãy chọn file văn bản do Phím tắt ghi.'; return; }
      if (!form.isConnected || aiJob) return;
      if (big) text = text.slice(text.indexOf('\n') + 1); // file quá dài chỉ đọc phần cuối, bỏ dòng đầu vì có thể bị cắt dở
      fileNotes = A.parseNotes(text, today());
      if (!fileNotes.length) { tip(`<p>File này chưa có thông báo nào. Nếu Phím tắt vừa cài xong thì chờ tới giao dịch kế tiếp rồi quét lại.</p><div class="actions"><button type="button" class="btn" data-x="tip-no">Đóng</button></div>${guideLink}`); return; }
      if (text.includes('@@')) { offerNotes(); return; }
      // File không có dấu @@ của Phím tắt: có thể bạn chọn nhầm file. Cho xem dòng đầu rồi mới gửi.
      tip(`<p>File này không có dấu <code>@@</code> mà Phím tắt ghi ở đầu mỗi thông báo, nên app chưa gửi gì đi. App đếm được ${fileNotes.length} dòng, dòng đầu là:</p><blockquote class="raw">${esc(fileNotes[0].text.slice(0, 160))}</blockquote>
        <p class="dim small">Nếu đúng là file thông báo thì bấm Vẫn đọc. Khi đó mỗi dòng được coi là một thông báo và được gửi tới Anthropic.</p>
        <div class="actions pair"><button type="button" class="btn" data-x="tip-no">Đóng</button><button type="button" class="btn" data-x="notes-raw">Vẫn đọc</button></div>${guideLink}`);
    }

    /* ----- Xóa cuộc trò chuyện: hỏi lại ngay trong màn chat rồi mới xóa ----- */
    function askNew() {
      if (aiJob || !chat.length || $('.ask-new', log)) return;
      const open = chat.some(m => m.status === 'open' && (m.kind === 'expenses' || m.kind === 'save' || ((m.kind === 'scan' || m.kind === 'notes' || m.kind === 'change') && m.rows.length)));
      // Còn hoàn tác được lần sửa, xóa vừa rồi thì nói trước: xóa cuộc trò chuyện là hết đường hoàn tác.
      const undo = Boolean(chatUndo) && JSON.stringify(state) === chatUndo.after;
      log.insertAdjacentHTML('beforeend', `<div class="msg bot ask-new new"><div class="box"><p>Xóa cuộc trò chuyện này? Các tin nhắn ở đây sẽ bị xóa khỏi máy và không lấy lại được. Sổ chi tiêu không đổi.${open ? ' Đề xuất chưa lưu cũng sẽ mất.' : ''}${undo ? ' Thay đổi vừa rồi trong sổ sẽ không hoàn tác được nữa.' : ''}</p><div class="actions pair"><button type="button" class="btn" data-x="new-no">Giữ lại</button><button type="button" class="btn primary warn" data-x="new-yes">Xóa cuộc trò chuyện</button></div></div></div>`);
      toEnd();
    }
    function startNew() {
      if (aiJob) return;
      chat.length = 0; A.clearChat(); chatUndo = null; sentPics = []; fileNotes = []; sentNotes = []; leftNotes = [];
      draw();
      if (matchMedia('(pointer: fine)').matches) f.q.focus();
    }

    /* ----- Sự kiện ----- */
    form.addEventListener('submit', ev => { ev.preventDefault(); send(); });
    // Máy tính: Enter để gửi, Shift+Enter để xuống dòng. Điện thoại: Enter vẫn là xuống dòng.
    f.q.addEventListener('keydown', ev => { if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing && matchMedia('(pointer: fine)').matches) { ev.preventDefault(); send(); } });
    f.q.addEventListener('input', () => { grow(); err.textContent = ''; });
    f.pics.addEventListener('change', () => { const files = [...f.pics.files]; f.pics.value = ''; pick(files); });
    f.notes.addEventListener('change', () => { const file = f.notes.files[0]; f.notes.value = ''; readNotes(file); });
    // Đổi mô hình: một API key dùng được mọi mô hình, nên chỉ cần ghi lại lựa chọn. Câu sau sẽ dùng mô hình mới.
    const showModel = () => { modelText.textContent = A.modelOf(f.model.value).short; };
    f.model.addEventListener('change', () => {
      err.textContent = A.saveCfg(Object.assign(A.loadCfg(), { model: f.model.value })) ? '' : 'Trình duyệt đang chặn lưu dữ liệu nên chưa đổi được mô hình.';
      showModel();
      if (page === 'settings') render();
    });
    form.addEventListener('click', ev => {
      const b = ev.target.closest('[data-x]');
      if (!b) return;
      const x = b.dataset.x, box = b.closest('[data-m]'), i = box ? Number(box.dataset.m) : -1, m = chat[i];
      if (x === 'ex') { f.q.value = b.textContent; grow(); f.q.focus(); }
      else if (x === 'stop') { if (aiJob) aiJob.abort(); }
      else if (x === 'pick') f.pics.click();
      else if (x === 'unpick') unpick();
      else if (x === 'scan') sendPics();
      else if (x === 'new') askNew();
      else if (x === 'new-no') b.closest('.ask-new').remove();
      else if (x === 'new-yes') startNew();
      // Quét thông báo: lần đầu thì hiện hướng dẫn cài Phím tắt, các lần sau mở thẳng chỗ chọn file.
      else if (x === 'notes') { if (!aiJob) { if (A.loadNotes().ready) f.notes.click(); else guide(); } }
      else if (x === 'notes-pick') f.notes.click();
      else if (x === 'notes-guide') guide();
      else if (x === 'notes-help') askGuide();
      else if (x === 'notes-raw') offerNotes();
      else if (x === 'notes-again') scanNotes(fileNotes.slice(-A.NOTES_MAX), true);
      else if (x === 'notes-more') scanNotes(A.freshNotes(leftNotes, A.loadNotes().seen), false);
      else if (x === 'tip-no') closeTip();
      else if (!m) return;
      else if (x === 'save') (m.kind === 'scan' ? saveScan : m.kind === 'notes' ? saveNotes : m.kind === 'save' ? applySave : saveProps)(i);
      else if (x === 'apply') applyChange(i);
      else if (x === 'undo') undoChange(i);
      else if (x === 'all') {
        if (m.kind !== 'change' || m.status !== 'open') return;
        m.rows.forEach(r => { if (changeOf(m, r).ok) r.on = true; });
        store(); redraw(i);
      }
      else if (x === 'drop' || x === 'reopen') {
        if (m.status === 'saved' || (m.kind === 'notes' && m.swapped)) return; // thẻ thông báo đã bị lần quét sau thay thì không mở lại
        // Bỏ một thẻ thông báo cũng là xử lý xong các thông báo đó: lần quét sau không hỏi lại.
        if (x === 'drop' && m.kind === 'notes') A.markNotes(m.noteIds);
        m.status = x === 'drop' ? 'dropped' : 'open'; m.swapped = false; store(); redraw(i);
      }
      else if (x === 'take') take(i, b.dataset.src, Number(b.dataset.n));
      else if (x === 'again') again(i);
      else if (x === 'rename') startRename(b);
      else if (x === 'rename-ok') endRename($('input', b.closest('.prop-name')));
    });
    // Tích chọn, đổi danh mục, nguồn tiền, số kỳ trong một thẻ đang mở.
    log.addEventListener('change', ev => {
      const t = ev.target, field = t.dataset.f, box = t.closest('[data-m]'), i = box ? Number(box.dataset.m) : -1, m = chat[i];
      // Ô đổi tên: tên được chép vào dòng và lưu ngay lúc gõ (typeName). Ở đây không vẽ lại thẻ, xem phần Đổi tên ở trên.
      if (field === 'note') { typeName(t); return; }
      if (!field || !m || m.status !== 'open') return;
      const k = Number(t.dataset.k), list = field === 'in' ? m.ins : m.kind === 'expenses' || m.kind === 'save' ? m.items : m.rows, p = list && list[k];
      if (field === 'scansrc') m.src = t.value;
      else if (!p) return;
      // Thẻ tiết kiệm: chọn lại tháng, hoặc chọn quỹ khi app chưa biết là quỹ nào.
      else if (field === 'ym') { if (!A.validMonth(t.value)) return; p.ym = t.value; p.flags = p.flags.filter(c => c !== 'month'); }
      else if (field === 'fund') { const g = state.goals.find(v => v.id === t.value); if (!g) return; p.fund = g.id; p.name = g.name; }
      else if (field === 'on' || field === 'in') p.on = t.checked; // 'in': ô tích của một khoản thu trong thẻ đề xuất
      else if (field === 'n') p.n = Number(t.value);
      else if (field === 'cat' || field === 'src') { p[field] = t.value; if (field === 'cat') p.flags = p.flags.filter(c => c !== 'cat'); }
      store(); redraw(i);
      const same = $(`[data-m="${i}"] [data-f="${field}"]${field === 'scansrc' ? '' : `[data-k="${k}"]`}`, log);
      if (same) same.focus({ preventScroll: true });
    });
    // Gõ trong ô đổi tên: tên trên dòng đổi theo từng chữ. Enter là xong, và không được gửi cả khung chat đi.
    log.addEventListener('input', ev => { if (ev.target.dataset.f === 'note') typeName(ev.target); });
    log.addEventListener('keydown', ev => {
      const t = ev.target;
      if (t.dataset.f !== 'note' || ev.isComposing) return;
      if (ev.key === 'Enter') { ev.preventDefault(); endRename(t); }
      // Esc: bỏ tên đang gõ, trả tên cũ, và không để phím này đóng luôn màn trò chuyện.
      else if (ev.key === 'Escape') { ev.preventDefault(); t.value = t.dataset.was; endRename(t); }
    });

    f.model.value = A.loadCfg().model; showModel();
    draw();
    if (dlg.open) dlg.close();
    dlg.showModal();
    toEnd();
    // Máy tính thì đặt con trỏ sẵn vào ô gõ. Điện thoại thì không, kẻo bàn phím bật lên che mất cuộc trò chuyện.
    if (matchMedia('(pointer: fine)').matches) f.q.focus();
  }

  // Form nhập key. Key chỉ nằm trong ô này và trong bộ nhớ của trình duyệt trên máy này.
  function aiSetup() {
    const cfg = A.loadCfg(), has = Boolean(cfg.key);
    const chip = (value, label, on) => `<label><input type="radio" name="model" value="${value}" ${on ? 'checked' : ''}><span>${esc(label)}</span></label>`;
    const form = open(`<h2>Trợ lý AI</h2>
      <p class="dim small" style="margin:0">Trợ lý dùng Claude của Anthropic qua API key của riêng bạn. Key chỉ lưu trên máy này, không nằm trong file sao lưu hay mã chuyển máy.</p>
      <label class="field"><span>API key${has ? `. Đang lưu key ${esc(A.keyTail(cfg.key))}` : ''}</span><input name="key" class="secret" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="${has ? 'Để trống nếu giữ key đang lưu' : 'Dán key bắt đầu bằng sk-ant-'}"></label>
      <fieldset class="field"><legend>Mô hình</legend><div class="chips tight">${A.MODELS.map(m => chip(m.id, m.short, m.id === cfg.model)).join('')}</div><p class="dim small" data-hint style="margin:6px 0 0"></p><p class="dim small" style="margin:4px 0 0">Một key dùng được mọi mô hình. Bạn đổi được bất cứ lúc nào, ngay trong màn trò chuyện.</p></fieldset>
      <div class="ai-bar"><button type="button" class="btn" data-x="test">Thử kết nối</button><small data-test role="status"></small></div>
      <details class="plain"><summary>App gửi gì cho AI?</summary><ul class="ai-list">
        <li><b>Ghi khoản chi, khoản thu bằng một câu:</b> câu bạn gõ, tên danh mục, tên nguồn tiền, tên các quỹ, ngày hôm nay, trang và tháng bạn đang mở. Việc dò xem khoản thu đã có trong sổ chưa làm ngay trên máy.</li>
        <li><b>Hỏi sổ:</b> thêm bảng số tổng của tháng này, và của tháng bạn đang mở nếu là tháng khác: thu nhập, để dành, đã tiêu, tổng theo danh mục, từng kỳ nợ phải trả trong tháng, tên và số còn lại của từng khoản nợ, từng quỹ. Kèm theo là kế hoạch của 7 tháng tính từ tháng này: thu nhập, để dành, nợ phải trả, phần để chi tiêu. AI cần số của tháng khác thì app gửi thêm bảng của tháng đó. Không gửi danh sách từng khoản chi hay từng khoản thu.</li>
        <li><b>Đặt tiết kiệm, góp quỹ bằng lời</b> (ví dụ tháng 2 để dành 2tr5, góp 500k vào quỹ Tết): AI nhận những thứ như khi ghi bằng một câu, rồi trả về việc cần làm: tháng nào, quỹ nào, bao nhiêu. Số trước và sau do app tính ngay trên máy. Sau khi bạn bấm Lưu, các con số đó nằm trong bản tóm tắt gửi kèm các câu sau.</li>
        <li><b>Hỏi theo điều kiện</b> (ví dụ tuần này cà phê hết bao nhiêu): AI nhận câu hỏi và bảng số tổng như trên, rồi trả về điều kiện lọc. App tự lọc và cộng trên máy.</li>
        <li><b>Sửa, xóa bằng lời</b> (ví dụ sửa khoản phở hôm qua thành 60k): AI nhận những thứ như khi ghi bằng một câu, rồi trả về điều kiện tìm và những gì cần đổi. App tự tìm khoản đó trong sổ ngay trên máy, không gửi danh sách khoản chi. Sau khi bạn bấm Sửa hoặc Xóa, tên, số tiền, ngày, danh mục và nguồn tiền của khoản vừa đổi nằm trong bản tóm tắt gửi kèm các câu sau.</li>
        <li><b>Trò chuyện nhiều lượt:</b> từ câu thứ hai, app gửi kèm bản tóm tắt tối đa ${A.MEMORY_TURNS} lượt gần nhất: câu bạn đã gõ và kết quả của nó (khoản đã đề xuất, điều kiện đã tra, tổng tiền tìm được, lời trợ lý đã trả lời). Nhờ vậy AI hiểu câu hỏi nối tiếp. Cuộc trò chuyện chỉ lưu trên máy này, không nằm trong file sao lưu. Bấm Xóa trong màn trò chuyện để xóa.</li>
        <li><b>Gửi ảnh:</b> cả tấm ảnh bạn chọn (đã thu nhỏ), câu bạn gõ kèm, trang và tháng bạn đang mở, và bản tóm tắt cuộc trò chuyện như trên. Ảnh có gì thì AI thấy nấy, kể cả số dư hay tên người, nên xem lại trước khi gửi. Ảnh không được lưu trên máy; app chỉ giữ một hai câu AI tả tấm ảnh để hiểu câu hỏi nối tiếp. Ảnh sao kê, hóa đơn thì việc so với sổ làm ngay trên máy.</li>
        <li><b>Hỏi cách làm:</b> mỗi câu hỏi kèm một đoạn tả các màn hình của app và các bước cài Quét thông báo. Đoạn này giống nhau với mọi người, không có dữ liệu của bạn.</li>
        <li><b>Quét thông báo:</b> chữ của các thông báo mới trong file bạn chọn, mỗi lần tối đa ${A.NOTES_MAX} cái, gồm số tiền, số dư và tên người chuyển hoặc nhận nếu thông báo có ghi. Việc so với sổ làm ngay trên máy. Chữ của thông báo nằm lại trong cuộc trò chuyện cho tới khi bạn bấm Xóa; ngoài ra app chỉ nhớ một dấu ngắn của mỗi thông báo đã xử lý để lần sau không hỏi lại.</li>
        <li><b>Nhận xét tháng:</b> bảng số tổng của tháng, không có tên khoản nợ hay tên quỹ.</li>
        <li>Dữ liệu đi thẳng từ máy này tới api.anthropic.com. Theo tài liệu của Anthropic (xem ngày 22/12/2026), dữ liệu gửi qua API không dùng để huấn luyện nếu bạn không cho phép và được xóa trong 30 ngày, trừ khi vi phạm chính sách sử dụng.</li>
      </ul></details>
      <details class="plain"><summary>Lấy API key ở đâu?</summary><ul class="ai-list">
        <li>Gói Max, Ultra, Team có kèm tín dụng API mỗi tháng. Nhận ở claude.ai, mục Settings, Billing, API credits (mở bằng trình duyệt).</li>
        <li>Mở platform.claude.com/keys/api-keys rồi bấm Create key. Ở mục Scope hãy chọn một workspace, đừng chọn Organization.</li>
        <li>Console chỉ hiện key một lần. Chép rồi dán ngay vào ô ở trên.</li>
        <li>Đừng gửi key cho ai và đừng dán key vào khung chat.</li>
      </ul></details>
      ${buttons('Lưu', has ? 'Xóa key' : '')}`, f => {
      const typed = f.elements.key.value.trim(), bad = typed || !has ? A.checkKey(typed) : '';
      if (bad) return bad;
      const next = Object.assign(A.loadCfg(), { model: f.elements.model.value });
      if (typed) { next.key = typed; next.noFallback = false; }
      if (!A.saveCfg(next)) return 'Trình duyệt đang chặn lưu dữ liệu nên chưa lưu được key.';
      render(); toast(typed ? 'Đã lưu key. Mở Trợ lý bằng nút ngôi sao.' : 'Đã lưu');
    });
    const status = $('[data-test]', form), hint = $('[data-hint]', form), testBtn = $('[data-x="test"]', form);
    const syncHint = () => { hint.textContent = A.modelOf(form.elements.model.value).hint; };
    form.addEventListener('change', syncHint); syncHint();
    // Thử bằng một câu mẫu, không gửi dữ liệu nào của sổ.
    testBtn.addEventListener('click', async () => {
      const typed = form.elements.key.value.trim(), bad = typed || !has ? A.checkKey(typed) : '';
      if (bad) { status.className = 'bad'; status.textContent = bad; return; }
      if (aiJob) return;
      const mine = aiJob = new AbortController();
      testBtn.disabled = true; status.className = ''; status.textContent = 'Đang thử, chờ vài giây…';
      try {
        const r = await A.test(typed || cfg.key, form.elements.model.value, mine.signal);
        status.className = r.ok ? 'good' : 'warmtext';
        status.textContent = r.ok ? `Kết nối tốt. AI đọc câu mẫu "cà phê 30k" ra đúng 30.000 đ. Lần thử tốn khoảng ${fmt(r.cost)} đ.` : 'Kết nối được, nhưng AI đọc câu mẫu chưa đúng. Vẫn dùng được, bạn nhớ xem kỹ đề xuất trước khi lưu.';
      } catch (e) {
        status.className = 'bad'; status.textContent = e.code === 'stopped' ? '' : aiSay(e);
      } finally {
        if (aiJob === mine) aiJob = null;
        testBtn.disabled = false;
      }
    });
    const del = $('[data-del]', form);
    if (del) del.addEventListener('click', () => {
      dlg.close();
      confirmBox('Xóa key khỏi máy này?', 'App sẽ quên key, xóa cuộc trò chuyện với Trợ lý và tắt Trợ lý AI trên máy này. Sổ chi tiêu không đổi. Key trong Claude Console vẫn còn hiệu lực, muốn hủy hẳn thì xóa nó ở đó.', 'Xóa key', () => { A.saveCfg(Object.assign(A.loadCfg(), { key: '' })); A.clearChat(); chat = null; render(); toast('Đã xóa key khỏi máy này'); });
    });
  }

  // Nhận xét tháng đang xem. Lưu lại cùng chỗ với key (không vào file sao lưu), giữ tối đa 24 tháng.
  async function aiReview() {
    if (reviewBusy) return;
    const month = ym;
    reviewBusy = month; reviewErr = null; render();
    try {
      const r = await A.review(state, month, today()), cfg = A.loadCfg();
      cfg.reviews[month] = { at: Date.now(), points: r.points };
      Object.keys(cfg.reviews).sort().slice(0, -24).forEach(k => delete cfg.reviews[k]);
      if (!A.saveCfg(cfg)) throw new Error('trình duyệt đang chặn lưu dữ liệu');
      toast(`Đã viết nhận xét, tốn khoảng ${fmt(r.cost)} đ`);
    } catch (e) { reviewErr = { ym: month, text: aiSay(e) }; } finally {
      reviewBusy = '';
      if (page === 'home') render(); // đang ở trang khác thì không vẽ lại, kẻo làm mất chỗ đang gõ
    }
  }

  /* ---------- Sao lưu ---------- */
  async function download(name, text, type) {
    // iPhone: app ngoài màn hình chính không tải file kiểu thường được, nên mở bảng chia sẻ để lưu vào Tệp.
    const file = new File([text], name, { type });
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  function csv() {
    // Ô bắt đầu bằng = + - @ có thể bị Excel hiểu là công thức, nên thêm dấu nháy phía trước.
    const cell = v => { let s = String(v); if (/^[=+\-@\t]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    const name = (list, id) => (list.find(x => x.id === id) || { name: '' }).name;
    const rows = [['Ngày', 'Nội dung', 'Danh mục', 'Số tiền', 'Nguồn tiền', 'Cần/Muốn']].concat(
      [...state.expenses].sort((a, b) => a.date.localeCompare(b.date)).map(e => [e.date, e.note, name(state.cats, e.cat), e.amount, name(state.srcs, e.src), e.need === 'muon' ? 'Muốn' : 'Cần']));
    download(`so-chi-tieu-${today()}.csv`, '﻿' + rows.map(r => r.map(cell).join(',')).join('\r\n'), 'text/csv');
  }
  function restore(text) {
    let next;
    try { next = C.cleanState(JSON.parse(text)); } catch (e) { toast(e instanceof SyntaxError ? 'File này không phải file sao lưu.' : e.message); return; }
    confirmBox('Khôi phục từ file?', `File có ${next.expenses.length} khoản chi, ${next.debts.length} khoản nợ, ${Object.keys(next.months).length} tháng kế hoạch. Dữ liệu đang có trên máy (${state.expenses.length} khoản chi) sẽ bị thay thế.`, 'Khôi phục', () => { state = next; C.addBillingRules(state); C.addFees(state); C.fixSeasy(state); ym = C.monthOf(today()); startNote = ''; commit('Đã khôi phục'); });
  }

  /* ---------- Sự kiện ---------- */
  const acts = {
    'add-expense': () => expenseForm(),
    'edit-expense': d => expenseForm(d.id),
    month: d => { ym = C.addMonths(ym, Number(d.n)); render(); enter(); },
    'edit-plan': planForm,
    // Chép phần nhập tay của tháng trước; khoản thu ghi theo ngày của tháng này vẫn giữ (calc.js, copyPlan).
    'copy-plan': () => { const from = prevPlan(); if (from && C.copyPlan(state, from, ym)) commit('Đã chép kế hoạch, hãy xem lại số'); },
    'add-income': () => incomeForm(),
    'edit-income': d => incomeForm(d.id),
    'income-all': () => { incomeOpen = incomeOpen === ym ? '' : ym; render(); },
    'edit-debt': d => debtForm(d.id),
    cat: d => catDetail(d.id),
    'list-view': d => { lst.view = d.v; render(); },
    'list-cat': d => { lst.cat = d.id; render(); },
    'cal-day': d => {
      // Chạm lần đầu chọn một ngày, chạm lần hai thành khoảng, chạm lần ba bắt đầu lại.
      if (!lst.from || lst.to) setRange(d.d, ''); else if (d.d === lst.from) setRange('', ''); else setRange(lst.from, d.d);
      const b = $(`[data-act="cal-day"][data-d="${d.d}"]`); if (b) b.focus({ preventScroll: true });
    },
    range: d => setRange(d.a, d.b),
    'range-clear': () => setRange('', ''),
    'money-tab': d => { moneyTab = d.v; render(); },
    'edit-goal': d => goalForm(d.id),
    'put-goal': d => putForm(d.id),
    'edit-saving': savingForm,
    'open-goals': () => { moneyTab = 'goals'; go('debts'); },
    'edit-recur': d => recurForm(d.id),
    'recur-add': d => {
      const hit = C.recursDue(state, today()).find(x => x.recur.id === d.id);
      if (!hit) return;
      const x = hit.recur;
      state.expenses.push({ id: uid('e'), date: hit.date, note: x.name, cat: x.cat, src: x.src, amount: x.amount, need: x.need });
      x.done = C.monthOf(today()); commit('Đã ghi ' + x.name);
    },
    'recur-skip': d => { const x = state.recurs.find(y => y.id === d.id); x.done = C.monthOf(today()); commit('Tháng này bỏ qua ' + x.name); },

    'edit-cat': d => simpleForm('cat', d.id),
    'edit-src': d => simpleForm('src', d.id),
    export: () => download(`so-chi-tieu-${today()}.json`, JSON.stringify(state, null, 1), 'application/json'),
    send: sendForm,
    receive: receiveForm,
    'this-month': () => { ym = C.monthOf(today()); render(); enter(); },
    'pay-late': () => {
      const auto = C.autoDebtIds(state), items = state.debts.filter(d => !auto.has(d.id)).flatMap(d => d.items.filter(i => C.isOverdue(d, i, today())));
      confirmBox('Đã trả hết khoản quá hạn?', `${items.length} kỳ, tổng ${fmt(C.sum(items.map(i => i.amount)))} đ, sẽ được đánh dấu đã trả.`, 'Đã trả', () => { items.forEach(i => C.setPaid(i, true, Date.now())); commit('Đã đánh dấu'); });
    },
    csv,
    assistant,
    'ai-setup': aiSetup,
    'ai-review': aiReview,
    wipe: () => confirmBox('Xóa tất cả?', 'Mọi khoản chi, khoản nợ và kế hoạch trên máy này sẽ mất, không lấy lại được nếu chưa có file sao lưu.' + (A.loadCfg().key || A.loadChat().length ? ' API key và cuộc trò chuyện với Trợ lý AI cũng bị xóa khỏi máy này.' : ''), 'Xóa tất cả', () => {
      try { [KEY, OLD, BROKEN].forEach(k => localStorage.removeItem(k)); } catch (e) { /* bị chặn */ }
      A.clearCfg(); A.clearChat(); A.clearNotes(); chat = null;
      state = C.defaults(); ym = C.monthOf(today()); startNote = ''; render(); toast('Đã xóa');
    })
  };
  document.addEventListener('click', ev => {
    const b = ev.target.closest('[data-go],[data-act],[data-close]');
    if (!b) return;
    if ('close' in b.dataset) dlg.close();
    else if (b.dataset.go) go(b.dataset.go);
    else if (acts[b.dataset.act]) {
      const fromChat = Boolean(b.closest('form.chat'));
      acts[b.dataset.act](b.dataset);
      // Từ màn trò chuyện mở sang hộp khác (sửa một khoản, cài đặt): ghi nhớ để lúc hộp đó đóng thì quay lại cuộc trò chuyện.
      if (fromChat && dlg.open && !$('form.chat', dlg)) backToChat = true;
    }
  });
  view.addEventListener('input', ev => { if (ev.target.id === 'q') { lst.q = ev.target.value; $('#results').innerHTML = listResults(); } });
  document.addEventListener('change', ev => {
    if (ev.target.id === 'from') setRange(ev.target.value, lst.to);
    if (ev.target.id === 'to') setRange(lst.from || ev.target.value, ev.target.value);
    if (ev.target.dataset.act === 'bill') {
      const key = ev.target.dataset.key, b = C.bills(state).find(x => x.key === key), on = ev.target.checked;
      b.refs.forEach(i => C.setPaid(i, on, Date.now())); commit(on ? 'Đã trả ' + fmt(b.total) + ' đ' : '');
      const box = $$('[data-act="bill"]').find(x => x.dataset.key === key); if (box) box.focus();
    }
    if (ev.target.dataset.act === 'paid') {
      const d = state.debts.find(x => x.id === ev.target.dataset.id), n = Number(ev.target.dataset.n);
      const was = Boolean(d.doneAt); C.setPaid(d.items[n], ev.target.checked, Date.now()); commit(was ? 'Đã đưa về Khoản nợ' : '');
      const box = $(`[data-act="paid"][data-id="${d.id}"][data-n="${n}"]`); if (box) box.focus();
    }
    if (ev.target.id === 'file' && ev.target.files[0]) { ev.target.files[0].text().then(unpackData).then(restore, e => toast(e.message)); ev.target.value = ''; }
  });
  // Hai tab cùng mở: lấy bản vừa lưu ở tab kia, tránh đè mất.
  window.addEventListener('storage', ev => { if (ev.key === KEY && ev.newValue) { try { state = C.cleanState(JSON.parse(ev.newValue)); if (dlg.open) dlg.close(); render(); } catch (e) { /* bỏ qua */ } } });
  view.addEventListener('toggle', ev => { const id = ev.target.dataset && ev.target.dataset.debt; if (id) openDebts[ev.target.open ? 'add' : 'delete'](id); }, true);
  let seenDay = today();
  // Dọn khoản đã trả quá 1 ngày khi mở lại app, và định kỳ nếu app mở lâu.
  const tidy = () => { if (C.settle(state, Date.now()).changed) { save(); render(); } };
  setInterval(tidy, 600000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tidy(); if (!document.hidden && today() !== seenDay) { if (ym === C.monthOf(seenDay)) ym = C.monthOf(today()); seenDay = today(); render(); } });

  state = load();
  const upgraded = [C.addBillingRules(state), C.addFees(state), C.fixSeasy(state), C.settle(state, Date.now()).changed].some(Boolean);
  if (upgraded && !startNote) save();
  ym = C.monthOf(today());
  render();
  enter();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
