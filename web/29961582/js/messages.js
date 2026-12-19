/* Сообщения пары: «Скажи ему» (Ж) и «Как поддержать» (М) — один компонент.
   mountMessages(container, {role, cid, uid, partnerName}). Данные: couples/{cid}/messages/{id}
   {from, to, kind: compliment|hint|ready, text (≤2000), createdAt, readAt}. Подписка одна на всё приложение, не в render. */
const MSG_MAX = 2000;
const MSG_TYPING_TTL = 12000;
const MsgTyping = { key: null, ref: null, unsub: null, until: 0, timer: null, lastWrite: 0 };
const MSG_SLOTS = { her: ['her-ask-help', 'her-ask-quiet', 'her-after-sharp'], him: ['him-she-sad', 'him-she-tired', 'him-she-irritated', 'him-she-happy'] };
const MSG_FALLBACK = {
  her: ['Мне сейчас нужна тишина, это не про тебя.', 'Обними меня, пожалуйста, и ничего не говори.', 'Мне тяжело, помоги с одним делом по дому.'],
  him: ['Ты справляешься, я рядом.', 'Хочешь, возьму на себя ужин?', 'Мне нравится, как ты это делаешь.']
};
const MSG_COMPLIMENTS = ['Ты красивая, особенно сегодня.', 'Мне с тобой спокойно.', 'Я горжусь тобой.'];
const MSG_TITLES = {
  her: { head: 'Скажи ему', hint: 'Короткая фраза, когда трудно сказать самой', own: 'Своими словами' },
  him: { head: 'Как поддержать', hint: 'Комплимент или подсказка без лишних слов', own: 'Своими словами' }
};

/** Сохраняем содержимое и абзацы; слишком длинный текст отклоняется, а не обрезается. */
function msgClean(t) { return String(t == null ? '' : t).replace(/\r\n?/g, '\n').trim(); }
function msgValid(t) { const s = msgClean(t); return s.length > 0 && s.length <= MSG_MAX; }
/** Готовые фразы роли: утверждённые из texts.js, иначе встроенные. Возвращает [{kind, text}]. */
function msgPresets(role, season, pick) {
  const r = role === 'him' ? 'him' : 'her', out = [];
  const pk = pick || (typeof pickTexts === 'function' ? pickTexts : null);
  const seen = new Set(), add = (kind, text) => { const t = msgClean(text); if (msgValid(t) && !seen.has(t)) { seen.add(t); out.push({ kind, text: t }); } };
  for (const slot of MSG_SLOTS[r]) {
    let a = []; try { a = pk ? pk('ready-reply', season || 'any', slot, [], 1) : []; } catch (e) {}
    (a || []).forEach(t => add(r === 'her' ? 'ready' : 'hint', t));
  }
  if (!out.length) MSG_FALLBACK[r].forEach(t => add(r === 'her' ? 'ready' : 'hint', t));
  if (r === 'him') MSG_COMPLIMENTS.forEach(t => add('compliment', t));
  return out;
}
function msgTime(m) { const c = m && m.createdAt; return c && c.toMillis ? c.toMillis() : (typeof c === 'number' ? c : 0); }
/** Новые первыми; непрочитанные = нет readAt. */
function msgSort(list) { return (list || []).slice().sort((a, b) => msgTime(b) - msgTime(a)); }
const msgUnread = list => (list || []).filter(m => !m.readAt).length;

const MsgStore = { key: null, unsub: null, list: [], sent: [], err: false, subs: new Set(), local: false };
function msgLocalOn() { return typeof fb === 'undefined' || !fb || (typeof Demo !== 'undefined' && Demo.d); }
function msgNotify() { MsgStore.subs.forEach(f => { try { f(); } catch (e) {} }); }
/** Демо: входящие (to==uid) и отправленные (from==uid) из localStorage 'is-msgs'. */
function msgLocalLoad(uid) {
  const all = []; try { (lsGet('is-msgs', []) || []).forEach(m => all.push(m)); } catch (e) {}
  MsgStore.list = msgSort(all.filter(m => m.to === uid)); MsgStore.sent = msgSort(all.filter(m => m.from === uid));
}
/** Вся переписка: входящие + отправленные без дублей, старые сверху (для ленты чата). */
function msgThread(incoming, sent) {
  const seen = new Set(), out = [];
  (incoming || []).concat(sent || []).forEach(m => { const k = m.id == null ? m : m.id; if (!seen.has(k)) { seen.add(k); out.push(m); } });
  return out.sort((a, b) => msgTime(a) - msgTime(b));
}
const msgAll = () => msgThread(MsgStore.list, MsgStore.sent);
function msgSubscribe(cid, uid) {
  const key = cid + '|' + uid + '|' + (msgLocalOn() ? 'l' : 'c');
  if (MsgStore.key === key) return;
  try { MsgStore.unsub && MsgStore.unsub(); } catch (e) {}
  MsgStore.key = key; MsgStore.list = []; MsgStore.sent = []; MsgStore.err = false; MsgStore.unsub = null; MsgStore.local = msgLocalOn();
  if (MsgStore.local) { try { msgLocalLoad(uid); } catch (e) {} return; }
  try {
    const col = fb.db.collection('couples/' + cid + '/messages'), onErr = () => { MsgStore.err = true; msgNotify(); };
    const u1 = col.where('to', '==', uid).limit(50).onSnapshot(
      s => { MsgStore.list = msgSort(s.docs.map(d => ({ id: d.id, ...d.data() }))); MsgStore.err = false; msgNotify(); }, onErr);
    const u2 = col.where('from', '==', uid).limit(50).onSnapshot(
      s => { MsgStore.sent = msgSort(s.docs.map(d => ({ id: d.id, ...d.data() }))); msgNotify(); }, onErr);
    MsgStore.unsub = () => { try { u1(); } catch (e) {} try { u2(); } catch (e) {} };
  } catch (e) { MsgStore.err = true; }
}
/** В сеть уходит только отметка времени, никогда содержимое черновика. Истёкшая отметка игнорируется. */
function msgTypingFresh(ts, now = Date.now()) {
  return Number.isFinite(ts) && ts > now - MSG_TYPING_TTL && ts <= now + 3000;
}
function msgTypingStop() {
  const ref = MsgTyping.ref;
  if (ref && MsgTyping.lastWrite) ref.delete().catch(() => {});
  MsgTyping.lastWrite = 0;
}
function msgTypingUnbind() {
  msgTypingStop();
  MsgTyping.unsub && MsgTyping.unsub();
  clearTimeout(MsgTyping.timer);
  Object.assign(MsgTyping, { key: null, ref: null, unsub: null, timer: null, until: 0 });
}
function msgTypingBind(cid, uid, to, changed) {
  const key = cid + '|' + uid + '|' + to;
  if (!cid || !uid || !to || msgLocalOn()) { msgTypingUnbind(); return; }
  if (MsgTyping.key === key) { changed(); return; }
  msgTypingUnbind();
  try {
    MsgTyping.key = key;
    MsgTyping.ref = fb.db.doc('couples/' + cid + '/typing/' + uid);
    const apply = (ts) => {
      clearTimeout(MsgTyping.timer);
      MsgTyping.until = msgTypingFresh(ts) ? ts + MSG_TYPING_TTL : 0;
      changed();
      if (MsgTyping.until) MsgTyping.timer = setTimeout(() => { MsgTyping.until = 0; changed(); }, Math.max(0, MsgTyping.until - Date.now() + 5));
    };
    MsgTyping.unsub = fb.db.doc('couples/' + cid + '/typing/' + to).onSnapshot(s => {
      const ts = (s.data() || {}).updatedAt;
      apply(ts && typeof ts.toMillis === 'function' ? ts.toMillis() : null);
    }, () => apply(null));
  } catch (e) { msgTypingUnbind(); }
}
function msgTypingReport() {
  const n = Date.now(), { ref, lastWrite } = MsgTyping;
  if (!ref || n - lastWrite < 6000 || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
  MsgTyping.lastWrite = n;
  ref.set({ updatedAt: firebase.firestore.FieldValue.serverTimestamp() }).catch(() => { if (MsgTyping.lastWrite === n) MsgTyping.lastWrite = 0; });
}
async function msgSend(cid, from, to, kind, text) {
  const t = msgClean(text);
  if (!msgValid(t)) return false;
  try {
    if (msgLocalOn()) {
      const all = lsGet('is-msgs', []) || []; all.push({ id: rid(8), from, to, kind, text: t, createdAt: Date.now(), readAt: null });
      lsSet('is-msgs', all.slice(-100)); msgLocalLoad(from); msgNotify(); return true;
    }
    const ref = await fb.db.collection('couples/' + cid + '/messages').add({ from, to, kind, text: t, createdAt: firebase.firestore.FieldValue.serverTimestamp(), readAt: null });
    if (typeof pushNotify === 'function') pushNotify('message', ref.id);
    return true;
  } catch (e) { return false; }
}
const MsgRead = new Set();
async function msgMarkRead(cid, ids) {
  try {
    if (msgLocalOn()) {
      const all = lsGet('is-msgs', []) || []; all.forEach(m => { if (ids.includes(m.id) && !m.readAt) m.readAt = Date.now(); }); lsSet('is-msgs', all);
      MsgStore.list.forEach(m => { if (ids.includes(m.id)) m.readAt = Date.now(); }); return;
    }
    const fresh = ids.filter(id => !MsgRead.has(id)); fresh.forEach(id => MsgRead.add(id));
    await Promise.all(fresh.map(id => fb.db.doc('couples/' + cid + '/messages/' + id).update({ readAt: firebase.firestore.FieldValue.serverTimestamp() }).catch(() => MsgRead.delete(id))));
  } catch (e) {}
}

const MSG_KIND = { compliment: 'Комплимент', hint: 'Подсказка', ready: 'Готовая фраза' };
const MsgUI = { draft: '', open: false };

function mountMessages(container, o) {
  try {
    if (!container || !o || !o.cid || !o.uid) { if (container) container.innerHTML = ''; return; }
    const role = o.role === 'him' ? 'him' : 'her', T = MSG_TITLES[role];
    const to = (typeof S !== 'undefined' && S.couple) ? (role === 'her' ? S.couple.him : S.couple.her) : null;
    msgSubscribe(o.cid, o.uid);
    const pn = o.partnerName ? String(o.partnerName).split(' ')[0] : '';
    const view = () => {
      if (!container.isConnected) { MsgStore.subs.delete(view); return; }
      const list = MsgStore.list, un = msgUnread(list);
      const presets = msgPresets(role, typeof info === 'function' ? info(today(), cycle()).season : 'any');
      const btns = presets.map((p, i) => `<div class="msg-p"><span>${esc(p.text)}</span><button class="btn sm" data-msg-p="${i}"${to ? '' : ' disabled'}>Отправить</button></div>`).join('');
      const inbox = MsgUI.open ? (list.length ? list.map(m => `<div class="msg-in${m.readAt ? '' : ' new'}"><small>${MSG_KIND[m.kind] || ''}${m.readAt ? '' : ' · новое'}</small><div>${esc(m.text)}</div></div>`).join('')
        : `<span class="small muted">${MsgStore.err ? 'Нет связи, сообщения не загрузились' : 'Пока ничего нет'}</span>`) : '';
      container.innerHTML = `<div class="msg-box"><div class="row" style="justify-content:space-between"><b>${T.head}</b>
        <button class="msg-open" data-msg-open>${MsgUI.open ? 'Скрыть' : 'Входящие'}${un ? ` <span class="dot">${un}</span>` : ''}</button></div>
        <span class="small muted">${T.hint}${to ? '' : ' (пара ещё не собрана)'}</span>${MsgUI.open ? `<div class="msg-list">${inbox}</div>` : ''}
        <div class="msg-presets">${btns}</div>
        <textarea class="f msg-own" rows="2" maxlength="${MSG_MAX}" placeholder="${T.own}${pn ? ' для ' + esc(pn) : ''}">${esc(MsgUI.draft)}</textarea>
        <div class="row" style="justify-content:space-between"><small class="muted msg-cnt">${MsgUI.draft.length}/${MSG_MAX}</small>
        <span class="row" style="gap:6px">${role === 'him' ? '<button class="btn sm ghost" data-msg-own="compliment"' + (to ? '' : ' disabled') + '>Комплимент</button>' : ''}<button class="btn sm" data-msg-own="${role === 'him' ? 'hint' : 'ready'}"${to ? '' : ' disabled'}>${role === 'him' ? 'Подсказка' : 'Отправить'}</button></span></div></div>`;
      const ta = container.querySelector('.msg-own');
      ta.oninput = () => { MsgUI.draft = ta.value; container.querySelector('.msg-cnt').textContent = MsgUI.draft.length + '/' + MSG_MAX; };
      const send = async (kind, text, own) => {
        if (!to) return;
        if (!msgValid(text)) { try { toast('Напиши хотя бы несколько слов'); } catch (e) {} return; }
        const ok = await msgSend(o.cid, o.uid, to, kind, text);
        try { toast(ok ? 'Отправлено' : 'Не отправилось, попробуй ещё раз'); } catch (e) {}
        if (ok && own) MsgUI.draft = '';
        view();
      };
      container.querySelectorAll('[data-msg-p]').forEach(b => b.onclick = () => { const p = presets[+b.dataset.msgP]; send(p.kind, p.text, false); });
      container.querySelectorAll('[data-msg-own]').forEach(b => b.onclick = () => send(b.dataset.msgOwn, MsgUI.draft, true));
      container.querySelector('[data-msg-open]').onclick = () => {
        MsgUI.open = !MsgUI.open;
        if (MsgUI.open) { const ids = list.filter(m => !m.readAt).map(m => m.id); if (ids.length) msgMarkRead(o.cid, ids); }
        view();
      };
    };
    MsgStore.subs.forEach(f => { if (f.__c && !f.__c.isConnected) MsgStore.subs.delete(f); });
    view.__c = container; MsgStore.subs.add(view);
    view();
  } catch (e) { try { container.innerHTML = '<span class="small muted">Сообщения пока недоступны</span>'; } catch (e2) {} }
}
if (typeof module !== 'undefined') module.exports = { msgClean, msgValid, msgPresets, msgSort, msgUnread, msgThread, MSG_MAX, msgTypingFresh };
