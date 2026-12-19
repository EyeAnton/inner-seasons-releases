/* Экран «Сегодня»: сверху вниз — карточки, внутри них плитки (карточки в карточках).
 * Вкладки «Сегодня | Итоги» — todaySubTabs() (shell.js); итоги — viewResults() (analysis.js). */
function viewToday() {
  const her = role() === 'her', i = info(today(), cycle()), ng = nextGate(cycle());
  const felt = feelOf(today()), shown = effectiveSeason(today()), s = SEASONS[shown];
  const B = i.bounds, pos = { winter: i.cd / B[0], spring: (i.cd - B[0]) / B[1], summer: (i.cd - B[0] - B[1]) / B[2], autumn: (i.cd - B[0] - B[1] - B[2]) / B[3] }[i.season];
  // полоски сезонов одинаковой ширины: это четыре части цикла, а не дни; точка — где она внутри своего сезона
  const bar = ORDER.map((o, k) => `<span class="${k === i.idx ? 'on' : ''}">${k === i.idx ? `<i style="left:${Math.min(94, Math.max(6, (pos || 0) * 100)).toFixed(0)}%"></i>` : ''}</span>`).join('');
  const lab = ORDER.map(o => `<span>${SEASONS[o].short}</span>`).join('');
  const mineToday = allNotes().filter(n => n.author === S.user.uid && n.date === today());
  const pn = partnerName(), first = pn ? pn.split(' ')[0] : '';
  const gateLine = i.gate ? `<button class="hlink" data-goday="${today()}"><span class="hl2"><b>Сегодня ${GATES[i.gate].name.toLowerCase()}</b><small>${gateText(i.gate)}</small></span>${ic('chev')}</button>`
    : ng ? `<button class="hlink" data-goday="${ng.d}"><span class="hl2"><b>${ng.k} ${plural(ng.k, 'день', 'дня', 'дней')} до ${GATE_TO[ng.g]}</b><small>${fmt(ng.d)} · смотреть в календаре</small></span>${ic('chev')}</button>` : '';
  const long = i.cd > i.L ? ' · дольше прогноза' : '';
  let h = `<div class="content s-today">${todaySubTabs()}
  <section class="hero htoday hcard" style="${heroVars(shown)}" aria-label="Сезон сегодня">
    <div class="orb" style="right:-90px;top:10px;width:240px;height:240px"></div><div class="orb" style="right:10px;top:130px;width:110px;height:110px"></div>
    <div class="hrow"><span class="day">${fmtW(today())}</span>${!her && first ? `<span class="badge">${ic('heart', 'i" style="width:14px;height:14px')}${esc(first)}</span>` : ''}</div>
    <div class="hname"><span class="name">${s.name.replace('\n', ' ')}</span>
      <span class="sub">День ${i.cd} из ${i.L}${long}${felt && felt !== i.season ? ` · прогноз: ${SEASONS[i.season].short.toLowerCase()}` : ''}</span></div>
    <div class="hprog"><div class="cbar">${bar}</div><div class="clab">${lab}</div></div>
    ${gateLine}</section>`;
  if (her && typeof resultsHint === 'function') h += resultsHint();
  if (her) h += `<div class="card"><div class="card-h"><b>Ощущение дня</b></div><div class="tile">${feelPicker(today())}</div></div>`;
  if (her) {
    h += `<div class="card" style="${heroVars(shown)}"><div class="card-h"><span class="ico sm" style="background:var(--hero);color:var(--acc)">${ic('moon')}</span><b>Тебе сегодня</b></div>
      <div class="tile"><p class="tip">${seasonText(shown, 'her')}</p></div>
      ${i.chamber ? `<div class="tile"><b class="small">Зал «${i.chamber[0]}»</b><p class="tip">${chamberText(i.chamber)}</p></div>` : ''}</div>`;
  } else {
    // у него вместо плана — одна строка: как она отметила день (прогноз сезона — тот же info(), что и в шапке)
    const fc = SEASONS[i.season].short.toLowerCase();
    const hers = S.shared.filter(n => n.role === 'her' && n.date === today());
    const tags = [...new Set(hers.flatMap(n => n.tags || []))];
    h += `<div class="card"><div class="card-h"><b>Как она сегодня</b></div>
      <div class="tile">${felt ? `<b>сегодня: ${fc}, ${felt === i.season ? 'ощущается так же' : 'ощущается как ' + SEASONS[felt].short.toLowerCase()}</b>`
        : `<span class="muted">по прогнозу: ${fc}</span><span class="small muted">${CFG && !(S.partnerShare || {}).status ? 'Она не открыла ощущение дня' : 'Она ещё не отметила день'}</span>`}</div>
      ${hers.length ? `<div class="tile"><b class="small">Она отметила сегодня</b>${tagBadges(tags)}${hers.filter(n => n.text).map(n => `<p class="small">«${esc(n.text)}»</p>`).join('')}</div>` : ''}
      <div class="tile"><b class="small">Как помочь</b><p class="tip">${seasonText(shown, 'him')}</p></div></div>`;   // совет — по её отметке, план только если не отметила
  }
  h += `<div class="card"><div class="card-h"><b>${her ? 'Как ты сегодня?' : 'Что ты заметил?'}</b><span class="small muted">${mineToday.length ? 'записей: ' + mineToday.length : 'ещё нет записи'}</span></div>
    ${her ? `<div class="chips scroll">${QUICK_TAGS.map(t => tagChip(t, false, 'data-quick')).join('')}</div>` : `<p class="small muted">Без оценок — просто наблюдение. ${revealHint()}</p>`}
    <button class="btn" data-entry="${today()}">${ic('plus')}${her ? 'Записать' : 'Записать наблюдение'}</button></div>`;
  // партнёр и диалог — одна карточка, внутри плитки-ссылки
  const dlg = typeof DIALOGS !== 'undefined' && DIALOGS[0] && hasPartner() ? DIALOGS[0] : null;
  const un = dlg ? (() => { try { return dlg.unread(); } catch (e) { return 0; } })() : 0;
  const pv = dlg ? (() => { try { return dlg.preview(); } catch (e) { return null; } })() : null;
  if (hasPartner()) {
    const tiles = [];
    if (her) {
      const his = allNotes().filter(n => n.role === 'him' && !n.private), open = his.filter(n => !lockReasons(n).length).length;
      tiles.push(`<button class="tile tlink" data-go="notes"><span class="ico sm">${ic('notes')}</span><span class="tl"><b>${esc(first || 'Партнёр')} замечает</b><span class="small muted">открыто ${open}${his.length - open ? ' · ждут правил ' + (his.length - open) : ''}</span></span>${ic('chev')}</button>`);
    }
    tiles.push(`<button class="tile tlink" data-open-chat="partner"><span class="ico sm">${ic('dialogs')}</span><span class="tl"><b>Диалог с ${esc(first || (her ? 'ним' : 'ней'))}</b><span class="small muted">${pv && pv.text ? esc(pv.text) : her ? 'Скажи ему коротко, когда трудно самой' : 'Комплимент или подсказка без лишних слов'}</span></span>${un ? `<span class="nbadge">${un}</span>` : ''}${ic('chev')}</button>`);
    h += `<div class="card"><div class="card-h"><b>Вы вдвоём</b></div>${tiles.join('')}</div>`;
  } else if (her) {
    h += `<div class="card"><div class="card-h"><b>Вы вдвоём</b></div><button class="tile tlink" data-go="profile"><span class="ico sm">${ic('link')}</span><span class="tl"><b>Пригласить партнёра</b><span class="small muted">Он увидит подсказки «как помочь» и сможет оставлять наблюдения</span></span>${ic('chev')}</button></div>`;
  }
  return h + '</div>';
}
