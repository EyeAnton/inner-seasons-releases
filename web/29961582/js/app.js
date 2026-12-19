/* render() — маршрутизация экранов, нижние вкладки, общий bind() */
/* ================= экраны ================= */
function render() {
  applyTheme();
  setTimeout(webReady, 0);
  const app = $('#app');
  if (gateB(app)) return;   // блок B: экран блокировки и шаги онбординга (lock.js)
  if (!S.authReady) { app.innerHTML = '<div class="spin"></div>'; return; }
  if (!S.user) { if (typeof composerOpen === 'function' && composerOpen()) closeComposer(true); return renderLogin(app); }
  if (S.loading || S.profile === null) { app.innerHTML = '<div class="spin"></div>'; return; }
  if (!S.profile.consentAt) return renderLogin(app, true);
  if (!S.profile.role) return renderRole(app);
  if (!S.profile.coupleId) return role() === 'her' ? renderSetup(app) : renderJoin(app);
  if (!S.couple) { app.innerHTML = '<div class="spin"></div>'; return; }
  const scrollY = window.scrollY;
  if (UI.tab === 'settings' || !TABS_ALL.includes(UI.tab)) UI.tab = UI.tab === 'settings' ? 'profile' : 'today';
  const views = { today: viewTodayScreen, cal: viewCal, notes: viewNotes, profile: viewProfile, dialogs: () => typeof viewDialogs === 'function' ? viewDialogs() : '' };
  let body; try { body = views[UI.tab](); } catch (e) { console.error(e); body = `<div class="content"><div class="card">Экран не открылся: ${esc(e.message)}</div></div>`; }
  app.innerHTML = `${shellHeader()}<div class="screen s-${UI.tab}${UI.tab === 'dialogs' && UI.chat ? ' s-chat' : ''}">${body}</div>${shellTabs()}${UI.tab === 'profile' ? '' : shellFab()}`;
  bind(app);
  typo(app);
  window.scrollTo(0, scrollY);
  notifyToday();
  notifyPartnerNotes();
}
/** Главный экран: вкладки «Сегодня | Итоги» (у него — только «Сегодня»). */
function viewTodayScreen() {
  const results = UI.sub === 'results' && role() === 'her' && typeof viewResults === 'function';
  return results ? `<div class="content s-results">${todaySubTabs()}${viewResults()}</div>` : viewToday();
}
function roleSeg() { return ''; }

function heroVars(season) { const k = SEASONS[season].key; return `--hero:var(--${k});--heroT:var(--${k}T);--acc:var(--${k}A)`; }
/* ================= обработчики ================= */
function bind(app) {
  bindShell(app);
  $$('[data-tab]', app).forEach(b => b.onclick = () => go(b.dataset.tab === 'settings' ? 'profile' : b.dataset.tab));
  $('[data-resume-draft]', app)?.addEventListener('click', resumeComposerDraft);
  $('[data-delete-draft]', app)?.addEventListener('click', discardComposerDraft);
  $$('[data-entry]', app).forEach(b => b.onclick = () => openEntry(b.dataset.entry));
  $$('[data-feel]', app).forEach(b => b.onclick = () => setFeel(b.dataset.fdate, b.dataset.feel));
  $$('[data-quick]', app).forEach(b => b.onclick = () => openEntry(today(), b.dataset.quick));
  $$('[data-goday]', app).forEach(b => b.onclick = () => { const d = b.dataset.goday; if (UI.tab === 'cal') { UI.sel = d; UI.view = d.slice(0, 7); render(); return; } go('cal'); UI.sel = d; UI.view = d.slice(0, 7); render(); });
  $$('[data-day]', app).forEach(b => b.onclick = () => {
    UI.sel = b.dataset.day; render();
    const c = $('#dayCard'); c && c.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  $$('[data-mon]', app).forEach(b => b.onclick = () => { const [y, m] = UI.view.split('-').map(Number), d = new Date(Date.UTC(y, m - 1 + +b.dataset.mon, 1)); UI.view = d.toISOString().slice(0, 7); render(); });
  // свои записи: удалить/отметить/отправить — свайпом и стрелкой (feed.js, swipe.js)
  if (typeof bindFeed === 'function') bindFeed(app);
  if (UI.tab === 'dialogs' && typeof bindDialogs === 'function') bindDialogs(app);
  if (UI.tab === 'profile' && typeof bindProfile === 'function') bindProfile(app);
  const on = (id, f) => { const e = $('#' + id, app); if (e) e.onclick = f; };
  $$('[data-reveal]', app).forEach(b => b.onclick = () => Store.revealNote(b.dataset.reveal));
  on('out', () => confirmSheet('Выйти из аккаунта?', 'Данные останутся в облаке — войдёшь снова и всё увидишь.', 'Выйти', () => Store.signOut()));
  on('demo-role', () => Demo.switchRole());
  on('upd', () => checkUpdate());
  on('invite', async () => { try { await Store.invite(); } catch (e) { toast('Не получилось: ' + (e.code || e.message)); } });
  on('share', () => { const t = `Код для «Внутренних сезонов»: ${S.couple.inviteCode}\n\nВставь это сообщение целиком — код найдётся сам. Приложение: https://github.com/EyeAnton/inner-seasons-releases/releases/latest/download/inner-seasons.apk`; if (A && A.share) A.share(t); else if (navigator.share) navigator.share({ text: t }).catch(() => {}); else { navigator.clipboard && navigator.clipboard.writeText(t); toast('Код скопирован'); } });
  on('unlink', () => confirmSheet('Отвязать партнёра?', 'Он перестанет видеть твои сезоны и записи. Его прошлые заметки останутся у тебя.', 'Отвязать', () => Store.unlink()));
  on('leave', () => confirmSheet('Выйти из пары?', 'Ты перестанешь видеть её сезоны и записи.', 'Выйти из пары', () => Store.leave()));
  on('backup', () => Backup.run());
  on('wipe', () => confirmSheet('Удалить все мои данные?', 'Удалятся твои записи, профиль и согласие' + (role() === 'her' ? ', а пара будет распущена' : '') + '. Это нельзя отменить.', 'Удалить навсегда', async () => { const d = composerReadDraft(), k = composerDraftKey(); await Store.wipe(); if (d) composerRemoveDraft(d.id, k); }));
  $$('[data-theme]', app).forEach(b => b.onclick = () => setPrefs({ theme: b.dataset.theme }));
  $$('[data-mode]', app).forEach(b => b.onclick = () => setPrefs({ mode: b.dataset.mode }));
  $$('[data-vmode]', app).forEach(b => b.onclick = () => Store.updateCouple({ rules: { mode: b.dataset.vmode } }));
  $$('[data-sw]', app).forEach(b => b.onclick = () => {
    const k = b.dataset.sw;
    if (k === 'mediator') Store.saveProfile({ mediator: S.profile.mediator === false });
    else if (k === 'notify') { const on = !prefs.notify; prefs.notifyOff = !on; setPrefs({ notify: on }); if (on && A && A.notificationsAllowed && !A.notificationsAllowed()) askNotify(); }
  });
  const ls = $('#ls', app); if (ls) ls.onchange = e => e.target.value && Store.updateCouple({ cycle: { ...cycle(), lastStart: e.target.value } });
  if ($('#cl', app)) {
    bindStepper('cl', v => Store.updateCouple({ cycle: { ...cycle(), cycleLen: Math.max(21, Math.min(40, v)) } }));
    bindStepper('bl', v => Store.updateCouple({ cycle: { ...cycle(), bleedLen: Math.max(2, Math.min(8, v)) } }));
  }
  bindB(app);
}
