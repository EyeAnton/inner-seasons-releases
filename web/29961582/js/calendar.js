/* Экран «Календарь» */
const prevSeason = s => ORDER[(ORDER.indexOf(s) + 3) % 4];
const plannedSeason = (iso, cyc = cycle()) => info(iso, cyc).season;
const effectiveSeason = (iso, cyc = cycle()) => CycleModel.effective(iso, S.feel, today(), d => plannedSeason(d, cyc));
/* Ручной флаг не меняет сезон и не трогает старые записи; хранится на этом устройстве для текущего профиля. */
const transitionKey = () => 'is-cal-transition:' + (S.user?.uid || 'local') + ':' + (S.profile?.coupleId || 'solo');
const transitionMap = () => {
  const v = lsGet(transitionKey(), {});
  return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
};
function calSetTransition(iso, value) {
  if (role() !== 'her' || iso !== UI.sel || iso > today() || !['auto', 'on', 'off'].includes(value)) return;
  const next = { ...transitionMap() };
  if (value === 'auto') delete next[iso]; else next[iso] = value;
  lsSet(transitionKey(), next); render();
}
function isTransition(iso, i, cyc = cycle(), choices = transitionMap()) {
  return CycleModel.transition(iso, S.feel, today(), d => plannedSeason(d, cyc), choices[iso]);
}
const CAL_MODES = [['cycle', 'Мой цикл'], ['moon', 'Луна'], ['both', 'Совмещённый']];
const calMode = () => { const m = lsGet('is-calmode', 'cycle'); return CAL_MODES.some(x => x[0] === m) ? m : 'cycle'; };
function calSetMode(value) {
  if (!CAL_MODES.some(x => x[0] === value)) return;
  lsSet('is-calmode', value); render();
}
const MOON_CITIES = [['device', 'Часовой пояс устройства'], ['Asia/Yerevan', 'Ереван'], ['Europe/Moscow', 'Москва'],
  ['Asia/Tbilisi', 'Тбилиси'], ['Europe/Berlin', 'Берлин'], ['Europe/London', 'Лондон'],
  ['America/New_York', 'Нью-Йорк'], ['America/Los_Angeles', 'Лос-Анджелес'], ['Asia/Dubai', 'Дубай'], ['UTC', 'UTC']];
function moonPrefs() {
  const saved = lsGet('is-moon-city', 'device'), [key, label] = MOON_CITIES.find(x => x[0] === saved) || MOON_CITIES[0];
  const detected = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const zone = key === 'device' ? detected : key;
  return { key, label: key === 'device' ? (MOON_CITIES.find(x => x[0] === zone)?.[1] || zone) : label, zone };
}
function calSetMoonCity(value) {
  if (!MOON_CITIES.some(x => x[0] === value)) return;
  lsSet('is-moon-city', value); render();
}
function phaseIcon(idx) {
  const paths = ['', 'M8 1A7 7 0 0 1 8 15C12 12 12 4 8 1Z', 'M8 1A7 7 0 0 1 8 15Z',
    'M8 1A7 7 0 0 1 8 15C2 12 2 4 8 1Z', '', 'M8 1A7 7 0 0 0 8 15C14 12 14 4 8 1Z',
    'M8 1A7 7 0 0 0 8 15Z', 'M8 1A7 7 0 0 0 8 15C4 12 4 4 8 1Z'];
  return '<svg viewBox="0 0 16 16" class="moon-phase" aria-hidden="true"><circle cx="8" cy="8" r="7" fill="' +
    (idx === 4 ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="1"/>' +
    (paths[idx] ? '<path d="' + paths[idx] + '" fill="currentColor"/>' : '') + '</svg>';
}
const TR_SVG = '<svg class="trf" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M5 5H95V78M90 95H5V22" fill="none" vector-effect="non-scaling-stroke"/><path class="hd" d="M90 76H100L95 90zM0 24H10L5 10z"/></svg>';

function viewCal() {
  const cyc = cycle(), [y, m] = UI.view.split('-').map(Number), mode = calMode(), showMoon = mode !== 'cycle';
  const first = new Date(Date.UTC(y, m - 1, 1)), days = new Date(Date.UTC(y, m, 0)).getUTCDate(), lead = (first.getUTCDay() + 6) % 7;
  const t = today(), notesBy = {}, her = role() === 'her', choices = transitionMap(), moon = showMoon ? moonPrefs() : null;
  visibleNotes().forEach(n => notesBy[n.date] = (notesBy[n.date] || 0) + 1);
  let g = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'].map(d => `<span class="dow">${d}</span>`).join('') + '<span></span>'.repeat(lead);
  for (let d = 1; d <= days; d++) {
    const iso = `${y}-${pad(m)}-${pad(d)}`, i = info(iso, cyc), fut = diffDays(iso, t) > 0;
    const es = effectiveSeason(iso, cyc), k = SEASONS[es].key, guess = her && !fut && !feelOf(iso);   // для партнёра отметки и план не различаются
    const tr = isTransition(iso, i, cyc, choices), mo = showMoon ? Lunar.day(iso, moon.zone) : null;
    // переходный день — градиент уходящего и приходящего сезона (если отметка не перекрасила день)
    const yesterday = effectiveSeason(addDays(iso, -1), cyc);
    const gp = tr ? [yesterday === es ? prevSeason(es) : yesterday, es].map(o => SEASONS[o].key) : null;
    const gs = gp ? `;--g1:var(--${gp[0]});--g2:var(--${gp[1]})` : '';
    g += `<button class="dcell ${fut ? 'future' : ''} ${guess ? 'guess' : ''} ${gp ? 'gated' : ''} ${tr ? 'trans' : ''} ${mode === 'moon' ? 'moononly' : ''} ${iso === t ? 'now' : ''} ${iso === UI.sel ? 'sel' : ''}" data-day="${iso}" style="--f:var(--${k});--fT:var(--${k}T)${gs}" aria-pressed="${iso === UI.sel}" ${iso === t ? 'aria-current="date"' : ''} aria-label="${fmt(iso)}${mode === 'moon' ? '' : ', ' + SEASONS[es].short.toLowerCase()}${tr && mode !== 'moon' ? ', переходный день' : ''}${mo ? ', ' + mo.name.toLowerCase() : ''}${notesBy[iso] ? ', заметок: ' + notesBy[iso] : ''}">
      ${tr && mode !== 'moon' ? TR_SVG : ''}<b>${d}</b>${mo ? `<span class="mo">${phaseIcon(mo.idx)}</span>` : ''}${mode === 'moon' ? '' : `<small>д${i.cd}</small>`}${notesBy[iso] ? `<span class="nbadge" aria-label="записей: ${notesBy[iso]}">${notesBy[iso] > 9 ? '9+' : notesBy[iso]}</span>` : ''}</button>`;
  }
  const sel = UI.sel, si = info(sel, cyc), ses = effectiveSeason(sel, cyc), ss = SEASONS[ses], dn = visibleNotes().filter(n => n.date === sel);
  const transit = isTransition(sel, si, cyc, choices), gate = si.gate && ses === si.season && (transit || si.gate !== si.season && effectiveSeason(addDays(sel, 1), cyc) === si.gate) ? si.gate : null;
  const dayMoon = showMoon ? Lunar.day(sel, moon.zone) : null, dayCount = info(t, cyc).cd;
  // сначала совет тому, чей кабинет; ниже — про другого
  const other = her ? (hasPartner() ? ['Чем он может помочь', seasonText(ses, 'him', sel)] : null) : ['Что с ней сейчас', seasonText(ses, 'her', sel)];
  return `<div class="bar cal-page-bar"><h1><button class="cal-today" data-goday="${t}" aria-label="День цикла ${dayCount}. Вернуться на сегодня">${ic('spark')} День ${dayCount}</button></h1></div>
  <div class="content" style="padding-top:4px">
    <div class="card calcard">
      <div class="cal-head">
        <button class="calnav" data-mon="-1" aria-label="Предыдущий месяц">${ic('back')}</button>
        <b class="calmonth">${first.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</b>
        <button class="calnav" data-mon="1" aria-label="Следующий месяц">${ic('chev')}</button>
      </div>
      <label class="cal-mode"><span>Вид календаря</span><select onchange="calSetMode(this.value)">${CAL_MODES.map(([k, label]) => `<option value="${k}" ${mode === k ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
      <div class="grid7">${g}</div>
      <span class="cal-legend"><span class="cal-noted" aria-hidden="true"></span> Число в углу: видимые заметки за день</span>
    </div>
    <div class="card" id="dayCard" style="${heroVars(ses)}">
      <div class="row"><span class="ico" style="width:48px;height:48px;border-radius:14px;background:var(--hero);color:var(--heroT);flex-direction:column;font-weight:800;line-height:1">${+sel.slice(8)}<small style="font-size:10px;font-weight:400">д${si.cd}</small></span>
        <span style="display:flex;flex-direction:column"><b>${fmtW(sel)}</b><span class="small muted">${ss.name.replace('\n', ' ')}${her && feelOf(sel) ? ' · по ощущению' : ''}${transit ? ' · переходный день' : ''}${gate ? ' · ' + GATES[gate].name.toLowerCase() : ''}${si.cd > si.L ? ' · цикл длиннее прогноза' : ''}</span></span></div>
      ${dayMoon ? `<div class="cal-moon-details">
        <div>${phaseIcon(dayMoon.idx)} <b>${dayMoon.name}</b></div>
        <span>Освещённость&nbsp;${Math.round(dayMoon.illum * 100)}% в местный полдень</span>
        ${dayMoon.time ? `<span class="cal-moon-time">${dayMoon.time} · ${esc(moon.label)}</span>` : ''}
        <label class="cal-mode"><span>Город или пояс</span><select onchange="calSetMoonCity(this.value)">${MOON_CITIES.map(([key, label]) => `<option value="${key}" ${moon.key === key ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
      </div>` : ''}
      ${her && diffDays(sel, t) <= 0 ? feelPicker(sel) + `<label class="cal-mode"><span>Переход (на устройстве)</span><select onchange="calSetTransition('${sel}',this.value)">${[['auto','Автоматически'],['on','Переходный день'],['off','Обычный день']].map(([k, label]) => `<option value="${k}" ${(choices[sel] || 'auto') === k ? 'selected' : ''}>${label}</option>`).join('')}</select></label>` : ''}
      ${gate ? `<div class="banner">${ic('gate')}<span>${gateText(gate, sel)}</span></div>` : ''}
      ${si.chamber && ses === 'winter' ? `<p class="small" style="font-size:14px"><b>Зал «${si.chamber[0]}»</b> — ${chamberText(si.chamber, sel)}</p>` : ''}
      <div class="dblock"><p class="dtip">${seasonText(ses, her ? 'her' : 'him', sel)}</p></div>
      ${other ? `<div class="dother"><b>${other[0]}</b><p>${other[1]}</p></div>` : ''}
      ${dn.length ? `<div class="feed">${dn.map(noteBubble).join('')}</div>` : ''}
      <button class="btn" data-entry="${sel}">${ic('plus')}Добавить заметку за ${fmt(sel)}</button>
    </div>
  </div>`;
}
