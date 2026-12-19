/* Модель цикла: день 1 = отмеченная зима, рост дня до следующей зимы, осень сдвигает прогноз врат (агент «цикл»).
 * Чистая логика без DOM (проверка: node web/test/cycle-test.js). Правила — design/ui-redesign.md, «Логика цикла»:
 * - Начала циклов: первый день каждой серии подряд отмеченной «зимы» ∪ lastStart из настроек (если этот день
 *   не отмечен другим сезоном и рядом нет явной отметки зимы, см. starts). Начала ближе 15 дней сливаются — берётся раннее.
 * - День цикла = дней от последнего начала + 1, растёт без переноса до следующего начала (может быть «д31 из 28»).
 * - Текущий цикл: прогноз длины = cycleLen; отмечена осень (первый день осени с номером > bleedLen) → длина =
 *   день первой осени + 11 (осень 12 дней), пределы 21…45; врата в зиму — последний день прогноза.
 * - Цикл затянулся (сегодня день > прогноза): дни после прогноза — осень без врат, следующий цикл — с завтрашнего дня.
 * - Закрытые циклы — сезоны по фактической длине (длиннее 45 дней — пропуск отметок: повторы cycleLen от начала).
 * - До первого начала — экстраполяция назад длиной cycleLen; после текущего цикла — повторы cycleLen. */
const CycleModel = (() => {
  const MS = 864e5, MERGE = 15, AUTUMN = 12, MINL = 21, MAXL = 45;
  const ORD = ['winter', 'spring', 'summer', 'autumn'];
  const ms = s => Date.parse(s + 'T00:00:00Z');
  const diff = (a, b) => Math.round((ms(a) - ms(b)) / MS);
  const add = (iso, k) => new Date(ms(iso) + k * MS).toISOString().slice(0, 10);
  const isISO = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const lens = base => ({ L0: +(base && base.cycleLen) || 28, B: +(base && base.bleedLen) || 5 });

  /** Сезон/врата/зал дня cd в цикле длины L (те же формулы, что были в info). */
  function phase(cd, L, B) {
    const ov = L - 14;
    const season = cd <= B ? 'winter' : cd < ov - 2 ? 'spring' : cd <= ov + 2 ? 'summer' : 'autumn';
    const first = { spring: B + 1, summer: ov - 2, autumn: ov + 3 };
    const gate = cd === L ? 'winter' : cd === first[season] ? season : null;
    const ch = season === 'winter' ? Math.min(Math.round((cd - 1) * 4 / Math.max(B - 1, 1)), 4) : null;
    const chamber = ch == null ? null : (typeof CHAMBERS !== 'undefined' ? CHAMBERS[ch] : ch);
    return { cd, L, season, gate, chamber, bounds: [B, ov - 3 - B, 5, L - (ov + 2)], idx: ORD.indexOf(season), future: false };
  }

  /** Начала циклов (отсортированы). Отметки позже todayIso не учитываются.
   * lastStart из настроек — «догадка»: выпадает, если день отмечен не зимой, или если явное начало по отметкам
   * стоит после него на bleedLen…14 дней (это уже не те же месячные — отметка главнее). Начало по отметке
   * внутри bleedLen после lastStart — те же месячные, остаётся раннее (lastStart). */
  function starts(base, feel, todayIso) {
    feel = feel || {}; const { B } = lens(base), ok = d => isISO(d) && (!todayIso || d <= todayIso);
    const marks = Object.keys(feel).filter(d => feel[d] === 'winter' && ok(d) && feel[add(d, -1)] !== 'winter');
    const cand = marks.slice();
    // prevStart — прошлое начало из настроек (setFeel сохраняет его, когда отметка зимы переносит lastStart), правила те же
    [base && base.lastStart, base && base.prevStart].forEach(ls => {
      if (ok(ls) && (!feel[ls] || feel[ls] === 'winter') && !marks.some(d => { const k = diff(d, ls); return k >= B && k < MERGE; })) cand.push(ls);
    });
    cand.sort();
    const out = [];
    for (const d of cand) if (!out.length || diff(d, out[out.length - 1]) >= MERGE) out.push(d);
    return out;
  }

  /** Структура цикла на сегодня: начала, текущий цикл, прогноз длины, затянулся ли, начало следующего. */
  function build(base, feel, todayIso) {
    feel = feel || {}; const { L0, B } = lens(base), st = starts(base, feel, todayIso);
    const m = { L0, B, st, today: todayIso, anchor: isISO(base && base.lastStart) ? base.lastStart : todayIso, cache: new Map() };
    if (!st.length) return m;
    // отметок зимы нет дольше 45 дней — это не затянувшийся цикл, а пропуск отметок: дальше повторы cycleLen (виртуальные начала)
    m.real = st[st.length - 1];
    while (diff(todayIso, st[st.length - 1]) + 1 > MAXL) st.push(add(st[st.length - 1], L0));
    const open = st[st.length - 1];
    const aut = Object.keys(feel).filter(d => feel[d] === 'autumn' && isISO(d) && d >= open && d <= todayIso && diff(d, open) + 1 > B).sort()[0];
    m.open = open; m.autumn = aut || null;
    m.len = aut ? clamp(diff(aut, open) + 1 + AUTUMN - 1, MINL, MAXL) : L0;
    m.stretched = diff(todayIso, open) + 1 > m.len;
    m.next = m.stretched ? add(todayIso, 1) : add(open, m.len);
    m.gate = m.stretched ? null : add(open, m.len - 1);   // врата в зиму текущего цикла
    return m;
  }

  let memo = null;
  function model(base, feel, todayIso) {
    const key = [base && base.lastStart, base && base.prevStart, base && base.cycleLen, base && base.bleedLen, todayIso].join('|');
    if (memo && memo.key === key && memo.feel === feel) return memo.m;
    const fs = JSON.stringify(feel || {});
    if (memo && memo.key === key && memo.fs === fs) { memo.feel = feel; return memo.m; }
    memo = { key, feel, fs, m: build(base, feel, todayIso) };
    return memo.m;
  }

  function compute(iso, m) {
    const { L0, B, st } = m;
    if (!st.length) {   // ни одного начала: старый расчёт по модулю от lastStart
      const n = diff(iso, m.anchor), r = phase(((n % L0) + L0) % L0 + 1, L0, B);
      r.future = n >= L0 * Math.ceil((diff(m.today, m.anchor) + 1) / L0);
      return r;
    }
    if (iso < st[0]) { const n = diff(iso, st[0]); return phase(((n % L0) + L0) % L0 + 1, L0, B); }
    if (iso >= m.next) { const r = phase(diff(iso, m.next) % L0 + 1, L0, B); r.future = true; return r; }
    let k = st.length - 1; while (st[k] > iso) k--;
    const cd = diff(iso, st[k]) + 1;
    if (k < st.length - 1) {
      const len = diff(st[k + 1], st[k]);
      return len > MAXL ? phase((cd - 1) % L0 + 1, L0, B) : phase(cd, len, B);
    }
    const r = phase(cd, m.len, B);
    if (m.stretched && cd >= m.len) { r.gate = null; if (cd > m.len) { r.season = 'autumn'; r.idx = 3; r.chamber = null; } }
    return r;
  }

  /** То же, что info(): { cd, L, season, gate, chamber, bounds, idx, future }. */
  function dayInfo(iso, base, feel, todayIso) {
    const m = model(base, feel, todayIso);
    let r = m.cache.get(iso);
    if (!r) { r = compute(iso, m); m.cache.set(iso, r); }
    return r;
  }

  /** Текущий цикл: { start, len, gate (дата врат в зиму или null), next, stretched, autumn }. */
  function current(base, feel, todayIso) {
    const m = model(base, feel, todayIso);
    return { start: m.open || null, real: !!m.open && m.open === m.real, len: m.len || m.L0, gate: m.gate || null, next: m.next || null, stretched: !!m.stretched, autumn: m.autumn || null, starts: m.st.slice() };
  }

  /** Отметки как границы, без миграции/перезаписи исходного словаря.
   * Совпавшие соседние отметки заполняют отрезок целиком. Между разными
   * ближайшими отметками одного цикла переход происходит в первый прогнозный
   * день правого сезона, либо на правой отметке, если прогноз такого дня нет.
   * Без двух границ сохраняем прежнее продление затянувшегося сезона. */
  function effective(iso, feel, todayIso, planned) {
    feel = feel || {};
    if (iso > todayIso) return planned(iso);
    const marked = d => ORD.includes(feel[d]);
    if (marked(iso)) return feel[iso];
    const marks = Object.keys(feel).filter(d => isISO(d) && marked(d) && d <= todayIso).sort();
    const ri = marks.findIndex(d => d > iso), right = marks[ri], left = ri < 0 ? marks.at(-1) : marks[ri - 1];
    if (left && right && feel[left] === feel[right]) return feel[left];
    if (left && right && diff(right, left) <= MAXL) {
      for (let d = add(left, 1); d <= iso; d = add(d, 1)) if (planned(d) === feel[right]) return feel[right];
      return feel[left];
    }
    const s = planned(iso), previous = ORD[(ORD.indexOf(s) + 3) % 4];
    if (right && feel[right] === previous) {
      for (let d = add(iso, 1); d <= right && diff(d, iso) <= MAXL; d = add(d, 1)) {
        if (planned(d) !== s) break;
        if (d === right) return previous;
      }
    }
    return s;
  }
  function transition(iso, feel, todayIso, planned, override) {
    if (override === 'on') return true;
    if (override === 'off' || (iso <= todayIso && ORD.includes((feel || {})[iso]))) return false;
    return effective(add(iso, -1), feel, todayIso, planned) !== effective(iso, feel, todayIso, planned);
  }

  return { starts, dayInfo, current, phase, effective, transition, MERGE, AUTUMN, MINL, MAXL };
})();
