// Phần tính toán thuần, không đụng tới giao diện. Test nằm ở test.html.
(function (root) {
  'use strict';

  const pad = n => String(n).padStart(2, '0');
  const sum = list => list.reduce((a, b) => a + b, 0);

  const toISO = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const monthOf = iso => iso.slice(0, 7);

  function addMonths(ym, n) {
    const [y, m] = ym.split('-').map(Number);
    const t = y * 12 + (m - 1) + n;
    return `${Math.floor(t / 12)}-${pad((t % 12) + 1)}`;
  }

  function daysInMonth(ym) {
    const [y, m] = ym.split('-').map(Number);
    return new Date(y, m, 0).getDate();
  }

  // "35k" -> 35000, "2tr6" -> 2600000, "1,5tr" -> 1500000, "1.500.000" -> 1500000
  function parseMoney(text) {
    const s = String(text == null ? '' : text).toLowerCase().replace(/[\sđ₫]/g, '');
    if (!s) return 0;
    const m = s.match(/^(\d+(?:[.,]\d+)*)(k|nghìn|ng|triệu|tr|m)?(\d*)$/);
    if (!m) return NaN;
    const [, num, unit, tail] = m;
    if (!unit) return tail ? NaN : Number(num.replace(/[.,]/g, ''));
    const base = unit === 'k' || unit === 'ng' || unit === 'nghìn' ? 1000 : 1000000;
    const value = Number(num.replace(',', '.'));
    if (!Number.isFinite(value)) return NaN;
    const extra = tail ? Number('0.' + tail) : 0;
    return Math.round((value + extra) * base);
  }

  function splitInstallments(total, count, firstMonth) {
    const each = Math.floor(total / count / 1000) * 1000;
    const items = [];
    for (let i = 0; i < count; i++) {
      const last = i === count - 1;
      items.push({ month: addMonths(firstMonth, i), amount: last ? total - each * (count - 1) : each, paid: false });
    }
    return items;
  }

  function dueIn(state, ym) {
    const out = [];
    state.debts.forEach(debt => debt.items.forEach((item, index) => {
      if (item.month === ym) out.push({ debt, item, index });
    }));
    return out;
  }

  const isLater = (state, srcId) => {
    const s = state.srcs.find(x => x.id === srcId);
    return Boolean(s && s.later);
  };

  function summary(state, ym, todayISO) {
    const plan = state.months[ym] || null;
    const expenses = state.expenses.filter(e => monthOf(e.date) === ym);
    const cash = expenses.filter(e => !isLater(state, e.src));
    const income = plan ? sum(plan.incomes.map(i => i.amount)) : 0;
    const saving = plan ? plan.saving : 0;
    const due = sum(dueIn(state, ym).map(d => d.item.amount));
    const budget = income - due - saving;
    const spentCash = sum(cash.map(e => e.amount));
    const spentAll = sum(expenses.map(e => e.amount));
    const left = budget - spentCash;

    const now = monthOf(todayISO);
    const isCurrent = ym === now;
    const total = daysInMonth(ym);
    const daysLeft = ym < now ? 0 : isCurrent ? total - Number(todayISO.slice(8)) + 1 : total;

    const spentToday = isCurrent ? sum(cash.filter(e => e.date === todayISO).map(e => e.amount)) : 0;
    // Mức mỗi ngày chốt từ đầu ngày, để tiêu trong ngày không làm mức này nhảy liên tục.
    const perDay = daysLeft ? Math.floor(Math.max(0, left + spentToday) / daysLeft) : 0;

    return {
      ym, hasPlan: Boolean(plan), income, due, saving, budget, left, isCurrent, daysLeft,
      spentCash, spentAll, spentLater: spentAll - spentCash, spentToday, perDay,
      leftToday: perDay - spentToday,
      shortage: Math.max(0, -budget),
      maxSaving: Math.max(0, income - due)
    };
  }

  function byCategory(state, ym) {
    const expenses = state.expenses.filter(e => monthOf(e.date) === ym);
    return state.cats.map(cat => {
      const spent = sum(expenses.filter(e => e.cat === cat.id).map(e => e.amount));
      return { cat, spent, limit: cat.limit || 0, ratio: cat.limit ? spent / cat.limit : 0 };
    });
  }

  function byNeed(state, ym) {
    const expenses = state.expenses.filter(e => monthOf(e.date) === ym);
    const pick = need => sum(expenses.filter(e => e.need === need).map(e => e.amount));
    return { can: pick('can'), muon: pick('muon') };
  }

  function lastMonths(state, ym, count) {
    const out = [];
    for (let i = count - 1; i >= 0; i--) {
      const month = addMonths(ym, -i);
      out.push({ month, total: sum(state.expenses.filter(e => monthOf(e.date) === month).map(e => e.amount)) });
    }
    return out;
  }

  function debtTotals(debt) {
    const total = sum(debt.items.map(i => i.amount));
    const paid = sum(debt.items.filter(i => i.paid).map(i => i.amount));
    return { total, paid, left: total - paid };
  }

  // Kiểm tra và làm sạch file sao lưu trước khi nhập. Sai cấu trúc thì ném lỗi.
  function cleanState(raw) {
    const fail = what => { throw new Error('File sao lưu không đúng: ' + what); };
    const list = (v, name) => (Array.isArray(v) ? v : fail('thiếu danh sách ' + name));
    const str = (v, name) => (typeof v === 'string' && v.length <= 300 ? v : fail(name));
    const id = (v, name) => (typeof v === 'string' && /^[\w-]{1,60}$/.test(v) ? v : fail('mã ' + name));
    const money = (v, name) => (Number.isSafeInteger(v) && v >= 0 ? v : fail('số tiền ở ' + name));
    const month = (v, name) => (typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? v : fail('tháng ở ' + name));
    const date = v => {
      if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) fail('ngày chi tiêu');
      month(v.slice(0, 7), 'chi tiêu');
      const d = Number(v.slice(8));
      return d >= 1 && d <= daysInMonth(v.slice(0, 7)) ? v : fail('ngày chi tiêu');
    };
    const unique = (items, name) => {
      if (new Set(items.map(i => i.id)).size !== items.length) fail('trùng mã ' + name);
      return items;
    };

    if (!raw || typeof raw !== 'object' || raw.v !== 1) fail('không nhận ra phiên bản');
    const cats = unique(list(raw.cats, 'danh mục').map(c => ({ id: id(c.id, 'danh mục'), name: str(c.name, 'tên danh mục'), limit: money(c.limit || 0, 'hạn mức') })), 'danh mục');
    const srcs = unique(list(raw.srcs, 'nguồn tiền').map(s => ({ id: id(s.id, 'nguồn tiền'), name: str(s.name, 'tên nguồn tiền'), later: Boolean(s.later) })), 'nguồn tiền');
    if (!cats.length || !srcs.length) fail('cần ít nhất một danh mục và một nguồn tiền');
    const debts = unique(list(raw.debts, 'khoản nợ').map(d => ({
      id: id(d.id, 'khoản nợ'), name: str(d.name, 'tên khoản nợ'),
      items: list(d.items, 'kỳ trả').map(i => ({ month: month(i.month, 'kỳ trả'), amount: money(i.amount, 'kỳ trả'), paid: Boolean(i.paid) }))
    })), 'khoản nợ');
    const months = {};
    Object.keys(raw.months && typeof raw.months === 'object' ? raw.months : fail('thiếu kế hoạch tháng')).forEach(k => {
      const p = raw.months[k];
      months[month(k, 'kế hoạch')] = {
        incomes: list(p.incomes, 'khoản thu').map(i => ({ name: str(i.name, 'tên khoản thu'), amount: money(i.amount, 'khoản thu') })),
        saving: money(p.saving || 0, 'tiết kiệm')
      };
    });
    const expenses = unique(list(raw.expenses, 'chi tiêu').map(e => {
      if (!cats.some(c => c.id === e.cat)) fail('khoản chi có danh mục lạ');
      if (!srcs.some(s => s.id === e.src)) fail('khoản chi có nguồn tiền lạ');
      const out = { id: id(e.id, 'chi tiêu'), date: date(e.date), note: str(e.note || '', 'nội dung'), cat: e.cat, src: e.src, amount: money(e.amount, 'chi tiêu'), need: e.need === 'muon' ? 'muon' : 'can' };
      if (e.debtId && debts.some(d => d.id === e.debtId)) out.debtId = e.debtId;
      return out;
    }), 'chi tiêu');
    return { v: 1, cats, srcs, months, expenses, debts };
  }

  function defaults() {
    return {
      v: 1,
      cats: ['Ăn uống', 'Đi lại', 'Hóa đơn', 'Mua sắm', 'Giải trí', 'Sức khỏe', 'Gia đình', 'Khác'].map((name, i) => ({ id: 'c' + (i + 1), name, limit: 0 })),
      srcs: [
        { id: 's1', name: 'Tiền mặt', later: false }, { id: 's2', name: 'Chuyển khoản', later: false },
        { id: 's3', name: 'Thẻ', later: false }, { id: 's4', name: 'SPayLater', later: true }, { id: 's5', name: 'SEasy', later: true }
      ],
      months: {}, expenses: [], debts: []
    };
  }

  root.Calc = { toISO, monthOf, addMonths, daysInMonth, parseMoney, splitInstallments, dueIn, isLater, summary, byCategory, byNeed, lastMonths, debtTotals, cleanState, defaults, sum };
})(globalThis);
