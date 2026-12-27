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

  const onDay = (ym, day) => `${ym}-${pad(Math.min(day, daysInMonth(ym)))}`;
  const dayNumber = iso => { const [y, m, d] = iso.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 86400000); };
  const daysBetween = (from, to) => dayNumber(to) - dayNumber(from);
  const addDays = (iso, n) => new Date((dayNumber(iso) + n) * 86400000).toISOString().slice(0, 10);

  /* ---------- Ngày phải trả của khoản mua trả sau ----------
     cycle: mua tới hết ngày kiểm kê thì thuộc kỳ này, sau đó thuộc kỳ sau. Hạn trả nằm ở tháng sau ngày kiểm kê
            (hoặc cùng tháng nếu hạn trả lớn hơn ngày kiểm kê). Tháng thiếu ngày thì lấy ngày cuối tháng.
     same:  trả đúng ngày đó của tháng sau. Vay ngày 29-31 thì dời sang ngày 1 (SEasy: vay 30/11 trả 1/1). */
  function firstDue(src, dateISO) {
    const ym = monthOf(dateISO);
    if (src.rule === 'same') {
      const d = Number(dateISO.slice(8));
      return d > 28 ? { month: addMonths(ym, 2), dueDay: 1 } : { month: addMonths(ym, 1), dueDay: d };
    }
    if (src.rule === 'cycle') {
      const base = dateISO <= onDay(ym, src.stmtDay) ? ym : addMonths(ym, 1);
      return { month: src.dueDay > src.stmtDay ? base : addMonths(base, 1), dueDay: src.dueDay };
    }
    return { month: addMonths(ym, 1), dueDay: src.dueDay || 0 };
  }
  const firstDueDate = (src, dateISO) => { const d = firstDue(src, dateISO); return d.dueDay ? onDay(d.month, d.dueDay) : null; };
  // Kỳ kiểm kê đang chứa một ngày: sau ngày kiểm kê trước tới hết ngày kiểm kê này.
  function cycleOf(src, dateISO) {
    const ym = monthOf(dateISO), end = dateISO <= onDay(ym, src.stmtDay) ? ym : addMonths(ym, 1);
    return { from: addDays(onDay(addMonths(end, -1), src.stmtDay), 1), to: onDay(end, src.stmtDay) };
  }

  /* ---------- Lãi, phí trả góp ----------
     rates: số kỳ -> % mỗi tháng.
     flat    phí mỗi kỳ = gốc ban đầu x %, gốc chia đều (SPayLater; lãi trả góp thẻ)
     upfront tổng phí = gốc x % x số kỳ, thu hết ở kỳ đầu, có mức tối thiểu (phí trả góp thẻ)
     emi     trả đều mỗi kỳ, lãi tính trên dư nợ còn lại
     reduce  gốc chia đều, lãi tính trên dư nợ còn lại nên số trả giảm dần
     daily   SEasy: % là lãi quy đổi trên số vay ban đầu (con số app hiện ra). Lãi thật tính theo từng ngày trên dư nợ,
             mỗi kỳ trả bằng nhau, kỳ cuối gánh phần lệch. when = { date, dueDay } để đếm số ngày. */
  const payOf = (amount, r, n) => (r ? amount * r / (1 - Math.pow(1 + r, -n)) : amount / n);
  // Lãi quy đổi % mỗi tháng -> lãi thật mỗi tháng. Lãi năm thường là số tròn (65%) nên ưu tiên số tròn nếu khớp 2 chữ số lẻ.
  function trueRate(rate, n) {
    const flat = r => (payOf(1, r, n) * n - 1) / n * 100;
    let lo = 0, hi = 1;
    for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (flat(mid) < rate) lo = mid; else hi = mid; }
    const round = Math.round(lo * 1200) / 1200;
    return flat(round).toFixed(2) === rate.toFixed(2) ? round : lo;
  }
  function dailyItems(amount, n, firstMonth, rate, when) {
    const r = trueRate(rate, n), pay = Math.ceil(payOf(amount, r, n) - 1e-6), known = when && when.date && when.dueDay;
    let bal = amount, prev = known ? when.date : '';
    return Array.from({ length: n }, (_, k) => {
      const month = addMonths(firstMonth, k), due = known ? onDay(month, when.dueDay) : '';
      const fee = Math.round(known ? bal * r * 12 / 365 * Math.max(0, daysBetween(prev, due)) : bal * r);
      const principal = k === n - 1 ? bal : pay - fee;
      bal -= principal; prev = due;
      return { month, amount: principal + fee, paid: false, ...(fee ? { fee } : {}) };
    });
  }
  function buildItems(fees, amount, n, firstMonth, rate, when) {
    if (!rate) return splitInstallments(amount, n, firstMonth);
    if (fees && fees.type === 'daily') return dailyItems(amount, n, firstMonth, rate, when);
    const r = rate / 100, type = fees ? fees.type : 'flat', each = Math.round(amount / n);
    const annuity = amount * r / (1 - Math.pow(1 + r, -n));
    const upfront = Math.max(n > 1 && fees && fees.min ? fees.min : 0, Math.round(amount * r * n));
    let bal = amount;
    return Array.from({ length: n }, (_, k) => {
      const last = k === n - 1;
      const interest = Math.round(bal * r);
      const fee = type === 'upfront' ? (k ? 0 : upfront) : type === 'flat' ? Math.round(amount * r) : interest;
      const principal = last ? bal : type === 'emi' ? Math.round(annuity) - interest : each;
      bal -= principal;
      return { month: addMonths(firstMonth, k), amount: principal + fee, paid: false, ...(fee ? { fee } : {}) };
    });
  }
  const rateOf = (fees, n) => (fees && fees.rates[n] !== undefined ? fees.rates[n] : 0);
  // "2,95" hay "2.95" -> 2.95; ngoài 0-20 thì NaN
  function parseRate(text) {
    const s = String(text).trim().replace('%', '').replace(',', '.');
    if (!s) return 0;
    const v = /^\d{1,2}(\.\d{1,4})?$/.test(s) ? Number(s) : NaN;
    return v >= 0 && v <= 20 ? v : NaN;
  }
  const formatRate = v => String(v || 0).replace('.', ',');
  // "3: 1,08; 6: 0,9" -> { 3: 1.08, 6: 0.9 }; sai thì null
  function parseRates(text) {
    const out = {};
    for (const part of String(text).split(/[;\n]/).map(x => x.trim()).filter(Boolean)) {
      const m = part.match(/^(\d{1,2})\s*[:=]\s*(.+)$/), v = m ? parseRate(m[2]) : NaN;
      if (!m || Number(m[1]) < 1 || Number(m[1]) > 60 || Number.isNaN(v)) return null;
      out[Number(m[1])] = v;
    }
    return Object.keys(out).length ? out : null;
  }
  const formatRates = rates => Object.keys(rates).map(Number).sort((a, b) => a - b).map(n => `${n}: ${formatRate(rates[n])}`).join('; ');

  // Biểu phí tra ngày 30/11/2026. Đổi được trong Cài đặt > Nguồn tiền.
  const TCB = [3, 6, 9, 12, 18, 24, 36, 48], zip = list => Object.assign({ 1: 0 }, Object.fromEntries(TCB.map((n, i) => [n, list[i]])));
  const PRESETS = {
    spaylater: { name: 'SPayLater', fees: { type: 'flat', rates: { 1: 0, 2: 2.95, 3: 2.95, 6: 2.95, 12: 2.95 } } },
    seasy: { name: 'SEasy (65%/năm)', fees: { type: 'daily', rates: { 3: 3.67, 6: 3.3, 9: 3.22, 12: 3.22 } } },
    tcb1fee: { name: 'Techcombank nhóm 1, trả phí một lần', fees: { type: 'upfront', rates: zip([1.08, 0.9, 0.85, 0.7, 0.74, 0.75, 0.77, 0.78]), min: 150000 } },
    tcb1rate: { name: 'Techcombank nhóm 1, trả lãi hằng tháng', fees: { type: 'flat', rates: zip([1.94, 1.73, 1.73, 1.62, 1.67, 1.67, 1.67, 1.67]) } },
    tcb2fee: { name: 'Techcombank nhóm 2, trả phí một lần', fees: { type: 'upfront', rates: zip([1.31, 1.25, 1.25, 1.26, 1.37, 1.37, 1.37, 1.38]), min: 150000 } },
    tcb2rate: { name: 'Techcombank nhóm 2, trả lãi hằng tháng', fees: { type: 'flat', rates: zip([2.69, 2.52, 2.52, 2.5, 2.53, 2.53, 2.53, 2.53]) } }
  };
  const copyFees = key => JSON.parse(JSON.stringify(PRESETS[key].fees));
  // Đặt sẵn biểu phí cho dữ liệu cũ. Chạy một lần, không đụng tới khoản đã ghi.
  function addFees(state) {
    if (state.feesSet) return false;
    state.srcs.forEach(s => {
      const n = plain(s.name).replace(/\s/g, ''), key = { spaylater: 'spaylater', seasy: 'seasy', thetindung: 'tcb1fee' }[n];
      if (s.later && !s.fees && key) s.fees = copyFees(key);
    });
    state.feesSet = true;
    return true;
  }
  // Bản trước hiểu nhầm % của SEasy là lãi trên dư nợ. Đổi cách tính một lần, giữ những % đã tự sửa.
  function fixSeasy(state) {
    if (state.easySet === 2) return false;
    const now = PRESETS.seasy.fees;
    state.srcs.forEach(s => {
      if (plain(s.name).replace(/\s/g, '') !== 'seasy' || !s.fees || s.fees.type === 'daily') return;
      const kept = Object.keys(s.fees.rates).filter(n => s.fees.rates[n] !== 3.22).map(n => [n, s.fees.rates[n]]);
      s.fees = { type: 'daily', rates: Object.assign({}, now.rates, Object.fromEntries(kept)) };
    });
    state.easySet = 2;
    return true;
  }

  const autoDebtIds = state => new Set(state.expenses.map(e => e.debtId).filter(Boolean));
  // Gom các kỳ của khoản mua trả sau thành hóa đơn theo nguồn tiền và ngày hạn, gồm cả hóa đơn đã trả.
  function bills(state) {
    const map = new Map();
    state.expenses.forEach(e => {
      const debt = e.debtId && state.debts.find(d => d.id === e.debtId);
      const src = debt && state.srcs.find(s => s.id === e.src);
      if (!src) return;
      debt.items.forEach(item => {
        const date = dueDate(debt, item), key = `${src.id}|${date || item.month}`;
        if (!map.has(key)) map.set(key, { key, src: src.id, name: src.name, date, month: item.month, total: 0, left: 0, refs: [], settled: true });
        const b = map.get(key);
        b.total += item.amount; b.left += item.paid ? 0 : item.amount; b.refs.push(item);
        if (!debt.doneAt) b.settled = false;
      });
    });
    return [...map.values()].map(b => Object.assign(b, { paid: b.refs.every(i => i.paid), done: b.refs.filter(i => i.paid).length }))
      .sort((a, b) => (a.date || a.month + '-31').localeCompare(b.date || b.month + '-31') || a.name.localeCompare(b.name));
  }
  /* Khoản trả xong nằm ở trang Đã thanh toán 1 ngày rồi ẩn hẳn (gone). Vẫn giữ trong dữ liệu vì ngân sách của tháng
     phải trừ cả những kỳ đã trả. Bỏ tích một kỳ thì thành nợ bình thường. Trả về id các khoản vừa xong và có đổi gì không. */
  const DAY = 86400000;
  function settle(state, now) {
    const fresh = [];
    let changed = false;
    state.debts.forEach(d => {
      if (!d.items.length || d.items.some(i => !i.paid)) {
        if (d.doneAt) { delete d.doneAt; delete d.gone; changed = true; }
        return;
      }
      if (!d.doneAt || d.doneAt > now) { if (!d.doneAt) fresh.push(d.id); d.doneAt = now; changed = true; }
      if (!d.gone && now - d.doneAt >= DAY) { d.gone = true; changed = true; }
    });
    return { fresh, changed };
  }
  // Đánh dấu một kỳ đã trả hay chưa, kèm lúc đánh dấu để lưu vết.
  function setPaid(item, on, now) {
    item.paid = on;
    if (!on) delete item.paidAt; else if (!item.paidAt) item.paidAt = now;
  }
  // Lịch sử các khoản đã trả xong và đã ẩn: gom theo tháng trả xong, mới nhất trước.
  function paidHistory(state) {
    const done = state.debts.filter(d => d.gone).sort((a, b) => b.doneAt - a.doneAt), months = [];
    done.forEach(d => {
      const m = monthOf(toISO(new Date(d.doneAt))), t = debtTotals(d);
      let g = months.find(x => x.month === m);
      if (!g) months.push(g = { month: m, total: 0, fee: 0, list: [] });
      g.total += t.total; g.fee += t.fee || 0; g.list.push({ debt: d, total: t.total, fee: t.fee || 0 });
    });
    return { months, count: done.length, total: sum(months.map(m => m.total)), fee: sum(months.map(m => m.fee)) };
  }
  const hoursLeft = (debt, now) => Math.max(0, Math.ceil((debt.doneAt + DAY - now) / 3600000));
  const billOverdue = (b, todayISO) => !b.paid && (b.date ? b.date < todayISO : b.month < monthOf(todayISO));

  // Dữ liệu cũ chưa có quy tắc: đặt sẵn cho SPayLater, SEasy và thêm Thẻ tín dụng. Chạy một lần.
  function addBillingRules(state) {
    if (state.rulesSet) return false;
    state.srcs.forEach(s => {
      const n = plain(s.name).replace(/\s/g, '');
      if (!s.later || s.rule) return;
      if (n === 'spaylater') Object.assign(s, { dueDay: 10, rule: 'cycle', stmtDay: 24 });
      if (n === 'seasy') { s.rule = 'same'; delete s.dueDay; }
    });
    if (!state.srcs.some(s => plain(s.name).replace(/\s/g, '') === 'thetindung') && !state.srcs.some(s => s.id === 's6')) state.srcs.push({ id: 's6', name: 'Thẻ tín dụng', later: true, dueDay: 5, rule: 'cycle', stmtDay: 20 });
    state.rulesSet = true;
    return true;
  }

  const expensesIn = (state, ym) => state.expenses.filter(e => monthOf(e.date) === ym);

  // Ngày hạn của một kỳ nợ; null nếu khoản nợ không đặt ngày.
  const dueDate = (debt, item) => (debt.dueDay ? onDay(item.month, debt.dueDay) : null);
  function isOverdue(debt, item, todayISO) {
    if (item.paid) return false;
    const d = dueDate(debt, item);
    return d ? d < todayISO : item.month < monthOf(todayISO);
  }

  function dueIn(state, ym) {
    const out = [];
    state.debts.forEach(debt => debt.items.forEach((item, index) => {
      if (item.month === ym) out.push({ debt, item, index, date: dueDate(debt, item) });
    }));
    return out.sort((a, b) => (a.date || '9').localeCompare(b.date || '9'));
  }

  const isLater = (state, srcId) => {
    const s = state.srcs.find(x => x.id === srcId);
    return Boolean(s && s.later);
  };

  function summary(state, ym, todayISO) {
    const plan = state.months[ym] || null;
    const expenses = expensesIn(state, ym);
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

  /* ---------- Khoản thu ----------
     Khoản thu nằm trong kế hoạch của tháng (months[ym].incomes) và đều cộng vào thu nhập của tháng đó (hàm summary). Có hai loại:
     - không ghi ngày: thu nhập dự kiến của cả tháng, nhập ở form Sửa thu nhập và tiết kiệm (ví dụ Lương);
     - có ngày (date) và mã (id): khoản thu ghi theo ngày, do Trợ lý AI hoặc form Ghi khoản thu ghi vào. */
  const fixedIncomes = plan => (plan ? plan.incomes.filter(i => !i.date) : []);
  const datedIncomes = plan => (plan ? plan.incomes.filter(i => i.date) : []);
  // Kế hoạch có phần nhập tay (thu nhập dự kiến hoặc số để dành), hay chỉ gồm các khoản thu ghi theo ngày.
  const hasFixedPlan = plan => Boolean(plan) && (plan.saving > 0 || plan.incomes.some(i => !i.date));
  // Tìm khoản thu theo mã: { ym, k, item }. Không thấy thì null.
  function findIncome(state, id) {
    if (!id) return null;
    for (const ym of Object.keys(state.months)) {
      const k = state.months[ym].incomes.findIndex(i => i.id === id);
      if (k >= 0) return { ym, k, item: state.months[ym].incomes[k] };
    }
    return null;
  }
  // Bỏ khoản thu thứ k của một tháng, trả về khoản vừa bỏ. Tháng không còn khoản thu nào và không để dành gì
  // thì bỏ luôn kế hoạch của tháng, để tháng đó trở lại là "chưa có kế hoạch".
  function removeIncome(state, ym, k) {
    const p = state.months[ym];
    if (!p || !p.incomes[k]) return null;
    const gone = p.incomes.splice(k, 1)[0];
    if (!p.incomes.length && !p.saving) delete state.months[ym];
    return gone;
  }
  /* Ghi một khoản thu ghi theo ngày { id, name, amount, date } vào đúng tháng của ngày đó: thêm mới, hoặc thay cho khoản cùng mã.
     Sửa ngày sang tháng khác thì khoản đó chuyển sang tháng mới. Tháng chưa có kế hoạch thì lập kế hoạch chỉ gồm khoản này.
     Trả về tháng của khoản thu. */
  function putIncome(state, x) {
    const ym = monthOf(x.date), next = { name: x.name, amount: x.amount, date: x.date, id: x.id }, old = findIncome(state, x.id);
    if (old && old.ym === ym) { state.months[ym].incomes[old.k] = next; return ym; }
    if (old) removeIncome(state, old.ym, old.k);
    if (!state.months[ym]) state.months[ym] = { incomes: [], saving: 0 };
    state.months[ym].incomes.push(next);
    return ym;
  }
  /* Đặt số tiết kiệm (số để dành) của một tháng. Số này nằm trong kế hoạch tháng và được trừ khỏi phần để chi tiêu.
     Tháng chưa có kế hoạch thì lập kế hoạch chỉ gồm số này. Đặt về 0 mà tháng không có khoản thu nào thì bỏ luôn kế hoạch,
     để tháng đó trở lại là "chưa có kế hoạch", giống lúc xóa khoản thu cuối cùng (hàm removeIncome). */
  function setSaving(state, ym, amount) {
    const p = state.months[ym];
    if (!p) { if (amount > 0) state.months[ym] = { incomes: [], saving: amount }; return; }
    p.saving = amount;
    if (!p.incomes.length && !p.saving) delete state.months[ym];
  }
  // Chép phần nhập tay của kế hoạch tháng `from` sang tháng `to`: thu nhập dự kiến và số để dành.
  // Khoản thu ghi theo ngày của tháng cũ không chép theo; khoản thu ghi theo ngày đang có ở tháng mới thì giữ nguyên.
  function copyPlan(state, from, to) {
    const src = state.months[from];
    if (!src || from === to) return false;
    state.months[to] = { incomes: fixedIncomes(src).map(i => ({ name: i.name, amount: i.amount })).concat(datedIncomes(state.months[to])), saving: src.saving };
    return true;
  }

  function byCategory(state, ym) {
    const expenses = expensesIn(state, ym);
    return state.cats.map(cat => {
      const spent = sum(expenses.filter(e => e.cat === cat.id).map(e => e.amount));
      return { cat, spent, limit: cat.limit || 0, ratio: cat.limit ? spent / cat.limit : 0 };
    });
  }

  function byNeed(state, ym) {
    const expenses = expensesIn(state, ym);
    const pick = need => sum(expenses.filter(e => e.need === need).map(e => e.amount));
    return { can: pick('can'), muon: pick('muon') };
  }

  function lastMonths(state, ym, count) {
    const out = [];
    for (let i = count - 1; i >= 0; i--) {
      const month = addMonths(ym, -i);
      out.push({ month, total: sum(expensesIn(state, month).map(e => e.amount)) });
    }
    return out;
  }

  function debtTotals(debt) {
    const total = sum(debt.items.map(i => i.amount));
    const paid = sum(debt.items.filter(i => i.paid).map(i => i.amount));
    return { total, paid, left: total - paid, fee: sum(debt.items.map(i => i.fee || 0)) };
  }

  // Chữ thường, bỏ dấu, để tìm "ca phe" ra "Cà phê".
  const plain = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[đĐ]/g, 'd').toLowerCase();

  function dayTotals(state, ym) {
    const out = {};
    expensesIn(state, ym).forEach(e => { out[e.date] = (out[e.date] || 0) + e.amount; });
    return out;
  }

  // So tổng chi tới hôm nay với cùng số ngày của tháng trước. Trả null khi tháng trước chưa ghi gì.
  function vsLastMonth(state, todayISO) {
    const ym = monthOf(todayISO), day = Number(todayISO.slice(8)), prev = addMonths(ym, -1);
    const upTo = (m, d) => sum(expensesIn(state, m).filter(e => Number(e.date.slice(8)) <= d).map(e => e.amount));
    if (!expensesIn(state, prev).length) return null;
    return { now: upTo(ym, day), before: upTo(prev, day) };
  }

  // Khoản cố định đã tới ngày trong tháng này mà chưa ghi hay bỏ qua.
  function recursDue(state, todayISO) {
    const ym = monthOf(todayISO);
    return state.recurs.filter(x => x.done < ym && onDay(ym, x.day) <= todayISO).map(x => ({ recur: x, date: onDay(ym, x.day) })).sort((a, b) => a.date.localeCompare(b.date));
  }

  function goalInfo(goal, ym) {
    const saved = sum(goal.log.map(x => x.amount));
    const left = Math.max(0, goal.target - saved);
    const idx = m => Number(m.slice(0, 4)) * 12 + Number(m.slice(5));
    const months = goal.deadline ? Math.max(0, idx(goal.deadline) - idx(ym) + 1) : 0;
    return { saved, left, months, perMonth: months ? Math.ceil(left / months / 1000) * 1000 : 0, thisMonth: sum(goal.log.filter(x => monthOf(x.date) === ym).map(x => x.amount)) };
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

    const isDay = v => Number.isInteger(v) && v >= 1 && v <= 31;
    const day = v => (v === undefined || v === null ? {} : isDay(v) ? { dueDay: v } : fail('ngày đến hạn'));

    const rule = s => (s.rule === 'same' ? { rule: 'same' } : s.rule === 'cycle' ? (isDay(s.stmtDay) && isDay(s.dueDay) ? { rule: 'cycle', stmtDay: s.stmtDay } : fail('ngày kiểm kê')) : {});

    const isRate = v => typeof v === 'number' && v >= 0 && v <= 20;
    const cleanFees = x => {
      if (!x) return {};
      if (!['flat', 'upfront', 'emi', 'reduce', 'daily'].includes(x.type) || !x.rates || typeof x.rates !== 'object') fail('cách tính phí');
      const rates = {};
      Object.keys(x.rates).forEach(n => { if (!/^([1-9]|[1-5]\d|60)$/.test(n) || !isRate(x.rates[n])) fail('biểu phí'); rates[n] = x.rates[n]; });
      return { fees: { type: x.type, rates, ...(x.min ? { min: money(x.min, 'phí tối thiểu') } : {}) } };
    };

    if (!raw || typeof raw !== 'object' || raw.v !== 1) fail('không nhận ra phiên bản');
    const cats = unique(list(raw.cats, 'danh mục').map(c => ({ id: id(c.id, 'danh mục'), name: str(c.name, 'tên danh mục'), limit: money(c.limit || 0, 'hạn mức') })), 'danh mục');
    const srcs = unique(list(raw.srcs, 'nguồn tiền').map(s => ({ id: id(s.id, 'nguồn tiền'), name: str(s.name, 'tên nguồn tiền'), later: Boolean(s.later), ...day(s.dueDay), ...rule(s), ...cleanFees(s.fees) })), 'nguồn tiền');
    if (!cats.length || !srcs.length) fail('cần ít nhất một danh mục và một nguồn tiền');
    const debts = unique(list(raw.debts, 'khoản nợ').map(d => ({
      id: id(d.id, 'khoản nợ'), name: str(d.name, 'tên khoản nợ'), ...day(d.dueDay),
      items: list(d.items, 'kỳ trả').map(i => ({ month: month(i.month, 'kỳ trả'), amount: money(i.amount, 'kỳ trả'), paid: Boolean(i.paid), ...(i.paid && Number.isSafeInteger(i.paidAt) && i.paidAt > 0 ? { paidAt: i.paidAt } : {}), ...(i.fee ? { fee: Math.min(money(i.fee, 'phí kỳ trả'), i.amount) } : {}) })),
      ...(d.rate ? { rate: isRate(d.rate) ? d.rate : fail('lãi khoản nợ') } : {}),
      ...(srcs.some(s => s.id === d.src) ? { src: d.src } : {}), ...(/^\d{4}-\d{2}-\d{2}$/.test(d.date || '') ? { date: d.date } : {}),
      ...(Number.isSafeInteger(d.doneAt) && d.doneAt > 0 ? { doneAt: d.doneAt, ...(d.gone === true ? { gone: true } : {}) } : {})
    })), 'khoản nợ');
    const months = {}, incomeIds = new Set();
    const realDate = v => typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(v) && Number(v.slice(8)) >= 1 && Number(v.slice(8)) <= daysInMonth(v.slice(0, 7));
    Object.keys(raw.months && typeof raw.months === 'object' ? raw.months : fail('thiếu kế hoạch tháng')).forEach(k => {
      const p = raw.months[k], ym = month(k, 'kế hoạch');
      months[ym] = {
        incomes: list(p.incomes, 'khoản thu').map(i => {
          const out = { name: str(i.name, 'tên khoản thu'), amount: money(i.amount, 'khoản thu') };
          // Khoản thu ghi theo ngày (phần thêm sau) phải có đủ: ngày có thật nằm trong đúng tháng này, và mã hợp lệ chưa trùng.
          // Thiếu một trong hai thì bỏ cả ngày lẫn mã: khoản thu vẫn ở lại tháng này và vẫn được cộng vào thu nhập, như một khoản nhập tay.
          if (realDate(i.date) && i.date.slice(0, 7) === ym && typeof i.id === 'string' && /^[\w-]{1,60}$/.test(i.id) && !incomeIds.has(i.id)) {
            incomeIds.add(i.id); out.date = i.date; out.id = i.id;
          }
          return out;
        }),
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
    // Phần thêm sau, file sao lưu cũ có thể chưa có.
    const opt = (v, name) => (v === undefined ? [] : list(v, name));
    const goals = unique(opt(raw.goals, 'quỹ').map(g => ({
      id: id(g.id, 'quỹ'), log: list(g.log, 'góp quỹ').map(x => ({ date: date(x.date), amount: Number.isSafeInteger(x.amount) ? x.amount : fail('số tiền ở quỹ') })),
      name: str(g.name, 'tên quỹ'), target: money(g.target, 'quỹ') || fail('số tiền quỹ'), deadline: g.deadline ? month(g.deadline, 'quỹ') : ''
    })), 'quỹ');
    const recurs = unique(opt(raw.recurs, 'khoản cố định').map(x => ({
      id: id(x.id, 'khoản cố định'), name: str(x.name, 'tên khoản cố định'), amount: money(x.amount, 'khoản cố định'),
      cat: cats.some(c => c.id === x.cat) ? x.cat : fail('khoản cố định có danh mục lạ'), src: srcs.some(s => s.id === x.src) ? x.src : fail('khoản cố định có nguồn tiền lạ'),
      need: x.need === 'muon' ? 'muon' : 'can', day: isDay(x.day) ? x.day : fail('ngày khoản cố định'), done: month(x.done, 'khoản cố định')
    })), 'khoản cố định');
    const out = { v: 1, cats, srcs, months, expenses, debts, goals, recurs };
    if (raw.rulesSet) out.rulesSet = true;
    if (raw.feesSet) out.feesSet = true;
    if (raw.easySet) out.easySet = raw.easySet === 2 ? 2 : true;
    return out;
  }

  function defaults() {
    return {
      v: 1,
      cats: ['Ăn uống', 'Đi lại', 'Hóa đơn', 'Mua sắm', 'Giải trí', 'Sức khỏe', 'Gia đình', 'Khác'].map((name, i) => ({ id: 'c' + (i + 1), name, limit: 0 })),
      srcs: [
        { id: 's1', name: 'Tiền mặt', later: false }, { id: 's2', name: 'Chuyển khoản', later: false },
        { id: 's3', name: 'Thẻ', later: false }, { id: 's4', name: 'SPayLater', later: true, dueDay: 10, rule: 'cycle', stmtDay: 24, fees: copyFees('spaylater') }, { id: 's5', name: 'SEasy', later: true, rule: 'same', fees: copyFees('seasy') },
        { id: 's6', name: 'Thẻ tín dụng', later: true, dueDay: 5, rule: 'cycle', stmtDay: 20, fees: copyFees('tcb1fee') }
      ],
      months: {}, expenses: [], debts: [], goals: [], recurs: [], rulesSet: true, feesSet: true, easySet: 2
    };
  }

  root.Calc = { toISO, monthOf, addMonths, daysInMonth, parseMoney, splitInstallments, dueIn, isLater, summary, byCategory, byNeed, lastMonths, debtTotals, cleanState, defaults, sum, expensesIn, dueDate, isOverdue, daysBetween, plain, dayTotals, vsLastMonth, recursDue, goalInfo, onDay, addDays, firstDue, firstDueDate, cycleOf, autoDebtIds, bills, billOverdue, addBillingRules, buildItems, rateOf, parseRate, formatRate, parseRates, formatRates, PRESETS, addFees, fixSeasy, trueRate, settle, hoursLeft, setPaid, paidHistory, fixedIncomes, datedIncomes, hasFixedPlan, putIncome, findIncome, removeIncome, copyPlan, setSaving };
})(globalThis);
