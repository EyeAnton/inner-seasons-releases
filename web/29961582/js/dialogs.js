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
  return `<div class="bar dlg-head"><button class="icon-btn dlg-back" data-chat-close aria-label="К списку бесед">${ic('back')}</button>${d.avatar()}<div class="dlg-peer"><h1>${esc(d.title())}</h1><small data-dlg-peer-status aria-live="polite">Личная переписка</small></div></div>
    <div class="dlg-thread" data-dlg-thread></div>`;
}
/** HTML вкладки «Диалоги»: список или (UI.chat) экран чата; чат дорисовывается в bindDialogs. */
function viewDialogs() {
  const d = dlgCurrent();
  return `<div class="dlg${d ? ' dlg-chat' : ''}" data-dlg>${d ? dlgChatHTML(d) : dlgListHTML()}</div>`;
}
/** Сумма непрочитанных по всем доступным собеседникам. */
function dialogsUnread() {
  let n = 0;
  DIALOGS.forEach(d => { try { if (d.available()) n += d.unread() || 0; } catch (e) {} });
  return n;
}

function dlgFitViewport() {
  const v = window.visualViewport, root = document.documentElement.style;
  const height = v && v.height ? Math.round(v.height) : window.innerHeight;
  const top = v && v.offsetTop > 0 ? Math.round(v.offsetTop) : 0;
  root.setProperty('--dlg-view-h', height + 'px');
  root.setProperty('--dlg-view-top', top + 'px');
}
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  window.addEventListener('resize', dlgFitViewport);
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', dlgFitViewport);
    window.visualViewport.addEventListener('scroll', dlgFitViewport);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) msgTypingStop(); });
}
function dlgPeerStatus() {
  const node = document.querySelector('[data-dlg-peer-status]');
  if (node) node.textContent = MsgTyping.until > Date.now() ? 'печатает…' : 'Личная переписка';
}

function bindDialogs(root) {
  if (!root) return;
  root.querySelectorAll('[data-chat]').forEach(b => b.onclick = () => { UI.chat = b.dataset.chat; render(); try { window.scrollTo(0, 0); } catch (e) {} });
  root.querySelectorAll('[data-chat-close]').forEach(b => b.onclick = () => { UI.chat = null; render(); });
  const d = dlgCurrent(), box = root.querySelector('[data-dlg-thread]');
  if (d && box) { try { dlgFitViewport(); d.mountThread(box); } catch (e) { box.innerHTML = '<span class="small muted">Чат пока недоступен</span>'; } }
  else { dlgLeave(); }
}

/* ——— чат с партнёром ——— */
const DlgThread = { box: null, draftKey: null, lastSent: 0, speech: null, nativeSpeech: null, idle: null };
if (typeof window !== 'undefined') window.__onMessageDictation = (id, text, error) => {
  const pending = DlgThread.nativeSpeech;
  if (!pending || pending.id !== id) return;
  DlgThread.nativeSpeech = null;
  pending.apply(text, error);
};
const DLG_KINDS = { compliment: 'Комплимент', hint: 'Подсказка', ready: '' };
const DLG_EMOJI = [['❤️', 'Сердце'], ['🫂', 'Объятие'], ['🙂', 'Улыбка'], ['✨', 'Звёздочки'], ['🤍', 'Белое сердце']];

function dlgLeave() {
  clearTimeout(DlgThread.idle); msgTypingUnbind();
  if (DlgThread.speech) {
    const speech = DlgThread.speech; DlgThread.speech = null;
    try { speech.abort(); } catch (e) {}
  }
  DlgThread.nativeSpeech = null;
  DlgThread.box = null;
}
function dlgFeedHTML() {
  const uid = dlgUid(), all = msgAll();
  if (!all.length) return `<span class="small muted dlg-empty">${MsgStore.err ? 'Нет связи, сообщения не загрузились' : 'Начни разговор или выбери готовую фразу.'}</span>`;
  return all.map(m => `<div data-message-id="${esc(m.id)}" class="dlg-b ${m.from === uid ? 'out' : 'in'}${m.from !== uid && !m.readAt ? ' new' : ''}"><div data-message-text>${esc(m.text)}</div><small>${DLG_KINDS[m.kind] ? esc(DLG_KINDS[m.kind]) + ' · ' : ''}${esc(dlgFmtTime(msgTime(m)))}</small></div>`).join('');
}
function dlgPartnerUid() { return S.couple ? (role() === 'her' ? S.couple.him : S.couple.her) : null; }

function dlgMountPartner(box) {
  dlgInit();
  if (DlgThread.box && DlgThread.box !== box) dlgLeave();
  DlgThread.box = box;
  const r = role() === 'him' ? 'him' : 'her', draftKey = S.couple.id + '|' + dlgUid();
  if (DlgThread.draftKey && DlgThread.draftKey !== draftKey) MsgUI.draft = '';
  DlgThread.draftKey = draftKey;
  const presets = msgPresets(r, typeof info === 'function' ? info(today(), cycle()).season : 'any');
  const nativeDictation = typeof A !== 'undefined' && A && typeof A.dictateMessage === 'function';
  const Speech = !nativeDictation && (window.SpeechRecognition || window.webkitSpeechRecognition);
  box.innerHTML = `<div class="dlg-feed" data-dlg-feed role="log" aria-label="Переписка" aria-live="off">${dlgFeedHTML()}</div>
    <div class="dlg-bar" data-dlg-bar>
      <div class="dlg-pickers"><div class="dlg-emojis" aria-label="Эмодзи">${DLG_EMOJI.map(([emoji,label]) => `<button type="button" data-dlg-emoji="${emoji}" aria-label="${label}">${emoji}</button>`).join('')}</div>
        <button type="button" class="dlg-phrases-btn" data-dlg-phrases aria-expanded="false" aria-controls="dlg-phrases">Готовые фразы</button></div>
      <div class="dlg-presets" id="dlg-phrases" hidden>${presets.map((p, i) => `<button type="button" class="dlg-pc" data-dlg-p="${i}">${esc(p.text)} <span aria-hidden="true">↵</span></button>`).join('')}</div>
      <div class="dlg-bar-row"><textarea class="f dlg-own" rows="1" aria-label="Сообщение" placeholder="Сообщение">${esc(MsgUI.draft)}</textarea>
        ${nativeDictation || Speech ? '<button type="button" class="dlg-mic" data-dlg-mic aria-label="Диктовать сообщение" aria-pressed="false">🎙</button>' : ''}
        <button type="button" class="dlg-go" data-dlg-own aria-label="Отправить">${ic('send')}</button></div>
      <div class="dlg-meta"><small class="muted" data-dlg-send-status role="status"></small><small class="muted dlg-cnt"></small></div></div>`;
  const ta = box.querySelector('.dlg-own'), cnt = box.querySelector('.dlg-cnt'), feed = box.querySelector('[data-dlg-feed]');
  const sendButton = box.querySelector('[data-dlg-own]'), status = box.querySelector('[data-dlg-send-status]');
  const panel = box.querySelector('.dlg-presets'), phrases = box.querySelector('[data-dlg-phrases]');
  let sending = false, picked = null;
  const panelOpen = on => { panel.hidden = !on; phrases.setAttribute('aria-expanded', String(on)); };
  const grow = () => {
    ta.style.height = 'auto';
    ta.style.height = Math.min(ta.scrollHeight, 108) + 'px';
    const n = msgClean(ta.value).length;
    cnt.textContent = n > MSG_MAX - 160 ? n + '/' + MSG_MAX : '';
    cnt.classList.toggle('over', n > MSG_MAX);
    sendButton.disabled = sending || !msgValid(ta.value);
    ta.setAttribute('aria-invalid', n > MSG_MAX ? 'true' : 'false');
  };
  const changed = () => {
    MsgUI.draft = ta.value; grow();
    if (msgClean(ta.value)) {
      msgTypingReport();
      clearTimeout(DlgThread.idle);
      DlgThread.idle = setTimeout(msgTypingStop, 7000);
    } else msgTypingStop();
  };
  ta.oninput = () => { picked = null; changed(); };
  ta.onblur = () => msgTypingStop();
  ta.onkeydown = e => { if (e.key === 'Escape' && !panel.hidden) { e.preventDefault(); panelOpen(false); } };
  box.querySelectorAll('button').forEach(b => b.onmousedown = e => e.preventDefault());
  phrases.onclick = () => panelOpen(panel.hidden);
  box.querySelectorAll('[data-dlg-p]').forEach(b => b.onclick = () => {
    const p = presets[+b.dataset.dlgP]; if (!p) return;
    const prior = ta.value;
    ta.value = prior.trim() ? prior + '\n' + p.text : p.text;
    picked = prior.trim() ? null : p;
    panelOpen(false); ta.focus(); changed();
  });
  box.querySelectorAll('[data-dlg-emoji]').forEach(b => b.onclick = () => {
    const a = ta.selectionStart, end = ta.selectionEnd;
    ta.setRangeText(b.dataset.dlgEmoji, a, end, 'end');
    ta.focus(); picked = null; changed();
  });
  const mic = box.querySelector('[data-dlg-mic]');
  if (mic && nativeDictation) mic.onclick = () => {
    if (DlgThread.nativeSpeech) return;
    const id = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
    const timer = setTimeout(() => {
      if (DlgThread.nativeSpeech && DlgThread.nativeSpeech.id === id) window.__onMessageDictation(id, null, 'unavailable');
    }, 90000);
    DlgThread.nativeSpeech = { id, apply: (value, error) => {
      clearTimeout(timer);
      if (!ta.isConnected) return;
      mic.disabled = false;
      status.textContent = error === 'cancelled' ? '' : error ? 'Не удалось распознать речь. Можно продолжить печатать.' : '';
      if (value) { ta.value += (ta.value && !/\s$/.test(ta.value) ? ' ' : '') + value; picked = null; changed(); }
    } };
    mic.disabled = true;
    status.textContent = 'Диктовка Android…';
    try { A.dictateMessage(id); } catch (e) { window.__onMessageDictation(id, null, 'unavailable'); }
  };
  if (mic && !nativeDictation) mic.onclick = () => {
    if (DlgThread.speech) { try { DlgThread.speech.stop(); } catch (e) {} return; }
    try {
      const rec = new Speech(); DlgThread.speech = rec;
      rec.lang = 'ru-RU'; rec.interimResults = false; rec.continuous = false;
      rec.onresult = e => {
        if (DlgThread.speech !== rec || !ta.isConnected) return;
        const value = Array.from(e.results).filter(x => x.isFinal).map(x => x[0].transcript).join(' ').trim();
        if (value) { ta.value += (ta.value && !/\s$/.test(ta.value) ? ' ' : '') + value; picked = null; changed(); }
      };
      rec.onerror = () => { status.textContent = 'Диктовка недоступна. Можно продолжить печатать.'; };
      rec.onend = () => {
        if (DlgThread.speech === rec) DlgThread.speech = null;
        mic.setAttribute('aria-pressed', 'false'); mic.setAttribute('aria-label', 'Диктовать сообщение');
        if (status.textContent === 'Слушаю…') status.textContent = '';
      };
      rec.start(); mic.setAttribute('aria-pressed', 'true'); mic.setAttribute('aria-label', 'Остановить диктовку');
      status.textContent = 'Слушаю…';
    } catch (e) { DlgThread.speech = null; status.textContent = 'Диктовка недоступна. Можно продолжить печатать.'; }
  };
  sendButton.onclick = async () => {
    const to = dlgPartnerUid(), raw = ta.value;
    if (sending || !to || !msgValid(raw)) return;
    sending = true; grow(); status.textContent = 'Отправляю…';
    clearTimeout(DlgThread.idle); msgTypingStop();
    const kind = picked && raw === picked.text ? picked.kind : (r === 'him' ? 'hint' : 'ready');
    const ok = await msgSend(S.couple.id, dlgUid(), to, kind, raw);
    sending = false;
    if (ok && DlgThread.draftKey === draftKey && MsgUI.draft === raw) {
      MsgUI.draft = ''; if (ta.value === raw) ta.value = ''; picked = null;
    }
    if (!box.isConnected) return;
    status.textContent = ok ? 'Отправлено ✓' : 'Не отправилось. Черновик сохранён.';
    grow();
    dialogsRefresh();
    if (ok) {
      feed.scrollTop = feed.scrollHeight;
      const recent = feed.querySelector('.dlg-b.out:last-child'); if (recent) recent.classList.add('just-sent');
    }
  };
  msgTypingBind(S.couple.id, dlgUid(), dlgPartnerUid(), dlgPeerStatus);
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
