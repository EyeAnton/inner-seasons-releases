/* Лента записей: noteBubble, экран «Записи», отметки и отправка партнёру. Стили — css/feed.css, свайп — js/swipe.js */
/** Три центра — видит только автор (вызывается лишь для своих записей) */
function centersHtml(n) {
  const c = n.centers; if (!c) return '';
  const rows = [['thoughts', 'Мысли'], ['feelings', 'Чувства'], ['body', 'Ощущения']].filter(([k]) => c[k]);
  return rows.length ? `<span class="ncenters">${rows.map(([k, l]) => `<span><b>${l}:</b> ${esc(c[k])}</span>`).join('')}</span>` : '';
}

/** Отмеченные записи — только на этом телефоне */
const starredIds = () => { const a = lsGet('is-starred', []); return Array.isArray(a) ? a : []; };
const isStarred = id => starredIds().includes(id);
function toggleStar(id) {
  const a = starredIds(), i = a.indexOf(id);
  if (i < 0) a.push(id); else a.splice(i, 1);
  lsSet('is-starred', a);
  return i < 0;
}

const swAct = (act, icon, label) => `<button class="sw-act ${act}" data-act="${act}" aria-label="${label}">${ic(icon)}<span>${label}</span></button>`;
const starMark = n => isStarred(n.id) ? `<span class="bstar" title="Отмечено">${ic('star')}</span>` : '';
/** Резкость текста — строка-предупреждение для подтверждения отправки (пусто, если медиатор выключен или всё мягко) */
function sendWarning(n) {
  if (S.profile && S.profile.mediator === false) return '';
  const h = typeof harshness === 'function' ? harshness(n.text || '') : [];
  return h.length ? ` Предупреждение: текст звучит резко (${h.join(', ')}).` : '';
}

function noteBubble(n) {
  const me = n.author === S.user.uid, who = n.role === 'her' ? 'Она' : 'Партнёр';
  const mood = n.mood != null ? MOODS[n.mood][1].toLowerCase() : '';
  const meta = [me ? 'Я' : who, mood].filter(Boolean).join(' · ');
  const tags = tagBadges(n.tags);
  if (me) {
    const vis = n.private ? 'только мне' : n.role === 'him' ? 'откроется по её настройке' : (hasPartner() ? 'видит партнёр' : 'видишь только ты');
    const canSend = !!(n.private && hasPartner());
    const send = canSend ? `<button class="bsend" data-send="${n.id}" aria-label="Отправить партнёру">${ic('send')}</button>` : '';
    const left = swAct('star', 'star', isStarred(n.id) ? 'Снять' : 'Отметить') + (canSend ? swAct('send', 'send', 'Отправить') : '');
    return `<div class="swipe" data-swipe-id="${n.id}"><div class="sw-acts sw-left">${left}</div><div class="sw-acts sw-right">${swAct('delete', 'trash', 'Удалить')}</div>` +
      `<div class="sw-body"><div class="bub out ${canSend ? 'has-send' : ''}" data-note="${n.id}" data-priv="${n.private ? 1 : ''}">${starMark(n)}${esc(n.text || '—')}${tags}<small>${esc(meta)} · ${vis}</small>${centersHtml(n)}${send}</div></div></div>`;
  }
  const why = lockReasons(n);
  if (why.length) {
    const btn = role() === 'her' && visMode(rules()) === 'onRequest' ? `<button class="btn sm" data-reveal="${n.id}">Открыть</button>` : '';
    return `<div class="bub lock">${ic('lock', 'i" style="width:16px;height:16px')}<span>Заметка партнёра закрыта — ${why.join(' · ')}</span>${btn}</div>`;
  }
  return `<div class="swipe" data-swipe-id="${n.id}"><div class="sw-acts sw-left">${swAct('star', 'star', isStarred(n.id) ? 'Снять' : 'Отметить')}</div>` +
    `<div class="sw-body"><div class="bub in" data-note="${n.id}">${starMark(n)}${esc(n.text || '—')}${tags}<small>${esc(meta)}</small></div></div></div>`;
}

/** Отправить личную запись партнёру: копия уходит в общие, личная удаляется */
function sendNoteToPartner(n) {
  confirmSheet('Отправить партнёру?', 'Запись станет общей — партнёр увидит её по настройкам видимости, вернуть в «только мне» нельзя.' + sendWarning(n), 'Отправить', async () => {
    const { id, private: _p, owner, cid, centers, ...rest } = n;
    await Store.addNote({ ...rest, created: Date.now() }, false);
    await Store.delNote(n);
    toast('Отправлено');
  });
}

/** Привязать свайпы и стрелки отправки в root; вызывать после каждого render() */
function bindFeed(root) {
  if (!root) return;
  const find = id => allNotes().find(x => x.id === id);
  Swipe.bind(root, (id, act) => {
    const n = find(id); if (!n) return;
    if (act === 'delete') confirmSheet('Удалить запись?', 'Запись пропадёт насовсем.', 'Удалить', () => Store.delNote(n));
    else if (act === 'star') { const on = toggleStar(id); if (typeof render === 'function') render(); if (typeof toast === 'function') toast(on ? 'Отмечено' : 'Отметка снята'); }
    else if (act === 'send') sendNoteToPartner(n);
  });
  root.querySelectorAll('[data-send]').forEach(b => {
    if (b.dataset.sb) return; b.dataset.sb = '1';
    b.onclick = e => { e.stopPropagation(); const n = find(b.dataset.send); if (n) sendNoteToPartner(n); };
  });
}

function viewNotes() {
  const her = role() === 'her', list = visibleNotes();
  const lockedCount = her ? list.filter(n => n.role === 'him' && lockReasons(n).length).length : 0;
  let h = `<div class="bar"><h1>Записи</h1></div><div class="content notes" style="padding-top:4px">`;
  const draft = typeof composerReadDraft === 'function' ? composerReadDraft() : null;
  if (draft) h += `<section class="card notes-draft"><b>Личный черновик</b><span class="small muted">${fmtW(draft.date)} · только на этом устройстве</span><div class="row"><button class="btn" data-resume-draft>Продолжить</button><button class="btn ghost" data-delete-draft>Удалить</button></div></section>`;
  if (her && lockedCount) h += `<div class="warnbox">${ic('lock')}<span>${lockedCount} ${lockedCount === 1 ? 'заметка партнёра закрыта' : 'заметки партнёра закрыты'} — режим видимости в настройках</span></div>`;
  if (!list.length) h += `<div class="card" style="align-items:center;text-align:center;padding:32px 16px"><span class="ico">${ic('chat')}</span><b>Пока пусто</b><p class="small muted">${her ? 'Записывай, как ты себя чувствуешь — по записям виден твой цикл.' : 'Здесь будут её записи, которыми она делится, и твои наблюдения.'}</p></div>`;
  h += feed(list);
  return h + `</div>`;
}

/** Лента записей — одна для неё и для него: сезон — внешний блок с подписью, внутри даты и записи-плитки,
 * чужие закрытые заметки — замком (правила в noteBubble). */
function feed(list) {
  let h = '', band = null, last = '';
  for (const n of list.slice(0, 200)) {
    const sk = effectiveSeason(n.date);
    if (sk !== band) {
      if (band) h += '</div></div>';
      band = sk; last = '';
      const k = SEASONS[sk].key;
      h += `<div class="sband" style="--f:var(--${k});--fA:var(--${k}A)"><span class="sname">${SEASONS[sk].name.replace('\n', ' ')}</span><div class="feed">`;
    }
    if (n.date !== last) { last = n.date; h += `<div class="dsep"><span>${fmtW(n.date)}</span></div>`; }
    h += noteBubble(n);
  }
  return band ? h + '</div></div>' : h;
}
