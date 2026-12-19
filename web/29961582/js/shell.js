/* Оболочка: шапка (профиль · календарь · отправить), нижние вкладки, кнопка «+ запись».
 * Шапка и вкладки — fixed, слой --z-chrome; «+» — --z-fab (css/shell.css). Рисуются в render() (app.js) вокруг экрана. */

/** О себе: имя, аватар, вес, возраст — users/{uid}.about (видит только сам человек). */
const myAbout = () => (S.profile && S.profile.about) || {};
const myName = () => myAbout().name || (S.user && S.user.name) || '';
/** Аватар: выбранный эмодзи → фото Google → первая буква имени. */
function avatarHtml(size = 36) {
  const a = myAbout(), st = `width:${size}px;height:${size}px;font-size:${Math.round(size * .46)}px`;
  if (a.avatar && a.avatar !== 'photo') return `<span class="ava emo" style="${st}">${esc(a.avatar)}</span>`;
  if (S.user && S.user.photo && a.avatar !== 'letter') return `<img class="ava" style="${st}" src="${esc(S.user.photo)}" alt="" referrerpolicy="no-referrer">`;
  return `<span class="ava" style="${st}">${esc((myName() || '?')[0].toUpperCase())}</span>`;
}

function shellHeader() {
  const t = UI.tab, i = info(today(), cycle());
  return `<header class="hdr" role="banner">
    <button class="hbtn hprof ${t === 'profile' ? 'on' : ''}" data-go="profile" aria-label="Профиль и настройки">${avatarHtml(34)}</button>
    <button class="hbtn hcal ${t === 'cal' ? 'on' : ''}" data-go="cal" aria-label="Календарь, сегодня день цикла ${i.cd}">${ic('cal')}<span class="hcd">д${i.cd}</span></button>
    <button class="hbtn hsend" ${hasPartner() ? 'data-open-chat="partner"' : 'data-go="dialogs" data-nopartner="1"'} aria-label="Открыть переписку">${ic('send')}</button>
  </header>`;
}

function shellTabs() {
  const her = role() === 'her';
  const locked = her ? allNotes().filter(n => n.role === 'him' && !n.private && lockReasons(n).length).length : 0;
  const unread = typeof dialogsUnread === 'function' ? (() => { try { return dialogsUnread(); } catch (e) { return 0; } })() : 0;
  const t = [['today', 'sun', 'Сегодня', 0], ['notes', 'notes', 'Записи', locked], ['dialogs', 'dialogs', 'Диалоги', unread]];
  return `<nav class="tabs" aria-label="Разделы">${t.map(([k, icn, l, n]) => `<button data-go="${k}" class="${UI.tab === k ? 'on' : ''}"${UI.tab === k ? ' aria-current="page"' : ''}>${ic(icn)}${l}${n ? `<span class="dot">${n}</span>` : ''}</button>`).join('')}</nav>`;
}

function shellFab() {
  // в чате низ занят полем ввода — «+ запись» переезжает наверх, в строку собеседника (справа)
  const chat = UI.tab === 'dialogs' && UI.chat;
  const date = UI.tab === 'cal' && UI.sel && diffDays(UI.sel, today()) <= 0 ? UI.sel : today();
  return `<button class="fab2${chat ? ' chatmode' : ''}" data-entry="${date}" aria-label="Добавить запись${date !== today() ? ' за ' + fmt(date) : ''}">${ic('plus')}${chat ? '<span>Запись</span>' : ''}</button>`;
}

/** Вкладки главного экрана: «Сегодня | Итоги» (итоги — только у неё: записи приватны). */
function todaySubTabs() {
  if (role() !== 'her') return '';
  const s = UI.sub === 'results' ? 'results' : 'now';
  return `<div class="subtabs" role="tablist">${[['now', 'Сегодня'], ['results', 'Итоги']].map(([k, l]) => `<button role="tab" aria-selected="${s === k}" class="${s === k ? 'on' : ''}" data-sub="${k}">${l}</button>`).join('')}</div>`;
}

/** Бейдж непрочитанных на вкладке «Диалоги» — обновляется без полной перерисовки (событие из dialogs.js). */
document.addEventListener('dialogs-change', () => {
  const b = document.querySelector('.tabs [data-go="dialogs"]'); if (!b) return;
  let n = 0; try { n = dialogsUnread(); } catch (e) {}
  let d = b.querySelector('.dot'); if (!n) { if (d) d.remove(); return; }
  if (!d) { d = document.createElement('span'); d.className = 'dot'; b.appendChild(d); } d.textContent = n;
});
function bindShell(app) {
  if (!(UI.tab === 'dialogs' && UI.chat) && typeof dlgLeave === 'function') dlgLeave();
  $$('[data-go]', app).forEach(b => b.onclick = () => { const k = b.dataset.go; if (k === UI.tab && k === 'dialogs' && UI.chat) { UI.chat = null; render(); return; } if (k === UI.tab) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; } go(k); });
  $$('[data-open-chat]', app).forEach(b => b.onclick = () => { UI.chat = b.dataset.openChat; go('dialogs'); });
  $$('[data-go-back]', app).forEach(b => b.onclick = () => go(UI.prev && UI.prev !== UI.tab ? UI.prev : 'today'));
  $$('[data-send]', app).forEach(b => b.onclick = () => {
    if (!hasPartner()) return toast(role() === 'her' ? 'Сначала пригласи партнёра — Профиль → Партнёр' : 'Пара ещё не собрана');
    openEntry(today(), null, { mode: 'send' });
  });
  $$('[data-sub]', app).forEach(b => b.onclick = e => {
    if (e.target.closest('[data-results-hide]')) return;
    UI.sub = b.dataset.sub === 'results' ? 'results' : 'now'; render(); window.scrollTo(0, 0);
  });
  $$('[data-results-hide]', app).forEach(b => b.onclick = e => { e.stopPropagation(); resultsHide(b.dataset.resultsHide); const c = b.closest('.rhint'); if (c) c.remove(); });
}
