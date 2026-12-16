/* Диалоги: список чатов и чат с собеседником. Реестр DIALOGS: сейчас один собеседник — партнёр по паре;
   другие добавляются через dialogRegister({id, title(), subtitle(), avatar(), available(), unread(), preview(), mountThread(container), invite?}).
   Данные партнёра — MsgStore из messages.js (входящие + отправленные, одна подписка на приложение). */
const DIALOGS = [];
function dialogRegister(d) {
  if (!d || !d.id) return;
  const i = DIALOGS.findIndex(x => x.id === d.id);
  if (i >= 0) DIALOGS[i] = d; else DIALOGS.push(d);
}

function dlgFmtTime(ms) {
  if (!ms) return '';
  const d = new Date(ms), n = new Date(), p = x => String(x).padStart(2, '0');
  return d.toDateString() === n.toDateString() ? p(d.getHours()) + ':' + p(d.getMinutes()) : p(d.getDate()) + '.' + p(d.getMonth() + 1);
}
const dlgFirst = s => String(s || '').trim().split(' ')[0];
const dlgUid = () => (typeof S !== 'undefined' && S.user && S.user.uid) || null;
/** Подписка на переписку (идемпотентно), нужна и для бейджа, пока вкладка закрыта. */
function dlgInit() { try { if (S.user && S.couple && S.couple.id) msgSubscribe(S.couple.id, S.user.uid); } catch (e) {} }

dialogRegister({
  id: 'partner',
  title: () => dlgFirst(partnerName()) || 'Партнёр',
  subtitle: () => 'Пара',
  avatar: () => `<span class="av">${esc((dlgFirst(partnerName()) || 'П').charAt(0).toUpperCase())}</span>`,
  available: () => !!hasPartner(),
  unread: () => { dlgInit(); return msgUnread(MsgStore.list); },
  preview: () => {
    dlgInit();
    const all = msgAll(), m = all[all.length - 1];
    return m ? { text: (m.from === dlgUid() ? 'Вы: ' : '') + m.text, time: dlgFmtTime(msgTime(m)) } : null;
  },
  invite: { title: 'Пригласить партнёра', sub: 'Тогда можно обмениваться словами поддержки', go: 'profile' },
  mountThread: c => dlgMountPartner(c)
});

function dlgCurrent() {
  const d = UI.chat ? DIALOGS.find(x => x.id === UI.chat) : null;
  return d && d.available() ? d : null;
}

function dlgRow(d) {
  if (!d.available()) {
    if (!d.invite) return '';
    return `<button class="dlg-row" data-go="${esc(d.invite.go)}">${d.avatar ? d.avatar() : ''}<span class="dlg-main"><b>${esc(d.invite.title)}</b><span class="dlg-prev">${esc(d.invite.sub || '')}</span></span></button>`;
  }
  const pv = d.preview(), un = d.unread();
  return `<button class="dlg-row${un ? ' new' : ''}" data-chat="${esc(d.id)}">${d.avatar()}<span class="dlg-main"><b>${esc(d.title())}</b>
    <span class="dlg-prev">${esc(pv ? pv.text : d.subtitle())}</span></span>
    <span class="dlg-side"><small>${pv ? esc(pv.time) : ''}</small>${un ? `<span class="dlg-badge">${un}</span>` : ''}</span></button>`;
}
function dlgListHTML() {
  const rows = DIALOGS.map(dlgRow).filter(Boolean).join('');
  return `<div class="bar"><h1>Диалоги</h1></div><div class="content" style="padding-top:4px"><div class="card dlg-list">${rows || '<span class="small muted">Пока никого</span>'}</div></div>`;
}
function dlgChatHTML(d) {
  return `<div class="bar dlg-head"><button class="icon-btn dlg-back" data-chat-close aria-label="Назад">${ic('back')}</button>${d.avatar()}<h1>${esc(d.title())}</h1></div>
    <div class="content" style="padding-top:4px"><div class="dlg-thread" data-dlg-thread></div></div>`;
}
/** HTML вкладки «Диалоги»: список или (UI.chat) экран чата; чат дорисовывается в bindDialogs. */
function viewDialogs() {
  const d = dlgCurrent();
  return `<div class="dlg" data-dlg>${d ? dlgChatHTML(d) : dlgListHTML()}</div>`;
}
/** Сумма непрочитанных по всем доступным собеседникам. */
function dialogsUnread() {
  let n = 0;
  DIALOGS.forEach(d => { try { if (d.available()) n += d.unread() || 0; } catch (e) {} });
  return n;
}

function dlgSetBarH(h) { try { document.documentElement.style.setProperty('--chatbar-h', (h || 0) + 'px'); } catch (e) {} }
function dlgTyping(on) { try { document.body.classList.toggle('typing', !!on); } catch (e) {} }

function bindDialogs(root) {
  if (!root) return;
  root.querySelectorAll('[data-chat]').forEach(b => b.onclick = () => { UI.chat = b.dataset.chat; render(); try { window.scrollTo(0, 0); } catch (e) {} });
  root.querySelectorAll('[data-chat-close]').forEach(b => b.onclick = () => { UI.chat = null; render(); });
  const d = dlgCurrent(), box = root.querySelector('[data-dlg-thread]');
  if (d && box) { try { d.mountThread(box); } catch (e) { box.innerHTML = '<span class="small muted">Чат пока недоступен</span>'; } }
  else { dlgTyping(false); dlgSetBarH(0); DlgThread.box = null; }
}

/* ——— чат с партнёром ——— */
const DlgThread = { box: null, kind: 'hint' };
const DLG_KINDS = { compliment: 'Комплимент', hint: 'Подсказка', ready: 'Готовая фраза' };

function dlgFeedHTML() {
  const uid = dlgUid(), all = msgAll();
  if (!all.length) return `<span class="small muted dlg-empty">${MsgStore.err ? 'Нет связи, сообщения не загрузились' : 'Пока ничего нет. Начни с готовой фразы ниже.'}</span>`;
  return all.map(m => `<div class="dlg-b ${m.from === uid ? 'out' : 'in'}${m.from !== uid && !m.readAt ? ' new' : ''}"><small>${DLG_KINDS[m.kind] || ''} · ${esc(dlgFmtTime(msgTime(m)))}</small><div>${esc(m.text)}</div></div>`).join('');
}
function dlgPartnerUid() { return S.couple ? (role() === 'her' ? S.couple.him : S.couple.her) : null; }
function dlgBarH(box) { const b = box && box.querySelector('[data-dlg-bar]'); if (b) dlgSetBarH(b.offsetHeight); }

function dlgMountPartner(box) {
  dlgInit();
  DlgThread.box = box;
  const r = role() === 'him' ? 'him' : 'her';
  const presets = msgPresets(r, typeof info === 'function' ? info(today(), cycle()).season : 'any');
  const pn = dlgFirst(partnerName());
  box.innerHTML = `<div class="card dlg-feed" data-dlg-feed>${dlgFeedHTML()}</div>
    <div class="card dlg-presets"><b>Готовые фразы</b><div class="dlg-pscroll">${presets.map((p, i) => `<div class="dlg-pc"><span>${esc(p.text)}</span>
      <button class="dlg-go" data-dlg-p="${i}" aria-label="Отправить">${ic('send')}</button></div>`).join('')}</div></div>
    <div class="card dlg-bar" data-dlg-bar>
      <textarea class="f dlg-own" rows="1" maxlength="${MSG_MAX}" placeholder="Своими словами${pn ? ' — ' + esc(typeof composerDative === 'function' ? composerDative(pn) : pn) : ''}">${esc(MsgUI.draft)}</textarea>
      <div class="dlg-bar-row">${r === 'him' ? `<div class="seg dlg-kind" role="group" aria-label="Вид сообщения">${['hint', 'compliment'].map(k => `<button data-dlg-kind="${k}" class="${DlgThread.kind === k ? 'on' : ''}">${DLG_KINDS[k]}</button>`).join('')}</div>` : '<span class="dlg-kind-sp"></span>'}
      <small class="muted dlg-cnt">${MsgUI.draft.length}/${MSG_MAX}</small>
      <button class="dlg-go" data-dlg-own aria-label="Отправить">${ic('send')}</button></div></div>`;
  const ta = box.querySelector('.dlg-own'), cnt = box.querySelector('.dlg-cnt'), feed = box.querySelector('[data-dlg-feed]');
  const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 120) + 'px'; dlgBarH(box); };
  ta.oninput = () => { MsgUI.draft = ta.value.slice(0, MSG_MAX); cnt.textContent = MsgUI.draft.length + '/' + MSG_MAX; grow(); };
  ta.onfocus = () => dlgTyping(true);
  ta.onblur = () => dlgTyping(false);
  box.querySelectorAll('.dlg-go').forEach(b => b.onmousedown = e => e.preventDefault());   // тап по ➤ не сворачивает клавиатуру
  box.querySelectorAll('[data-dlg-kind]').forEach(b => b.onclick = () => {
    DlgThread.kind = b.dataset.dlgKind; box.querySelectorAll('[data-dlg-kind]').forEach(x => x.classList.toggle('on', x === b));
  });
  const send = async (kind, text, own) => {
    const to = dlgPartnerUid();
    if (!to) return;
    if (!msgValid(text)) { try { toast('Напиши хотя бы несколько слов'); } catch (e) {} return; }
    const ok = await msgSend(S.couple.id, dlgUid(), to, kind, text);
    try { toast(ok ? 'Отправлено' : 'Не отправилось, попробуй ещё раз'); } catch (e) {}
    if (ok && own) { MsgUI.draft = ''; ta.value = ''; cnt.textContent = '0/' + MSG_MAX; grow(); }
    dialogsRefresh();
  };
  box.querySelectorAll('[data-dlg-p]').forEach(b => b.onclick = () => { const p = presets[+b.dataset.dlgP]; send(p.kind, p.text, false); });
  box.querySelector('[data-dlg-own]').onclick = () => send(r === 'him' ? DlgThread.kind : 'ready', MsgUI.draft, true);   // у неё свои слова — kind 'ready' (правила Firestore)
  grow();
  feed.scrollTop = feed.scrollHeight;
  dlgMarkRead();
}
function dlgMarkRead() {
  const ids = MsgStore.list.filter(m => !m.readAt).map(m => m.id);
  if (ids.length && S.couple) msgMarkRead(S.couple.id, ids).then(() => { if (MsgStore.local) dialogsRefresh(); try { document.dispatchEvent(new CustomEvent('dialogs-change')); } catch (e) {} });
}

/** Данные поменялись: перерисовать только список или ленту чата (поле ввода и фокус не трогаем). */
function dialogsRefresh() {
  try {
    const root = document.querySelector('[data-dlg]');
    if (!root) return;
    const d = dlgCurrent();
    if (!d) { if (!root.querySelector('[data-dlg-thread]')) { root.innerHTML = dlgListHTML(); bindDialogs(root); } return; }
    const feed = root.querySelector('[data-dlg-feed]');
    if (!feed) return;
    const near = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 80;
    feed.innerHTML = dlgFeedHTML();
    if (near) feed.scrollTop = feed.scrollHeight;
    dlgMarkRead();
  } catch (e) {}
}
MsgStore.subs.add(() => { dialogsRefresh(); try { document.dispatchEvent(new CustomEvent('dialogs-change')); } catch (e) {} });
