(function () {
  'use strict';
  const C = Calc;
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
  function go(p) { page = p; render(); window.scrollTo(0, 0); view.focus({ preventScroll: true }); }
  function render() {
    const monthly = page === 'home' || page === 'list' || page === 'plan';
    $('#title').textContent = titles[page];
    $('#title').classList.toggle('sr', monthly);
    $('#month').hidden = !monthly;
    $('#month .now').textContent = monthName(ym);
    $$('[data-go]').forEach(b => b.dataset.go === page ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
    const empty = !state.expenses.length && !state.debts.length && !state.goals.length && !Object.keys(state.months).length;
    view.innerHTML = (empty && page === 'home' ? '<section class="card"><h2>Đã có dữ liệu ở máy khác?</h2><p class="dim small" style="margin:0 0 12px">Dán mã hoặc chọn file sao lưu để chuyển sang máy này.</p><button class="btn primary wide" data-act="receive">Nhận dữ liệu</button></section>' : '') + (startNote ? `<p class="note">${esc(startNote)}</p>` : '') + pages[page]();
    $$('[data-part]', view).forEach(x => { x.indeterminate = true; });
  }
  const bar = (ratio, label, limit) => `<div class="bar ${ratio > 1 ? 'warn' : limit && ratio >= 0.8 ? 'near' : ''}" role="img" aria-label="${esc(label)}"><i style="width:${Math.max(0, Math.min(100, ratio * 100))}%"></i></div>`;
  const prevPlan = () => Object.keys(state.months).filter(k => k < ym).sort().pop();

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
    return `<button class="item" data-act="edit-expense" data-id="${e.id}">${icon(cat)}<span class="grow"><b>${esc(e.note || cat.name)}</b><span class="meta">${withDate ? esc(dateName(e.date)) + ' · ' : ''}${esc(cat.name)} · ${esc(src.name)}${e.need === 'muon' ? ' · Muốn' : ''}</span></span>${vnd(e.amount)}</button>`;
  }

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
    if (!state.goals.length) return `<div class="card empty"><p>Để dành dần cho khoản lớn biết trước: Tết, sửa xe, điện thoại.</p><button class="btn primary" data-act="edit-goal">Tạo quỹ đầu tiên</button></div>`;
    const month = C.monthOf(today()), infos = state.goals.map(g => ({ g, x: C.goalInfo(g, month) }));
    const plan = state.months[month], put = C.sum(infos.map(i => i.x.thisMonth));
    return add + `<section class="card"><p class="dim small" style="margin:0">Đã để dành</p><p class="figure num">${fmt(C.sum(infos.map(i => i.x.saved)))} đ</p><p class="dim small" style="margin:0">Tháng này đã góp ${fmt(put)} đ${plan && plan.saving ? `, kế hoạch tiết kiệm ${fmt(plan.saving)} đ` : ''}</p></section>` +
      infos.map(({ g, x }) => `<section class="card goal"><div class="head"><h2>${esc(g.name)}</h2><b class="num ${x.left ? '' : 'good'}">${x.left ? Math.floor(x.saved / g.target * 100) + '%' : 'Đủ rồi'}</b></div>
        ${bar(Math.min(1, x.saved / g.target), `${g.name}: ${fmt(x.saved)} trên ${fmt(g.target)} đồng`)}<p class="dim small" style="margin:8px 0 12px">${fmt(x.saved)} / ${fmt(g.target)} đ${x.left && g.deadline ? (x.months ? `<br>Góp ${fmt(x.perMonth)} đ mỗi tháng để kịp ${monthName(g.deadline).toLowerCase()}` : `<br><span class="bad">Đã qua hạn ${monthName(g.deadline).toLowerCase()}</span>`) : ''}</p>
        <div class="actions"><button class="btn primary" data-act="put-goal" data-id="${g.id}">Góp hoặc rút</button><button class="btn" data-act="edit-goal" data-id="${g.id}">Sửa</button></div></section>`).join('');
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

  /* ---------- Các trang ---------- */
  const pages = {
    home() {
      const s = C.summary(state, ym, today());
      const over = s.hasPlan && (s.shortage > 0 || s.left < 0 || (s.isCurrent && s.leftToday < 0));
      let label, value = null, sub = '', act = '';
      if (!s.hasPlan) {
        label = 'Chưa có kế hoạch';
        sub = 'Nhập lương và số muốn tiết kiệm để biết mỗi ngày được tiêu bao nhiêu.';
        act = '<button class="btn primary" data-go="plan">Lập kế hoạch</button>';
      } else if (s.shortage) {
        label = 'kế hoạch thiếu'; value = s.shortage;
        sub = `Trả nợ xong để dành được tối đa ${fmt(s.maxSaving)} đ, kế hoạch đang là ${fmt(s.saving)} đ.`;
        act = '<button class="btn" data-go="plan">Sửa kế hoạch</button>';
      } else {
        label = s.left < 0 ? 'vượt ngân sách' : s.isCurrent ? (s.leftToday < 0 ? 'vượt mức hôm nay' : 'còn hôm nay') : s.daysLeft ? 'mỗi ngày' : 'còn lại';
        value = s.left < 0 ? -s.left : s.isCurrent ? Math.abs(s.leftToday) : s.daysLeft ? s.perDay : s.left;
        if (s.isCurrent && s.left >= 0) sub = `Mức mỗi ngày ${fmt(s.perDay)} đ, còn ${s.daysLeft} ngày`;
      }
      const used = !s.hasPlan ? 0 : s.shortage ? 1 : s.budget > 0 ? s.spentCash / s.budget : s.spentCash ? 1 : 0;
      const R = 88, LEN = 2 * Math.PI * R;
      const ring = `<svg class="ring ${over ? 'over' : ''}" viewBox="0 0 220 220" role="img" aria-label="${esc(value === null ? label : `${label}: ${fmt(value)} đồng`)}">
        <circle cx="110" cy="110" r="${R}"/>${used > 0 ? `<circle class="arc" cx="110" cy="110" r="${R}" stroke-dasharray="${(Math.min(1, used) * LEN).toFixed(1)} ${LEN.toFixed(1)}" transform="rotate(-90 110 110)"/>` : ''}
        ${value === null ? `<text x="110" y="115" class="lbl">${esc(label)}</text>` : `<text x="110" y="112" class="val ${fmt(value).length > 9 ? 'xlong' : fmt(value).length > 7 ? 'long' : ''}">${fmt(value)}</text><text x="110" y="138" class="lbl">đ ${esc(label)}</text>`}</svg>`;
      const hero = `<section class="card hero">${ring}${sub ? `<p class="small dim">${sub}</p>` : ''}${act}
        ${s.hasPlan && !s.shortage ? `<div class="trio"><div><b class="num">${short(s.budget)}</b><span>Ngân sách</span></div><div><b class="num">${short(s.spentCash)}</b><span>Đã tiêu ${Math.round(used * 100)}%</span></div><div><b class="num ${s.left < 0 ? 'bad' : ''}">${s.left < 0 ? '-' : ''}${short(Math.abs(s.left))}</b><span>Còn lại</span></div></div>` : ''}</section>`;
      const cats = C.byCategory(state, ym).filter(c => c.spent || c.limit).sort((a, b) => b.spent - a.spent);
      const need = C.byNeed(state, ym);
      const last = C.lastMonths(state, ym, 6), max = Math.max(1, ...last.map(m => m.total));
      const recent = C.expensesIn(state, ym).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)).slice(0, 3);
      const unpaid = C.dueIn(state, ym).filter(d => !d.item.paid);
      const due = ym === C.monthOf(today()) ? C.recursDue(state, today()) : [];
      const vs = ym === C.monthOf(today()) ? C.vsLastMonth(state, today()) : null;
      return hero +
        due.map(({ recur: x, date }) => `<section class="card ask"><div class="grow"><b>${esc(x.name)}</b><small>${esc(dateName(date))}, ${fmt(x.amount)} đ</small></div><button class="btn" data-act="recur-skip" data-id="${x.id}">Bỏ qua</button><button class="btn primary" data-act="recur-add" data-id="${x.id}">Ghi</button></section>`).join('') +
        (vs ? `<p class="vs">${vs.now === vs.before ? 'Chi bằng cùng kỳ tháng trước' : `Chi <b class="${vs.now > vs.before ? 'bad' : 'good'}">${vs.now > vs.before ? 'nhiều hơn' : 'ít hơn'} ${short(Math.abs(vs.now - vs.before))}</b> so với cùng kỳ tháng trước`}</p>` : '') +

        (unpaid.length ? `<button class="banner" data-go="debts"><span>${unpaid.length} khoản cần trả trong tháng${unpaid[0].date ? `<small>${esc(unpaid[0].debt.name)} ${dueText(unpaid[0].date)}</small>` : ''}</span><b>${vnd(C.sum(unpaid.map(d => d.item.amount)))}</b></button>` : '') +
        `<section class="card"><h2>Theo danh mục</h2>${cats.length ? cats.map(c => `<button class="cat" data-act="cat" data-id="${c.cat.id}" style="${hue(c.cat)}">${icon(c.cat)}<div class="grow"><div class="head"><span>${esc(c.cat.name)}</span><span class="${c.ratio > 1 ? 'bad' : ''}">${vnd(c.spent)}${c.limit ? `<span class="dim small"> / ${short(c.limit)}</span>` : ''}</span></div>${bar(c.limit ? c.ratio : c.spent / Math.max(1, s.spentAll), c.cat.name, c.limit)}${c.limit && c.ratio >= 0.8 ? `<small class="${c.ratio > 1 ? 'bad' : 'warmtext'}">${c.ratio > 1 ? `Vượt ${fmt(c.spent - c.limit)} đ` : `Còn ${fmt(c.limit - c.spent)} đ`}</small>` : ''}</div></button>`).join('') : '<p class="dim" style="margin:0 0 12px">Chưa có khoản chi nào.</p><button class="btn wide" data-act="add-expense">Ghi khoản đầu tiên</button>'}</section>` +
        (recent.length ? `<section class="card"><h2>Mới ghi</h2>${recent.map(e => expenseRow(e, true)).join('')}<button class="link" data-go="list">Xem cả tháng</button></section>` : '') +
        (s.hasPlan ? `<details class="card"><summary>Tiền tháng này đi đâu</summary><div class="rows">
          <div class="row"><span>Thu nhập</span>${vnd(s.income)}</div>
          <div class="row"><span>Trả nợ trong tháng</span>${vnd(-s.due)}</div>
          <div class="row"><span>Tiết kiệm</span>${vnd(-s.saving)}</div>
          <div class="row"><span>Đã tiêu</span>${vnd(-s.spentCash)}</div>
          <div class="row total ${s.left < 0 ? 'bad' : ''}"><span>Còn lại</span>${vnd(s.left)}</div></div>
          ${s.spentLater ? `<p class="small dim" style="margin:8px 0 0">Mua trả sau thêm ${fmt(s.spentLater)} đ, đã xếp vào các kỳ trả ở mục Nợ.</p>` : ''}</details>` : '') +
        (need.can + need.muon ? `<section class="card"><h2>Cần và muốn</h2><div class="split" role="img" aria-label="Cần ${fmt(need.can)} đồng, muốn ${fmt(need.muon)} đồng"><i style="flex:${need.can}"></i><i style="flex:${need.muon}"></i></div><div class="head"><span><i class="dot"></i>Cần ${vnd(need.can)}</span><span><i class="dot alt"></i>Muốn ${vnd(need.muon)}</span></div></section>` : '') +
        (last.some(m => m.total) ? `<section class="card"><h2>6 tháng gần đây</h2><div class="chart">${last.map(m => `<div class="${m.month === ym ? 'now' : ''}"><span class="num">${m.total ? short(m.total) : ''}</span><i style="height:${Math.round(m.total / max * 90)}px"></i><span>T${Number(m.month.slice(5))}</span></div>`).join('')}</div></section>` : '');
    },

    list() {
      const all = C.expensesIn(state, ym);
      if (!all.length && !state.expenses.length) return `<div class="card empty"><p>${monthName(ym)} chưa ghi khoản nào.</p><button class="btn primary" data-act="add-expense">Ghi khoản chi</button></div>`;
      const used = state.cats.filter(c => all.some(e => e.cat === c.id));
      if (lst.cat && !used.some(c => c.id === lst.cat)) lst.cat = '';
      return `<div class="seg" role="group" aria-label="Kiểu xem">${[['list', 'Danh sách'], ['cal', 'Lịch']].map(([v, t]) => `<button data-act="list-view" data-v="${v}" aria-pressed="${lst.view === v}">${t}</button>`).join('')}</div>` +
        (lst.view === 'cal' ? calendar() : `<input type="search" id="q" placeholder="Tìm nội dung, ví dụ cà phê" aria-label="Tìm khoản chi" autocomplete="off" value="${esc(lst.q)}">
        <div class="filters" role="group" aria-label="Lọc danh mục"><button data-act="list-cat" data-id="" aria-pressed="${!lst.cat}">Tất cả</button>${used.map(c => `<button data-act="list-cat" data-id="${c.id}" aria-pressed="${lst.cat === c.id}">${esc(c.name)}</button>`).join('')}</div>`) +
        `<div id="results" class="stacked">${listResults()}</div>`;
    },

    plan() {
      const s = C.summary(state, ym, today()), plan = state.months[ym], from = prevPlan();
      const due = C.dueIn(state, ym);
      if (!plan) return `<div class="card empty"><p>${monthName(ym)} chưa có kế hoạch.</p><div class="actions">${from ? `<button class="btn primary" data-act="copy-plan">Dùng như ${monthName(from).toLowerCase()}</button>` : ''}<button class="btn" data-act="edit-plan">Nhập mới</button></div></div>`;
      const free = Math.max(0, s.budget);
      return `<section class="card"><p class="dim small" style="margin:0">Thu nhập</p><p class="figure num">${fmt(s.income)} đ</p>
          <div class="stack" role="img" aria-label="Trả nợ ${fmt(s.due)} đồng, tiết kiệm ${fmt(s.saving)} đồng, chi tiêu ${fmt(free)} đồng"><i class="k1" style="flex:${s.due}"></i><i class="k2" style="flex:${s.saving}"></i><i class="k3" style="flex:${free}"></i></div>
          <div class="rows"><div class="row"><span><i class="dot k1"></i>Trả nợ</span>${vnd(s.due)}</div><div class="row"><span><i class="dot k2"></i>Tiết kiệm</span>${vnd(s.saving)}</div><div class="row"><span><i class="dot k3"></i>Để chi tiêu</span><b class="${s.budget < 0 ? 'bad' : ''}">${vnd(s.budget)}</b></div></div>
          ${s.shortage ? `<p class="note">Thiếu <b>${fmt(s.shortage)} đ</b>. Muốn đủ, để dành tối đa <b>${fmt(s.maxSaving)} đ</b> tháng này.</p>` : ''}
          <button class="btn primary wide" data-act="edit-plan">Sửa thu nhập và tiết kiệm</button></section>
        <section class="card"><h2>Các khoản thu</h2><div class="rows">${plan.incomes.map(i => `<div class="row"><span>${esc(i.name)}</span>${vnd(i.amount)}</div>`).join('') || '<p class="dim" style="margin:0">Chưa có.</p>'}</div></section>
        <section class="card"><h2>Phải trả trong tháng</h2><div class="rows">${due.map(d => `<div class="row"><span>${esc(d.debt.name)}${d.item.paid ? ' <span class="good small">đã trả</span>' : d.date ? ` <span class="dim small">${dueText(d.date)}</span>` : ''}</span>${vnd(d.item.amount)}</div>`).join('') || '<p class="dim" style="margin:0">Không có khoản nợ nào đến hạn.</p>'}</div><button class="link" data-go="debts">Xem khoản nợ</button></section>`;
    },

    debts() {
      if (moneyTab === 'goals') return moneySeg() + goalsView();
      const period = C.monthOf(today());
      const add = '<button class="btn wide" data-act="edit-debt">Thêm khoản nợ</button>';
      const active = state.debts.filter(d => !d.doneAt);
      if (!active.length && moneyTab === 'debts') return moneySeg() + add + `<div class="card empty"><p>Không còn khoản nợ nào. Mua bằng nguồn trả sau sẽ tự thêm vào đây.</p></div>`;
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
        return moneySeg() + (list.length ? `<p class="dim small" style="margin:0 4px">Bấm nhầm thì bỏ tích kỳ đó, khoản nợ sẽ về lại Khoản nợ. Sau 1 ngày khoản tự chuyển vào Lịch sử và không sửa được nữa.</p>` : '<div class="card empty"><p>Chưa có khoản nào vừa trả xong. Trả hết mọi kỳ thì khoản nợ chuyển vào đây 1 ngày.</p></div>') +
          list.map(d => `<details class="card debt" data-debt="${d.id}" ${openDebts.has(d.id) ? 'open' : ''}><summary><span class="grow"><b>${esc(d.name)}</b><small>Trả xong ${when(d)}, ${rest(d)}</small></span><span class="num good">${fmt(C.debtTotals(d).total)} đ</span></summary>
          <div style="margin-top:6px">${d.items.map((i, n) => check(d, i, n)).join('')}</div><button class="link" data-act="edit-debt" data-id="${d.id}">Sửa hoặc xóa</button></details>`).join('') + historyView();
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
      return moneySeg() + add + `<section class="card"><p class="dim small" style="margin:0">Còn phải trả</p><p class="figure num">${fmt(all - paid)} đ</p>${bar(all ? paid / all : 0, 'Đã trả')}<p class="dim small" style="margin:8px 0 0">Đã trả ${fmt(paid)} / ${fmt(all)} đ</p></section>` +
        (dueNow.length || billsNow.length ? `<section class="card"><h2>Cần trả đến hết tháng này</h2>${billsNow.map(b => billRow(b, true)).join('')}${dueNow.map(x => check(x.d, x.i, x.n, true)).join('')}${late.length ? `<button class="link" data-act="pay-late">Đã trả hết khoản quá hạn (${late.length})</button>` : ''}</section>` : '') +
        [...new Set(bills.map(b => b.src))].map(src => {
          const list = bills.filter(b => b.src === src), next = list.find(b => !b.paid);
          const total = C.sum(list.map(b => b.total)), left = C.sum(list.map(b => b.left)), fee = C.sum(list.flatMap(b => b.refs).map(i => i.fee || 0));
          const id = 'bill-' + src, one = linked.filter(d => state.expenses.some(e => e.debtId === d.id && e.src === src));
          return `<details class="card debt" data-debt="${id}" ${openDebts.has(id) ? 'open' : ''}><summary><span class="grow"><b>${esc(list[0].name)}</b> <small>${next ? `Hóa đơn tới ${billName(next)}: ${fmt(next.left)} đ` : 'Đã trả xong'}</small></span><span class="num ${left ? '' : 'good'}">${left ? fmt(left) + ' đ' : 'Xong'}</span></summary>
          ${bar(total ? (total - left) / total : 0, 'Đã trả')}${fee ? `<p class="dim small" style="margin:8px 0 0">Gồm lãi, phí ${fmt(fee)} đ</p>` : ''}<div style="margin-top:6px">${list.map(b => billRow(b)).join('')}</div>
          <details class="plain" data-debt="${id}-x" ${openDebts.has(id + '-x') ? 'open' : ''}><summary>Từng khoản mua (${one.length})</summary>${byLeft(one).map(d => { const x = state.expenses.find(e => e.debtId === d.id); return `<button class="item" data-act="edit-debt" data-id="${d.id}"><span class="grow"><b>${esc(x.note || (state.cats.find(c => c.id === x.cat) || { name: '' }).name)}</b><span class="meta">Mua ${dm(x.date)}, ${d.items.length} kỳ, còn ${fmt(C.debtTotals(d).left)} đ</span></span>${vnd(x.amount)}</button>`; }).join('')}</details></details>`;
        }).join('') +
        byLeft(manual).map(card).join('');
    },

    settings() {
      const chev = '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
      return `<section class="card"><h2>Chuyển sang máy khác</h2><p class="dim small" style="margin:0 0 12px">Dữ liệu chỉ nằm trên máy này. Để dùng trên iPhone: gửi ở máy cũ, rồi nhận ở máy mới.</p>
        <div class="actions"><button class="btn primary" data-act="send">Gửi dữ liệu</button><button class="btn" data-act="receive">Nhận dữ liệu</button></div></section>
      <section class="card"><h2>Danh mục và hạn mức mỗi tháng</h2><div>${state.cats.map(c => `<button class="item" data-act="edit-cat" data-id="${c.id}">${icon(c)}<span class="grow"><b>${esc(c.name)}</b></span><span class="dim">${c.limit ? vnd(c.limit) : 'Không giới hạn'}</span>${chev}</button>`).join('')}</div><button class="link" data-act="edit-cat">Thêm danh mục</button></section>
      <section class="card"><h2>Khoản cố định hằng tháng</h2><div>${state.recurs.map(x => `<button class="item" data-act="edit-recur" data-id="${x.id}"><span class="grow"><b>${esc(x.name)}</b><span class="meta">Ngày ${x.day} hằng tháng</span></span>${vnd(x.amount)}${chev}</button>`).join('') || '<p class="dim small" style="margin:0">Tiền mạng, điện thoại, gói đăng ký. Tới ngày app sẽ hỏi để ghi bằng một chạm.</p>'}</div><button class="link" data-act="edit-recur">Thêm khoản cố định</button></section>
      <section class="card"><h2>Nguồn tiền</h2><div>${state.srcs.map(s => `<button class="item" data-act="edit-src" data-id="${s.id}"><span class="grow"><b>${esc(s.name)}</b></span><span class="dim small">${!s.later ? 'Trừ ngay' : s.rule === 'cycle' ? `Kiểm kê ${s.stmtDay}, trả ${s.dueDay}` : s.rule === 'same' ? 'Cùng ngày tháng sau' : 'Trả sau'}</span>${chev}</button>`).join('')}</div><button class="link" data-act="edit-src">Thêm nguồn tiền</button></section>
      <section class="card"><h2>Sao lưu</h2><p class="dim small" style="margin:0 0 12px">Xóa dữ liệu trình duyệt, xóa biểu tượng app hoặc mất máy là mất hết. Hãy tải file sao lưu mỗi tuần.</p>
        <div class="actions"><button class="btn" data-act="export">Tải file sao lưu</button><button class="btn" data-act="csv">Xuất CSV cho Excel</button></div></section>
      <button class="btn danger wide" data-act="wipe">Xóa tất cả trên máy này</button>`;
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
    open(`<h2>${esc(title)}</h2><p data-confirm style="margin:0">${esc(text)}</p>${buttons(ok)}`, () => { fn(); });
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
  // Số kỳ chọn được: theo biểu phí của nguồn, chưa có biểu phí thì danh sách chung.
  const tenors = (src, extra) => [...new Set((src && src.fees ? Object.keys(src.fees.rates).map(Number) : src && !src.id ? [...Array.from({ length: 24 }, (_, i) => i + 1), 36, 48, 60] : [1, 2, 3, 6, 9, 12]).concat(extra || []))].sort((a, b) => a - b);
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
      <fieldset class="field"><legend>Tiêu cho gì</legend><div class="picks">${state.cats.map(c => `<label><input type="radio" name="cat" value="${c.id}" ${c.id === e.cat ? 'checked' : ''}>${icon(c)}<span>${esc(c.name)}</span></label>`).join('')}</div></fieldset>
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
      // Không đụng tới tiền, nguồn và kỳ trả thì giữ nguyên các kỳ, kể cả kỳ đã chỉnh tay.
      const keep = linked && later && next.src === old.src && amount === old.amount && n === count && start === first && rate === oldRate;
      if (linked && !keep && linked.gone) return 'Khoản trả sau này đã thanh toán xong nên không đổi số tiền, nguồn hay kỳ được nữa.';
      if (linked && !keep && linked.items.some(i => i.paid)) return 'Khoản trả sau này đã có kỳ trả rồi. Hãy bỏ tích hoặc sửa các kỳ ở mục Nợ.';
      if (keep) {
        next.debtId = linked.id;
        const due = C.firstDue(srcOf(next.src), date).dueDay;
        if (date !== old.date && due) linked.dueDay = due;
      } else {
        if (linked) state.debts = state.debts.filter(d => d.id !== linked.id);
        if (later) {
          const debt = makeDebt(srcOf(next.src), next, linked ? linked.id : uid('d'), n, start, rate);
          state.debts.push(debt); next.debtId = debt.id;
        }
      }
      if (later) plan.learn(srcOf(next.src));
      if (old) state.expenses[state.expenses.indexOf(old)] = next; else state.expenses.push(next);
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
      if (linked && !linked.gone && linked.items.some(i => i.paid)) { $('.err', form).textContent = 'Khoản trả sau này đã có kỳ trả rồi. Hãy xóa khoản nợ ở mục Nợ trước.'; return; }
      dlg.close();
      confirmBox('Xóa khoản chi?', `${old.note || 'Khoản chi'}: ${fmt(old.amount)} đ${linked ? '. Các kỳ trả sau của nó cũng bị xóa.' : ''}`, 'Xóa', () => {
        state.expenses = state.expenses.filter(x => x.id !== old.id);
        if (linked) state.debts = state.debts.filter(d => d.id !== linked.id);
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
    const plan = state.months[ym];
    let list;
    const form = open(`<h2>${monthName(ym)}</h2><div class="field"><span>Các khoản thu</span><div class="field" data-lines></div><button type="button" class="link" data-add>Thêm khoản thu</button></div>
      <label class="field"><span>Muốn tiết kiệm</span><input name="saving" data-money autocomplete="off" value="${plan && plan.saving ? fmt(plan.saving) : ''}" placeholder="0"></label>${buttons('Lưu', plan ? 'Xóa' : '')}`, f => {
      const incomes = [];
      for (const l of list.lines()) {
        const name = $('[data-name]', l).value.trim(), text = $('[data-money]', l).value, amount = C.parseMoney(text);
        if (!name && !text.trim()) continue;
        if (!Number.isSafeInteger(amount)) return 'Có khoản thu ghi sai số tiền.';
        incomes.push({ name: name || 'Thu nhập', amount });
      }
      const saving = money(f, 'saving');
      if (!Number.isSafeInteger(saving)) return 'Số tiết kiệm chưa đúng.';
      state.months[ym] = { incomes, saving };
      commit('Đã lưu kế hoạch');
    });
    list = lineList(form, '[data-lines]', i => `<input data-name aria-label="Tên khoản thu" maxlength="60" value="${esc(i.name)}" placeholder="Lương"><input data-money aria-label="Số tiền" autocomplete="off" value="${i.amount ? fmt(i.amount) : ''}" placeholder="0">`, plan && plan.incomes.length ? plan.incomes : [{ name: 'Lương', amount: 0 }]);
    $('[data-add]', form).addEventListener('click', () => list.add({ name: '', amount: 0 }));
    const del = $('[data-del]', form);
    if (del) del.addEventListener('click', () => { dlg.close(); confirmBox('Xóa kế hoạch?', `Thu nhập và tiết kiệm của ${monthName(ym).toLowerCase()} sẽ bị xóa. Khoản chi và nợ vẫn giữ.`, 'Xóa', () => { delete state.months[ym]; commit('Đã xóa'); }); });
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
    month: d => { ym = C.addMonths(ym, Number(d.n)); render(); },
    'edit-plan': planForm,
    'copy-plan': () => { const from = prevPlan(); if (from) { state.months[ym] = JSON.parse(JSON.stringify(state.months[from])); commit('Đã chép kế hoạch, hãy xem lại số'); } },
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
    'this-month': () => { ym = C.monthOf(today()); render(); },
    'pay-late': () => {
      const auto = C.autoDebtIds(state), items = state.debts.filter(d => !auto.has(d.id)).flatMap(d => d.items.filter(i => C.isOverdue(d, i, today())));
      confirmBox('Đã trả hết khoản quá hạn?', `${items.length} kỳ, tổng ${fmt(C.sum(items.map(i => i.amount)))} đ, sẽ được đánh dấu đã trả.`, 'Đã trả', () => { items.forEach(i => C.setPaid(i, true, Date.now())); commit('Đã đánh dấu'); });
    },
    csv,
    wipe: () => confirmBox('Xóa tất cả?', 'Mọi khoản chi, khoản nợ và kế hoạch trên máy này sẽ mất, không lấy lại được nếu chưa có file sao lưu.', 'Xóa tất cả', () => {
      try { [KEY, OLD, BROKEN].forEach(k => localStorage.removeItem(k)); } catch (e) { /* bị chặn */ }
      state = C.defaults(); ym = C.monthOf(today()); startNote = ''; render(); toast('Đã xóa');
    })
  };
  document.addEventListener('click', ev => {
    const b = ev.target.closest('[data-go],[data-act],[data-close]');
    if (!b) return;
    if ('close' in b.dataset) dlg.close();
    else if (b.dataset.go) go(b.dataset.go);
    else if (acts[b.dataset.act]) acts[b.dataset.act](b.dataset);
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
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
