// Push: токен FCM берёт нативная оболочка (Android.fcmToken / window.__onFcmToken), страница кладёт его
// в users/{uid}.fcmTokens. В обычном вебе и WebView без Firebase-ресурсов ничего не делает.
// Пуш партнёру шлёт бесплатный Cloudflare Worker (worker/ в репо; Cloud Functions на Spark не работают):
// после записи страница зовёт pushNotify(kind, id), Worker сам читает документ и шлёт только шаблонную фразу,
// текста записей и сообщений в пуше нет. Нет сети или Worker не настроен — тихо ничего.
const PUSH_URL = 'https://inner-seasons-push.leritosha.workers.dev/notify';
/** kind: message | shared | status; id — ид документа (для status не нужен). Никогда не бросает. */
function pushNotify(kind, id) {
  try {
    if (typeof fb === 'undefined' || !fb || !fb.auth || !fb.auth.currentUser || typeof S === 'undefined' || !S.couple) return;
    if (typeof LOCAL_EMU !== 'undefined' && LOCAL_EMU) return;
    const cid = S.couple.id;
    fb.auth.currentUser.getIdToken()
      .then(t => fetch(PUSH_URL, { method: 'POST', headers: { authorization: 'Bearer ' + t, 'content-type': 'application/json' },
        body: JSON.stringify({ cid, kind, id: id || '' }) }))
      .catch(() => {});
  } catch (e) {}
}
(function () {
  let pushed = '';
  function save(tok) {
    if (!tok || typeof S === 'undefined' || !S.user || typeof fb === 'undefined' || !fb) return;
    if (A && A.notificationsAllowed && !A.notificationsAllowed()) return;
    const key = S.user.uid + '|' + tok;
    if (key === pushed) return;
    pushed = key;
    fb.db.doc('users/' + S.user.uid).set({ fcmTokens: firebase.firestore.FieldValue.arrayUnion(tok) }, { merge: true })
      .catch(() => { if (pushed === key) pushed = ''; });
  }
  window.__onFcmToken = save;
  // вход и токен приходят в любом порядке: проверяем, пока оба не сойдутся
  if (typeof A !== 'undefined' && A && A.fcmToken) {
    setInterval(() => { try { save(A.fcmToken()); } catch (e) {} }, 4000);
  }
})();

// Уведомление несёт только тип и непрозрачные id. Содержимое открывается по обычным
// правилам доступа после входа и разблокировки. Старые оболочки работают без этого моста.
const PartnerPushRoute = (() => {
  const msgKinds = new Set(['compliment', 'hint', 'ready', 'message']);
  const validId = x => typeof x === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(x);
  function parse(raw) {
    try {
      const x = JSON.parse(raw);
      if (!x || !validId(x.cid) || (!msgKinds.has(x.kind) && !['sharedNote', 'status'].includes(x.kind))) return null;
      if (x.id && !validId(x.id)) return null;
      return { kind: x.kind, cid: x.cid, id: x.id || '' };
    } catch (e) { return null; }
  }
  let next = null, timer = null;
  function schedule() {
    if (timer !== null) return;
    timer = setTimeout(() => { timer = null; tick(); }, 250);
  }
  function unavailable() { toast('Объект из уведомления больше недоступен'); }
  function tick() {
    if (!next) return;
    const app = document.getElementById('app');
    if (!S.authReady || B.locked || (app && app.dataset.b) || (S.user && (S.loading || !S.profile))) return schedule();
    if (!S.user) return; // вход может потребовать действий; render() из start.js ниже разбудит маршрут
    if (!S.couple) {
      if (S.profile && S.profile.coupleId === next.cid && Date.now() < next.until) return schedule();
      next = null; return unavailable();
    }
    if (S.couple.id !== next.cid || (S.user.uid !== S.couple.her && S.user.uid !== S.couple.him)) {
      next = null; return unavailable();
    }
    const p = next, message = msgKinds.has(p.kind);
    if (p.kind === 'status') {
      next = null;
      if (role() !== 'him' || S.partnerShare.status !== true) return unavailable();
      UI.tab = 'today'; UI.sub = null; render(); return;
    }
    const tab = message ? 'dialogs' : 'notes';
    if (!p.opened) {
      p.opened = true; p.until = Date.now() + 6000;
      UI.tab = tab;
      if (message) UI.chat = 'partner';
      render();
    } else if (UI.tab !== tab || (message && UI.chat !== 'partner')) {
      next = null; return; // пользователь успел перейти на другой экран
    }
    if (!p.id) { next = null; return; } // старый пуш без id
    const attr = message ? 'data-message-id' : 'data-note';
    const el = [...document.querySelectorAll('[' + attr + ']')].find(e => e.getAttribute(attr) === p.id);
    if (el) {
      next = null;
      el.classList.add('push-focus');
      el.scrollIntoView({ block: 'center', behavior: 'auto' });
      setTimeout(() => el.classList.remove('push-focus'), 3200);
      return;
    }
    if (Date.now() < p.until) return schedule();
    next = null; unavailable();
  }
  function wake() {
    try {
      const raw = A && A.takePushTarget && A.takePushTarget();
      if (raw) {
        const p = parse(raw);
        if (p) next = { ...p, until: Date.now() + 20000, opened: false };
      }
      if (next) schedule();
    } catch (e) {}
  }
  return { wake, parse };
})();
window.__pendingPartnerPush = PartnerPushRoute.wake;
