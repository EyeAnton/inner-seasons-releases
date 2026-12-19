/* Экран записи #composer — отдельный полноэкранный слой (--z-screen): над экранами, под шторками #layer.
   Не живёт в #layer и не трогается render(): медиатор и «Отменить запись?» открываются шторкой ПОВЕРХ,
   черновик под ними цел. API: openEntry(date, preset, opts) — opts.mode 'write' | 'send';
   closeComposer(force) — с непустым черновиком спрашивает «Отменить запись?»; composerOpen().
   Клавиатура: высота экрана = visualViewport.height (в WebView с adjustResize окно ужимается само — это innerHeight),
   --kb = на сколько видимая часть стала ниже полной; нижняя панель (теги + отправка) всегда над клавиатурой. */
const TG_SHORT = ['Тихое', 'Лёгкое', 'К людям', 'Трудное'];
const CENTERS = [['thoughts', 'О чём я думаю?', 'Мои мысли'], ['feelings', 'Что я чувствую?', 'Мои чувства'], ['body', 'Что я ощущаю в теле?', 'Мои ощущения']];
const MOOD_TAGS = ['Бодрость', 'Спокойствие', 'Нежность', 'Тяжесть', 'Боль'];

/* ================= чистая логика (без DOM; тест — web/test/composer-test.js) ================= */
/** Запись приватная: у неё — выключено «Поделиться», у него — «Только мне». */
const composerPriv = (her, st) => her ? !st.share : st.vis === 'private';
/** Состояние черновика → { note, priv } или { error }. ctx: { date, role, now }. */
function composerBuildNote(st, ctx) {
  const text = String(st.text || '').trim(), c = {};
  CENTERS.forEach(([k]) => { const v = String((st.centers || {})[k] || '').trim(); if (v) c[k] = v; });
  const moods = composerMoods(st), tags = [...new Set([...(st.tags || []), ...moods.slice(1).map(i => MOOD_TAGS[i])])], mood = moods[0] ?? null, hasC = Object.keys(c).length > 0;
  if (!text && !tags.length && mood == null && !hasC) return { error: 'Добавь пару слов, тег или настроение' };
  const her = ctx.role === 'her', priv = composerPriv(her, st);
  const note = { date: ctx.date, text, tags, mood, role: ctx.role, created: ctx.now,
    ...(hasC ? { centers: { thoughts: c.thoughts || '', feelings: c.feelings || '', body: c.body || '' } } : {}),
    ...(her ? {} : { vis: st.vis === 'private' ? 'later' : st.vis }) };
  return { note, priv };
}
/** Нужна пауза медиатора: включён, запись уходит партнёру, в тексте есть резкость. */
const composerNeedsMediator = (note, priv, on, harsh) => !!on && !priv && !!note.text && harsh(note.text).length > 0;
/** Высота клавиатуры: полная высота окна минус видимая (adjustResize ужимает innerHeight, браузер — visualViewport). */
const composerKb = (full, inner, vv) => Math.max(0, Math.round(full - Math.min(inner, vv || inner)));
/** Есть что терять: текст, центры, настроение или теги помимо пресета. */
function composerDirty(st, preset) {
  if (!st) return false;
  if (String(st.text || '').trim() || composerMoods(st).length) return true;
  if (Object.values(st.centers || {}).some(v => String(v || '').trim())) return true;
  const base = preset ? [preset] : [];
  return st.tags.length !== base.length || st.tags.some(t => !base.includes(t));
}
/** Начальное состояние: пресет тега отмечен; в режиме «Отправить» делиться обязательно; opts.note — вернуть черновик. */
function composerInitState(her, preset, opts, partner) {
  const send = opts.mode === 'send', n = opts.note;
  if (n) return { text: n.text || '', tags: [...(n.tags || [])], mood: n.mood ?? null, centers: { ...(n.centers || {}) },
    share: !opts.priv && partner, vis: opts.priv ? 'private' : (n.vis === 'later' ? 'private' : n.vis || 'now') };
  return { text: '', tags: preset ? [preset] : [], mood: null, centers: {}, share: send || partner, vis: 'now' };
}
/** Keep the first mood in the legacy field. Additional choices use ordinary tags
 * so current Firestore rules and older clients keep all information readable. */
function composerMoods(st) {
  return [...new Set(Array.isArray(st.moods) ? st.moods : st.mood == null ? [] : [st.mood])]
    .filter(i => Number.isInteger(i) && i >= 0 && i < MOOD_TAGS.length);
}
function composerDateValid(v, now) {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && v <= now &&
    Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10) === v;
}
const composerDraftKeyFor = (uid, cid, r) => uid && cid && r ? 'is-note-draft-v1:' + JSON.stringify([uid, cid, r]) : '';
const composerDraftKey = () => composerDraftKeyFor(S.user?.uid, S.couple?.id, role());
function composerReadDraft() {
  const key = composerDraftKey();
  if (!key) return null;
  try {
    const d = JSON.parse(localStorage.getItem(key) || 'null');
    return d && d.v === 1 && d.st && composerDateValid(d.date, today()) ? d : null;
  } catch (e) { return null; }
}
function composerWriteDraft() {
  const key = composerDraftKey();
  if (!key) throw new Error('Нет активного аккаунта');
  const saved = { v: 1, id: String(Date.now()) + ':' + Math.random().toString(36).slice(2),
    date: CP.date, preset: CP.preset, mode: CP.mode, st: CP.st };
  localStorage.setItem(key, JSON.stringify(saved));
  return saved.id;
}
function composerRemoveDraft(id, key = composerDraftKey()) {
  if (!key) return;
  try {
    const last = JSON.parse(localStorage.getItem(key) || 'null');
    if (last && last.id === id) localStorage.removeItem(key);
  } catch (e) {}
}
function resumeComposerDraft() {
  const d = composerReadDraft();
  if (d) openEntry(d.date, d.preset, { mode: d.mode, draft: d });
}
function discardComposerDraft() {
  const d = composerReadDraft(), key = composerDraftKey();
  if (d) confirmSheet('Удалить черновик?', 'Запись не была опубликована. Черновик исчезнет с этого устройства.',
    'Удалить черновик', () => { composerRemoveDraft(d.id, key); render(); });
}
/** «Антон» → «Антону», «Лера» → «Лере», «Мария» → «Марии», «Андрей» → «Андрею»; не кириллица — как есть. */
function composerDative(name) {
  const s = String(name || '').trim().split(/\s+/)[0] || '';
  if (!/^[А-ЯЁ][а-яё]+$/.test(s)) return s;
  if (/ия$/.test(s)) return s.slice(0, -1) + 'и';
  if (/[ая]$/.test(s)) return s.slice(0, -1) + 'е';
  if (/[йь]$/.test(s)) return s.slice(0, -1) + 'ю';
  if (/[бвгджзклмнпрстфхцчшщ]$/.test(s)) return s + 'у';
  return s;
}

/* ================= экран ================= */
const CP = { open: false, st: null, date: null, preset: null, mode: 'write', draftId: null, busy: false, tg: -1, closeT: 0 };
const CPV = { full: 0, w: 0 };   // полная высота окна (без клавиатуры) при текущей ширине
const cpEl = () => document.getElementById('composer');
const composerOpen = () => CP.open;

function openEntry(date, preset, opts) {
  opts = opts || {};
  const el = cpEl(); if (!el) return;
  date = composerDateValid(date, today()) ? date : today();
  const send = opts.mode === 'send', partner = hasPartner();
  if (send && !partner) return toast('Сначала пригласи партнёра — Профиль → Партнёр');
  // уже пишем — не затираем черновик (например, пришло напоминание), просто возвращаем к тексту
  if (CP.open && !opts.note && !opts.draft && composerDirty(CP.st, CP.preset)) { closeSheet(); const t = $('#cmp-txt', el); t && t.focus(); return; }
  closeSheet();   // шторка поверх скрыла бы новый экран
  const her = role() === 'her';
  Object.assign(CP, { open: true, date, preset: opts.note ? null : (preset || null), mode: send ? 'send' : 'write', draftId: opts.draft?.id || null, busy: false, tg: -1,
    st: opts.draft ? { ...opts.draft.st, ...(send ? { share: true, vis: 'now' } : {}) } : composerInitState(her, preset, opts, partner) });
  clearTimeout(CP.closeT);
  el.innerHTML = composerHTML(her);
  el.className = 'on';
  composerBind(el);
  document.documentElement.classList.add('cmp-open');
  composerSync(); composerFit();
  const t = $('#cmp-txt', el); t.value = CP.st.text; composerGrow(t);
  CENTERS.forEach(([k]) => { const i = $(`[data-center="${k}"]`, el); if (i) i.value = CP.st.centers[k] || ''; });
  if (Object.values(CP.st.centers).some(Boolean)) $('.centers', el).open = true;
  typo(el);
  if (send) setTimeout(() => CP.open && t.focus(), 280);
}

function composerHTML(her) {
  const st = CP.st, send = CP.mode === 'send', pn = partnerName() || '';
  const title = send ? `Отправить ${esc(composerDative(pn) || 'партнёру')}` : her ? 'Как ты сегодня?' : 'Что ты заметил?';
  const share = her
    ? (hasPartner() ? `<div class="srow cmp-share"><div class="t"><b>Поделиться с партнёром</b><span>${send ? 'Запись уйдёт ' + esc(composerDative(pn) || 'ему') : 'Он увидит текст и теги'}</span></div><button class="sw ${st.share ? 'on' : ''}" id="cmp-share" role="switch" aria-checked="${!!st.share}" aria-label="Поделиться с партнёром" ${send ? 'disabled' : ''}></button></div>` : '')
    : `<div class="cmp-vis"><span class="cap">Когда ей показать</span><div class="seg">${[['now', 'Поделиться'], ['private', 'Только мне']].map(([k, l]) => `<button class="${st.vis === k ? 'on' : ''}" data-vis="${k}" ${send ? 'disabled' : ''}>${l}</button>`).join('')}</div><p class="small muted" id="cmp-vis-hint">${VIS_HINT[st.vis]}</p></div>`;
  return `<div class="cmp" role="dialog" aria-modal="true" aria-labelledby="cmp-ttl">
  <header class="cmp-top">
    <button class="icon-btn cmp-x" data-cmp="close" aria-label="Закрыть">${ic('x')}</button>
    <div class="cmp-ttl"><b id="cmp-ttl">${title}</b><label class="cmp-date" for="cmp-date"><span class="small muted">Дата записи</span><input id="cmp-date" type="date" max="${today()}" value="${CP.date}"></label></div>
    <span class="cmp-sp" aria-hidden="true"></span>
  </header>
  <div class="cmp-body">
    <details class="centers" open><summary class="cap">Три центра <span class="small muted">· только для тебя</span></summary>
      ${CENTERS.map(([k, l, ph]) => `<label class="small muted" for="cmp-c-${k}">${l}</label><input id="cmp-c-${k}" data-center="${k}" maxlength="200" placeholder="${ph}" autocomplete="off">`).join('')}</details>
    <label class="cap" for="cmp-txt">Что ещё хочу зафиксировать?</label>
    <textarea id="cmp-txt" class="cmp-txt" rows="4" placeholder="Можно оставить пустым"></textarea>
    <div class="cmp-sel chips" aria-label="Выбранные теги"></div>
    <div class="cmp-emotions"><span class="cap">Настроение</span><div class="moods">${MOODS.map(([icn, l], k) => `<button class="mood" data-mood="${k}" aria-pressed="false"><span>${ic(icn)}</span>${l}</button>`).join('')}</div></div>
    ${share}
  </div>
  <footer class="cmp-bar">
    ${TAG_GROUPS.map((g, gi) => `<div class="tgpanel" data-tp="${gi}"><div><div class="chips">${g.tags.map(t => tagChip(t, st.tags.includes(t), 'data-tag')).join('')}</div></div></div>`).join('')}
    <div class="tgwrap"><div class="tgbar"><button class="tgback" id="cmp-tgback" aria-label="Свернуть теги" tabindex="-1">${ic('back')}</button>${TAG_GROUPS.map((g, gi) => `<button class="tgbtn" data-tg="${gi}" aria-expanded="false" style="--g:var(--${g.k});--gA:var(--${g.k}A)"><i></i><span>${TG_SHORT[gi] || g.name}</span><em></em></button>`).join('')}</div>
      <button class="send cmp-send" data-cmp="save" aria-label="${send ? 'Отправить' : 'Сохранить'}">${ic(send ? 'send' : 'up')}</button></div>
  </footer></div>`;
}

/** Обработчики — делегированием на корне экрана: части перерисовываются без перепривязки. */
function composerBind(el) {
  if (el.dataset.bound) return; el.dataset.bound = '1';
  // кнопки не забирают фокус у поля: клавиатура не схлопывается, раскладка не прыгает и тап не теряется
  el.addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); });
  el.addEventListener('click', e => { const b = e.target.closest('button'); if (b && CP.open && !b.disabled) composerTap(b); });
  el.addEventListener('input', e => {
    const t = e.target; if (!CP.open) return;
    if (t.id === 'cmp-txt') { CP.st.text = t.value; composerGrow(t); composerReveal(t); }
    else if (t.dataset.center) CP.st.centers[t.dataset.center] = t.value;
  });
  el.addEventListener('change', e => {
    if (!CP.open || e.target.id !== 'cmp-date') return;
    if (!composerDateValid(e.target.value, today())) {
      e.target.value = CP.date; toast('Выбери сегодня или прошедший день'); return;
    }
    CP.date = e.target.value;
  });
  el.addEventListener('focusin', e => { if (e.target.id !== 'cmp-date' && /TEXTAREA|INPUT/.test(e.target.tagName)) setTimeout(() => composerReveal(e.target), 320); });
}
function composerTap(b) {
  const st = CP.st, d = b.dataset;
  if (d.cmp === 'close') return closeComposer();
  if (d.cmp === 'save') return composerSave();
  if (d.mood != null) { const x = +d.mood, selected = composerMoods(st); st.moods = selected.includes(x) ? selected.filter(i => i !== x) : [...selected, x]; st.mood = st.moods[0] ?? null; return composerSync(); }
  if (d.tg != null) { CP.tg = CP.tg === +d.tg ? -1 : +d.tg; return composerSync(); }
  if (b.id === 'cmp-tgback') { CP.tg = -1; return composerSync(); }
  if (d.tag != null) { const t = d.tag; st.tags = st.tags.includes(t) ? st.tags.filter(x => x !== t) : [...st.tags, t]; return composerSync(); }
  if (d.vis) { st.vis = d.vis; return composerSync(); }
  if (b.id === 'cmp-share') { st.share = !st.share; return composerSync(); }
}
/** Состояние → вид: настроения, теги (в панелях, счётчики групп, чипы выбранных), приватность. */
function composerSync() {
  const el = cpEl(), st = CP.st; if (!el || !st) return;
  const moods = composerMoods(st);
  $$('[data-mood]', el).forEach(x => { const on = moods.includes(+x.dataset.mood); x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
  $$('.tgpanel [data-tag]', el).forEach(x => x.classList.toggle('on', st.tags.includes(x.dataset.tag)));
  TAG_GROUPS.forEach((g, gi) => {
    const c = g.tags.filter(t => st.tags.includes(t)).length, b = $(`[data-tg="${gi}"]`, el); if (!b) return;
    $('em', b).textContent = c || ''; b.classList.toggle('has', !!c);
    b.classList.toggle('open', CP.tg === gi); b.setAttribute('aria-expanded', CP.tg === gi);
  });
  $$('[data-tp]', el).forEach(x => x.classList.toggle('open', +x.dataset.tp === CP.tg));
  $('.tgwrap', el).classList.toggle('opened', CP.tg >= 0);
  const sel = $('.cmp-sel', el);
  sel.innerHTML = st.tags.map(t => tagChip(t, true, 'data-tag').replace('<button ', '<button aria-label="Убрать тег ' + esc(t) + '" ')).join('');
  sel.hidden = !st.tags.length;
  $$('[data-vis]', el).forEach(x => x.classList.toggle('on', x.dataset.vis === st.vis));
  const h = $('#cmp-vis-hint', el); if (h) h.textContent = VIS_HINT[st.vis];
  const sw = $('#cmp-share', el); if (sw) { sw.classList.toggle('on', !!st.share); sw.setAttribute('aria-checked', !!st.share); }
}
/** Поле растёт с текстом (тело экрана прокручивается), а не прокручивается внутри себя. */
function composerGrow(t) { t.style.height = 'auto'; t.style.height = Math.max(96, t.scrollHeight) + 'px'; }
/** Показать поле в видимой части тела: низ поля (там каретка при наборе) — над нижней панелью. */
function composerReveal(t) {
  const body = t && t.closest('.cmp-body'); if (!body || !CP.open) return;
  const r = t.getBoundingClientRect(), b = body.getBoundingClientRect();
  if (r.bottom > b.bottom - 8) body.scrollTop += r.bottom - b.bottom + 8;
  else if (r.top < b.top + 8) body.scrollTop -= b.top + 8 - r.top;
}
/** Подогнать экран под видимую часть окна (клавиатура) и выставить --kb. */
function composerFit() {
  const vv = window.visualViewport, ih = window.innerHeight, w = window.innerWidth;
  if (w !== CPV.w) { CPV.w = w; CPV.full = ih; }   // поворот — новая точка отсчёта
  CPV.full = Math.max(CPV.full, ih);
  const el = cpEl(); if (!CP.open || !el) return;
  const vh = vv ? Math.min(vv.height, ih) : ih, kb = composerKb(CPV.full, ih, vh);
  el.style.top = (vv ? Math.max(0, vv.offsetTop) : 0) + 'px';
  el.style.height = vh + 'px';
  el.style.setProperty('--kb', kb + 'px');
  el.style.setProperty('--cmp-h', vh + 'px');
  el.classList.toggle('kb', kb > 80);
  const a = document.activeElement;
  if (a && el.contains(a) && /TEXTAREA|INPUT/.test(a.tagName)) composerReveal(a);
}
function composerSave() {
  if (CP.busy || !CP.open) return;
  const r = composerBuildNote(CP.st, { date: CP.date, role: role(), now: Date.now() });
  if (r.error) return toast(r.error);
  if (composerNeedsMediator(r.note, r.priv, S.profile.mediator !== false, harshness)) {
    const a = document.activeElement; if (a && a.blur) a.blur();   // клавиатура не нужна под шторкой медиатора
    return mediate(r.note);
  }
  commit(r.note, r.priv);
}
/** Пока идёт сохранение — кнопка отправки неактивна (двойной тап не создаст две записи). */
function composerBusy(on) {
  CP.busy = !!on; const b = cpEl() && $('.cmp-send', cpEl());
  if (b) { b.disabled = !!on; b.classList.toggle('busy', !!on); }
}
/** Медиатор правил текст в своей шторке — перенести правку в черновик. */
function composerSetText(t) {
  if (!CP.open || t == null) return; CP.st.text = t;
  const x = $('#cmp-txt', cpEl()); if (x) { x.value = t; composerGrow(x); }
}
function closeComposer(force) {
  if (!CP.open) return;
  if (!force && CP.busy) return;
  if (!force && composerDirty(CP.st, CP.preset))
    return sheet(`<div class="ttl"><b>Выйти из записи?</b></div>
      <p class="muted">Черновик останется на этом устройстве. Партнёр его не увидит.</p>
      <button class="btn" id="cmp-keep-draft">Сохранить черновик</button>
      <button class="btn ghost" id="cmp-discard-changes">Не сохранять</button>
      <button class="btn link" data-close>Продолжить писать</button>`, el => {
      $('#cmp-keep-draft', el).onclick = () => {
        try { composerWriteDraft(); closeSheet(); closeComposer(true); render(); toast('Черновик в «Записях»'); }
        catch (e) { toast('Не удалось сохранить черновик. Текст всё ещё открыт.'); }
      };
      $('#cmp-discard-changes', el).onclick = () => { closeSheet(); closeComposer(true); };
    });
  CP.open = false; CP.busy = false;
  const el = cpEl(), a = document.activeElement;
  if (a && el.contains(a) && a.blur) a.blur();
  document.documentElement.classList.remove('cmp-open');
  el.classList.add('out');
  clearTimeout(CP.closeT);
  CP.closeT = setTimeout(() => { if (CP.open) return; el.className = ''; el.innerHTML = ''; el.removeAttribute('style'); }, 220);
}

if (typeof window !== 'undefined' && window.addEventListener) {
  CPV.full = window.innerHeight; CPV.w = window.innerWidth;
  window.addEventListener('resize', composerFit);
  if (window.visualViewport) { window.visualViewport.addEventListener('resize', composerFit); window.visualViewport.addEventListener('scroll', composerFit); }
}
