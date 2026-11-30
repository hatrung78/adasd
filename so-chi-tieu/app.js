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
  function commit(msg) { const ok = save(); render(); if (ok && msg) toast(msg); }

  let toastTimer;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.classList.add('on');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 3200);
  }

  /* ---------- Điều hướng ---------- */
  const titles = { home: 'Tổng quan', list: 'Sổ chi', plan: 'Kế hoạch tháng', debts: 'Khoản nợ', settings: 'Cài đặt' };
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
    const empty = !state.expenses.length && !state.debts.length && !Object.keys(state.months).length;
    view.innerHTML = (empty && page === 'home' ? '<section class="card"><h2>Đã có dữ liệu ở máy khác?</h2><p class="dim small" style="margin:0 0 12px">Dán mã hoặc chọn file sao lưu để chuyển sang máy này.</p><button class="btn primary wide" data-act="receive">Nhận dữ liệu</button></section>' : '') + (startNote ? `<p class="note">${esc(startNote)}</p>` : '') + pages[page]();
  }
  const bar = (ratio, label) => `<div class="bar ${ratio > 1 ? 'warn' : ''}" role="img" aria-label="${esc(label)}"><i style="width:${Math.max(0, Math.min(100, ratio * 100))}%"></i></div>`;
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
      const recent = state.expenses.filter(e => C.monthOf(e.date) === ym).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)).slice(0, 3);
      const unpaid = C.dueIn(state, ym).filter(d => !d.item.paid);
      return hero +
        (unpaid.length ? `<button class="banner" data-go="debts"><span>${unpaid.length} khoản cần trả trong tháng</span><b>${vnd(C.sum(unpaid.map(d => d.item.amount)))}</b></button>` : '') +
        `<section class="card"><h2>Theo danh mục</h2>${cats.length ? cats.map(c => `<div class="cat" style="${hue(c.cat)}">${icon(c.cat)}<div class="grow"><div class="head"><span>${esc(c.cat.name)}</span><span class="${c.ratio > 1 ? 'bad' : ''}">${vnd(c.spent)}${c.limit ? `<span class="dim small"> / ${short(c.limit)}</span>` : ''}</span></div>${bar(c.limit ? c.ratio : c.spent / Math.max(1, s.spentAll), c.cat.name)}</div></div>`).join('') : '<p class="dim" style="margin:0 0 12px">Chưa có khoản chi nào.</p><button class="btn wide" data-act="add-expense">Ghi khoản đầu tiên</button>'}</section>` +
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
      const items = state.expenses.filter(e => C.monthOf(e.date) === ym).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
      if (!items.length) return `<div class="card empty"><p>${monthName(ym)} chưa ghi khoản nào.</p><button class="btn primary" data-act="add-expense">Ghi khoản chi</button></div>`;
      const days = [...new Set(items.map(e => e.date))];
      return `<p class="listsum"><span>${items.length} khoản</span><b>${vnd(C.sum(items.map(e => e.amount)))}</b></p>` + days.map(d => {
        const list = items.filter(e => e.date === d);
        return `<section class="card"><p class="day"><span>${esc(dateName(d))}</span>${vnd(C.sum(list.map(e => e.amount)))}</p>${list.map(e => expenseRow(e)).join('')}</section>`;
      }).join('');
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
        <section class="card"><h2>Phải trả trong tháng</h2><div class="rows">${due.map(d => `<div class="row"><span>${esc(d.debt.name)}${d.item.paid ? ' <span class="good small">đã trả</span>' : ''}</span>${vnd(d.item.amount)}</div>`).join('') || '<p class="dim" style="margin:0">Không có khoản nợ nào đến hạn.</p>'}</div><button class="link" data-go="debts">Xem khoản nợ</button></section>`;
    },

    debts() {
      const now = C.monthOf(today());
      const add = '<button class="btn wide" data-act="edit-debt">Thêm khoản nợ</button>';
      if (!state.debts.length) return `<div class="card empty"><p>Chưa có khoản nợ nào. Mua bằng nguồn trả sau sẽ tự thêm vào đây.</p></div>` + add;
      const totals = state.debts.map(d => C.debtTotals(d));
      const all = C.sum(totals.map(t => t.total)), paid = C.sum(totals.map(t => t.paid));
      const check = (d, i, n, withName) => `<label class="check ${i.paid ? 'done' : ''}"><input type="checkbox" data-act="paid" data-id="${d.id}" data-n="${n}" ${i.paid ? 'checked' : ''}><span>${withName ? `<b>${esc(d.name)}</b><small>${i.month < now ? `<span class="bad">Quá hạn, ${monthName(i.month).toLowerCase()}</span>` : monthName(i.month)}</small>` : monthName(i.month)}</span>${vnd(i.amount)}</label>`;
      const dueNow = [];
      state.debts.forEach(d => d.items.forEach((i, n) => { if (!i.paid && i.month <= now) dueNow.push({ d, i, n }); }));
      dueNow.sort((a, b) => a.i.month.localeCompare(b.i.month));
      const late = dueNow.filter(x => x.i.month < now);
      const debts = [...state.debts].sort((a, b) => (C.debtTotals(b).left > 0) - (C.debtTotals(a).left > 0));
      return `<section class="card"><p class="dim small" style="margin:0">Còn phải trả</p><p class="figure num">${fmt(all - paid)} đ</p>${bar(all ? paid / all : 0, 'Đã trả')}<p class="dim small" style="margin:8px 0 0">Đã trả ${fmt(paid)} / ${fmt(all)} đ</p></section>` +
        (dueNow.length ? `<section class="card"><h2>Cần trả đến hết tháng này</h2>${dueNow.map(x => check(x.d, x.i, x.n, true)).join('')}${late.length ? `<button class="link" data-act="pay-late">Đã trả hết các tháng trước (${late.length})</button>` : ''}</section>` : '') +
        debts.map(d => {
          const t = C.debtTotals(d), next = d.items.find(i => !i.paid);
          return `<details class="card debt" data-debt="${d.id}" ${openDebts.has(d.id) ? 'open' : ''}><summary><span class="grow"><b>${esc(d.name)}</b><small>${next ? `Kỳ tới ${monthName(next.month).toLowerCase()}: ${fmt(next.amount)} đ` : 'Đã trả xong'}</small></span><span class="num ${t.left ? '' : 'good'}">${t.left ? fmt(t.left) + ' đ' : 'Xong'}</span></summary>
          ${bar(t.total ? t.paid / t.total : 0, 'Đã trả')}<div style="margin-top:6px">${d.items.map((i, n) => check(d, i, n)).join('')}</div>
          <button class="link" data-act="edit-debt" data-id="${d.id}">Sửa khoản nợ</button></details>`;
        }).join('') + add;
    },

    settings() {
      const chev = '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
      return `<section class="card"><h2>Chuyển sang máy khác</h2><p class="dim small" style="margin:0 0 12px">Dữ liệu chỉ nằm trên máy này. Để dùng trên iPhone: gửi ở máy cũ, rồi nhận ở máy mới.</p>
        <div class="actions"><button class="btn primary" data-act="send">Gửi dữ liệu</button><button class="btn" data-act="receive">Nhận dữ liệu</button></div></section>
      <section class="card"><h2>Danh mục và hạn mức mỗi tháng</h2><div>${state.cats.map(c => `<button class="item" data-act="edit-cat" data-id="${c.id}">${icon(c)}<span class="grow"><b>${esc(c.name)}</b></span><span class="dim">${c.limit ? vnd(c.limit) : 'Không giới hạn'}</span>${chev}</button>`).join('')}</div><button class="link" data-act="edit-cat">Thêm danh mục</button></section>
      <section class="card"><h2>Nguồn tiền</h2><div>${state.srcs.map(s => `<button class="item" data-act="edit-src" data-id="${s.id}"><span class="grow"><b>${esc(s.name)}</b></span><span class="dim">${s.later ? 'Trả sau' : 'Trừ ngay'}</span>${chev}</button>`).join('')}</div><button class="link" data-act="edit-src">Thêm nguồn tiền</button></section>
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
      if (msg) $('.err', form).textContent = msg; else dlg.close();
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

  function expenseForm(id) {
    const old = state.expenses.find(e => e.id === id);
    const linked = old && old.debtId && state.debts.find(d => d.id === old.debtId);
    const last = state.expenses[state.expenses.length - 1];
    const e = old || { date: today(), note: '', cat: last ? last.cat : state.cats[0].id, src: last ? last.src : state.srcs[0].id, amount: 0, need: 'can' };
    const chip = (name, value, label, on) => `<label><input type="radio" name="${name}" value="${value}" ${on ? 'checked' : ''}><span>${esc(label)}</span></label>`;
    const count = linked ? linked.items.length : 1;
    const first = linked && linked.items[0] ? linked.items[0].month : C.addMonths(C.monthOf(e.date), 1);
    const form = open(`<h2>${old ? 'Sửa khoản chi' : 'Ghi khoản chi'}</h2>
      <label class="amount-box"><span>Số tiền (đ)</span><input class="amount" name="amount" inputmode="numeric" data-money autocomplete="off" value="${e.amount ? fmt(e.amount) : ''}" placeholder="0"></label>
      <div class="chips" data-guess></div>
      <fieldset class="field"><legend>Tiêu cho gì</legend><div class="picks">${state.cats.map(c => `<label><input type="radio" name="cat" value="${c.id}" ${c.id === e.cat ? 'checked' : ''}>${icon(c)}<span>${esc(c.name)}</span></label>`).join('')}</div></fieldset>
      <fieldset class="field"><legend>Nguồn tiền</legend><div class="chips">${state.srcs.map(s => chip('src', s.id, s.name, s.id === e.src)).join('')}</div></fieldset>
      <div class="two" data-later hidden><label class="field"><span>Trả trong</span><select name="count">${[...new Set([1, 2, 3, 6, 9, 12, count])].sort((a, b) => a - b).map(n => `<option value="${n}" ${n === count ? 'selected' : ''}>${n} kỳ</option>`).join('')}</select></label>
        <label class="field"><span>Kỳ đầu</span><select name="first">${monthOptions(first, C.monthOf(e.date), 14)}</select></label></div>
      <label class="field"><span>Nội dung</span><input name="note" maxlength="120" autocomplete="off" value="${esc(e.note)}" placeholder="Cơm trưa"></label>
      <div class="two"><label class="field"><span>Ngày</span><input type="date" name="date" value="${e.date}"></label>
      <fieldset class="field"><legend>Loại</legend><div class="seg">${chip('need', 'can', 'Cần', e.need === 'can')}${chip('need', 'muon', 'Muốn', e.need === 'muon')}</div></fieldset></div>
      ${buttons('Lưu', old ? 'Xóa' : '')}`, f => {
      const amount = money(f, 'amount');
      if (!amount) return 'Nhập số tiền, ví dụ 35000 hoặc 35k.';
      if (amount < 1000) return `${fmt(amount)} đ có phải thiếu số 0 không? Gõ ${fmt(amount)}k nếu là ${fmt(amount * 1000)} đ.`;
      const date = f.elements.date.value;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return 'Chọn ngày chi.';
      const next = { id: old ? old.id : uid('e'), date, note: f.elements.note.value.trim(), cat: f.elements.cat.value, src: f.elements.src.value, amount, need: f.elements.need.value };
      const later = C.isLater(state, next.src);
      const n = Number(f.elements.count.value), start = f.elements.first.value;
      if (linked && linked.items.some(i => i.paid) && (!later || amount !== old.amount || n !== count || start !== first)) return 'Khoản trả sau này đã trả một phần. Hãy sửa các kỳ ở mục Nợ.';
      // Không đụng tới tiền và kỳ trả thì giữ nguyên các kỳ, kể cả kỳ đã chỉnh tay.
      const keep = linked && later && amount === old.amount && n === count && start === first;
      if (keep) next.debtId = linked.id;
      else {
        if (linked) state.debts = state.debts.filter(d => d.id !== linked.id);
        if (later) {
          const src = state.srcs.find(s => s.id === next.src);
          const cat = state.cats.find(c => c.id === next.cat);
          const debt = { id: linked ? linked.id : uid('d'), name: `${src.name}: ${next.note || cat.name}`.slice(0, 300), items: C.splitInstallments(amount, n, start) };
          state.debts.push(debt); next.debtId = debt.id;
        }
      }
      if (old) state.expenses[state.expenses.indexOf(old)] = next; else state.expenses.push(next);
      ym = C.monthOf(date);
      commit(old ? 'Đã sửa' : 'Đã ghi ' + fmt(amount) + ' đ');
    });
    const guess = $('[data-guess]', form), input = form.elements.amount;
    const sync = () => {
      const raw = input.value.trim(), n = /^\d{1,4}$/.test(raw) ? Number(raw) : 0;
      guess.innerHTML = n ? [1e3, 1e4, 1e5, 1e6].map(k => n * k).filter(v => v >= 1000 && v <= 5e7).slice(0, 3).map(v => `<button type="button" data-v="${v}">${fmt(v)}</button>`).join('') : '';
      guess.hidden = !n;
      $('[data-later]', form).hidden = !C.isLater(state, form.elements.src.value);
    };
    // Giữ gợi ý khi bấm: chặn mất tiêu điểm trước khi nút nhận được cú bấm.
    guess.addEventListener('pointerdown', ev => ev.preventDefault());
    guess.addEventListener('click', ev => { const b = ev.target.closest('[data-v]'); if (b) { input.value = fmt(Number(b.dataset.v)); sync(); } });
    form.addEventListener('input', sync); sync();
    let firstTouched = Boolean(linked);
    form.elements.first.addEventListener('change', () => { firstTouched = true; });
    form.elements.date.addEventListener('change', () => {
      const m = form.elements.date.value.slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(m)) return;
      form.elements.first.innerHTML = monthOptions(firstTouched ? form.elements.first.value : C.addMonths(m, 1), m, 14);
    });
    const del = $('[data-del]', form);
    if (del) del.addEventListener('click', () => {
      if (linked && linked.items.some(i => i.paid)) { $('.err', form).textContent = 'Khoản trả sau này đã trả một phần. Hãy xóa khoản nợ ở mục Nợ trước.'; return; }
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

  function debtForm(id) {
    const old = state.debts.find(d => d.id === id);
    const now = C.monthOf(today());
    let list;
    const form = open(`<h2>${old ? 'Sửa khoản nợ' : 'Thêm khoản nợ'}</h2>
      <label class="field"><span>Tên</span><input name="name" maxlength="120" autocomplete="off" value="${old ? esc(old.name) : ''}" placeholder="SEasy, vay bạn…"></label>
      ${old ? '' : `<div class="two"><label class="field"><span>Tổng nợ</span><input name="total" data-money autocomplete="off" placeholder="0"></label><label class="field"><span>Số kỳ</span><input name="n" type="number" min="1" max="60" value="1"></label></div>
      <label class="field"><span>Bắt đầu trả từ</span><select name="first">${monthOptions(now, now, 14)}</select></label><button type="button" class="btn" data-split>Chia đều thành các kỳ</button>`}
      <div class="field"><span>Các kỳ phải trả</span><div class="field" data-lines></div><button type="button" class="link" data-add>Thêm kỳ</button></div>${buttons('Lưu', old ? 'Xóa' : '')}`, f => {
      const name = f.elements.name.value.trim();
      if (!name) return 'Nhập tên khoản nợ.';
      const items = [];
      for (const l of list.lines()) {
        const amount = C.parseMoney($('[data-money]', l).value);
        if (!Number.isSafeInteger(amount)) return 'Có kỳ ghi sai số tiền.';
        if (!amount) continue;
        items.push({ month: $('select', l).value, amount, paid: $('[data-paid]', l).value === '1' });
      }
      if (!items.length) return 'Thêm ít nhất một kỳ phải trả.';
      items.sort((a, b) => a.month.localeCompare(b.month));
      if (old) { old.name = name; old.items = items; } else state.debts.push({ id: uid('d'), name, items });
      commit('Đã lưu');
    });
    const start = old && old.items.length && old.items[0].month < now ? old.items[0].month : C.addMonths(now, -3);
    list = lineList(form, '[data-lines]', i => `<select aria-label="Tháng">${monthOptions(i.month, start, 30)}</select><span><input type="hidden" data-paid value="${i.paid ? 1 : 0}"><input data-money aria-label="Số tiền" autocomplete="off" value="${i.amount ? fmt(i.amount) : ''}" placeholder="0"></span>`, old ? old.items : []);
    $('[data-add]', form).addEventListener('click', () => {
      const lines = list.lines(), prev = lines.length && $('select', lines[lines.length - 1]).value;
      list.add({ month: prev ? C.addMonths(prev, 1) : now, amount: 0, paid: false });
    });
    const split = $('[data-split]', form);
    if (split) split.addEventListener('click', () => {
      const total = money(form, 'total'), n = Number(form.elements.n.value), err = $('.err', form);
      if (!total || !Number.isInteger(n) || n < 1 || n > 60) { err.textContent = 'Nhập tổng nợ và số kỳ từ 1 đến 60.'; return; }
      err.textContent = ''; list.clear();
      C.splitInstallments(total, n, form.elements.first.value).forEach(list.add);
    });
    const del = $('[data-del]', form);
    if (del) del.addEventListener('click', () => { dlg.close(); confirmBox('Xóa khoản nợ?', `${old.name} và toàn bộ các kỳ sẽ bị xóa. Khoản chi đã ghi vẫn giữ.`, 'Xóa', () => {
      state.debts = state.debts.filter(d => d.id !== old.id);
      state.expenses.forEach(e => { if (e.debtId === old.id) delete e.debtId; });
      commit('Đã xóa');
    }); });
  }

  function simpleForm(kind, id) {
    const isCat = kind === 'cat', list = isCat ? state.cats : state.srcs, old = list.find(x => x.id === id);
    const form = open(`<h2>${isCat ? 'Danh mục' : 'Nguồn tiền'}</h2><label class="field"><span>Tên</span><input name="name" maxlength="40" autocomplete="off" value="${old ? esc(old.name) : ''}"></label>
      ${isCat ? `<label class="field"><span>Hạn mức mỗi tháng (trống là không giới hạn)</span><input name="limit" data-money autocomplete="off" value="${old && old.limit ? fmt(old.limit) : ''}"></label>` : `<label class="check"><input type="checkbox" name="later" ${old && old.later ? 'checked' : ''}><span>Trả sau: chưa trừ ngân sách lúc mua, tự xếp thành kỳ trả</span></label>`}
      ${buttons('Lưu', old ? 'Xóa' : '')}`, f => {
      const name = f.elements.name.value.trim();
      if (!name) return 'Nhập tên.';
      const next = { id: old ? old.id : uid(isCat ? 'c' : 's'), name };
      if (isCat) { next.limit = money(f, 'limit'); if (!Number.isSafeInteger(next.limit)) return 'Hạn mức chưa đúng.'; }
      else {
        next.later = f.elements.later.checked;
        if (old && old.later !== next.later && state.expenses.some(e => e.src === old.id)) return 'Nguồn này đã có khoản chi nên không đổi kiểu được. Hãy tạo nguồn mới.';
      }
      if (old) Object.assign(old, next); else list.push(next);
      commit('Đã lưu');
    });
    const del = $('[data-del]', form);
    if (del) del.addEventListener('click', () => {
      if (state.expenses.some(e => e[isCat ? 'cat' : 'src'] === old.id)) { $('.err', form).textContent = 'Đang có khoản chi dùng mục này nên không xóa được.'; return; }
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
    confirmBox('Khôi phục từ file?', `File có ${next.expenses.length} khoản chi, ${next.debts.length} khoản nợ, ${Object.keys(next.months).length} tháng kế hoạch. Dữ liệu đang có trên máy (${state.expenses.length} khoản chi) sẽ bị thay thế.`, 'Khôi phục', () => { state = next; startNote = ''; commit('Đã khôi phục'); });
  }

  /* ---------- Sự kiện ---------- */
  const acts = {
    'add-expense': () => expenseForm(),
    'edit-expense': d => expenseForm(d.id),
    month: d => { ym = C.addMonths(ym, Number(d.n)); render(); },
    'edit-plan': planForm,
    'copy-plan': () => { const from = prevPlan(); if (from) { state.months[ym] = JSON.parse(JSON.stringify(state.months[from])); commit('Đã chép kế hoạch, hãy xem lại số'); } },
    'edit-debt': d => debtForm(d.id),
    'edit-cat': d => simpleForm('cat', d.id),
    'edit-src': d => simpleForm('src', d.id),
    export: () => download(`so-chi-tieu-${today()}.json`, JSON.stringify(state, null, 1), 'application/json'),
    send: sendForm,
    receive: receiveForm,
    'this-month': () => { ym = C.monthOf(today()); render(); },
    'pay-late': () => {
      const now = C.monthOf(today()), items = state.debts.flatMap(d => d.items).filter(i => !i.paid && i.month < now);
      confirmBox('Đã trả các tháng trước?', `${items.length} kỳ, tổng ${fmt(C.sum(items.map(i => i.amount)))} đ, sẽ được đánh dấu đã trả.`, 'Đã trả', () => { items.forEach(i => { i.paid = true; }); commit('Đã đánh dấu'); });
    },
    csv,
    wipe: () => confirmBox('Xóa tất cả?', 'Mọi khoản chi, khoản nợ và kế hoạch trên máy này sẽ mất, không lấy lại được nếu chưa có file sao lưu.', 'Xóa tất cả', () => {
      try { [KEY, OLD, BROKEN].forEach(k => localStorage.removeItem(k)); } catch (e) { /* bị chặn */ }
      state = C.defaults(); startNote = ''; render(); toast('Đã xóa');
    })
  };
  document.addEventListener('click', ev => {
    const b = ev.target.closest('[data-go],[data-act],[data-close]');
    if (!b) return;
    if ('close' in b.dataset) dlg.close();
    else if (b.dataset.go) go(b.dataset.go);
    else if (acts[b.dataset.act]) acts[b.dataset.act](b.dataset);
  });
  document.addEventListener('change', ev => {
    if (ev.target.dataset.act === 'paid') {
      const d = state.debts.find(x => x.id === ev.target.dataset.id), n = Number(ev.target.dataset.n);
      d.items[n].paid = ev.target.checked; commit();
      const box = $(`[data-act="paid"][data-id="${d.id}"][data-n="${n}"]`); if (box) box.focus();
    }
    if (ev.target.id === 'file' && ev.target.files[0]) { ev.target.files[0].text().then(unpackData).then(restore, e => toast(e.message)); ev.target.value = ''; }
  });
  // Hai tab cùng mở: lấy bản vừa lưu ở tab kia, tránh đè mất.
  window.addEventListener('storage', ev => { if (ev.key === KEY && ev.newValue) { try { state = C.cleanState(JSON.parse(ev.newValue)); if (dlg.open) dlg.close(); render(); } catch (e) { /* bỏ qua */ } } });
  view.addEventListener('toggle', ev => { const id = ev.target.dataset && ev.target.dataset.debt; if (id) openDebts[ev.target.open ? 'add' : 'delete'](id); }, true);
  let seenDay = today();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && today() !== seenDay) { if (ym === C.monthOf(seenDay)) ym = C.monthOf(today()); seenDay = today(); render(); } });

  state = load();
  render();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
