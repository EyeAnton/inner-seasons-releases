/* Профиль: имя, аватар, вес, возраст (users/{uid}.about — видит только сам человек) + настройки приложения ниже.
 * Расширяется: новое поле = строка в PROFILE_FIELDS (тип, пределы) — разметка, сохранение и проверка общие. */
const PROFILE_FIELDS = [
  { k: 'name', label: 'Имя', type: 'text', max: 40, ph: 'Как к тебе обращаться' },
  { k: 'age', label: 'Возраст', type: 'number', min: 12, max: 99, unit: 'лет', ph: '—' },
  { k: 'weight', label: 'Вес', type: 'number', min: 30, max: 250, unit: 'кг', step: 0.1, ph: '—' }
];
const PROFILE_AVATARS = ['🌸', '🌙', '🌿', '☀️', '🍂', '❄️', '🦋', '🐈'];
/** Приводит введённое к допустимому: текст обрезан, числа в пределах или null (пусто/мусор). */
function profileClean(k, v) {
  const f = PROFILE_FIELDS.find(x => x.k === k); if (!f) return null;
  if (f.type === 'text') { const s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, f.max); return s || null; }
  const raw = String(v == null ? '' : v).trim().replace(',', '.');
  const n = /^\d+(?:\.\d+)?$/.test(raw) ? Number(raw) : NaN;
  if (!isFinite(n)) return null;
  const r = f.step ? Math.round(n * 10) / 10 : Math.round(n);
  return r < f.min || r > f.max ? null : r;
}

function viewProfile() {
  const a = myAbout(), her = role() === 'her', photo = S.user && S.user.photo;
  const cur = a.avatar || (photo ? 'photo' : 'letter');
  const avas = [...(photo ? ['photo'] : []), 'letter', ...PROFILE_AVATARS];
  const avaBtn = v => `<button class="avopt ${cur === v ? 'on' : ''}" data-ava="${esc(v)}" aria-label="${v === 'photo' ? 'Фото из Google' : v === 'letter' ? 'Первая буква имени' : 'Аватар ' + v}" aria-pressed="${cur === v}">${v === 'photo' ? `<img src="${esc(photo)}" alt="" referrerpolicy="no-referrer">` : v === 'letter' ? esc((myName() || '?')[0].toUpperCase()) : v}</button>`;
  const named = PROFILE_FIELDS[0];
  const field = f => `<label class="pfield" for="pf-${f.k}"><span>${f.label}</span><span class="pin"><input id="pf-${f.k}" data-pf="${f.k}" type="${f.type === 'number' ? 'text' : 'text'}" ${f.type === 'number' ? `inputmode="decimal"` : 'autocomplete="nickname"'} maxlength="${f.type === 'text' ? f.max : 5}" placeholder="${esc(f.ph)}" value="${a[f.k] != null ? esc(a[f.k]) : f.k === 'name' ? esc(myName()) : ''}">${f.unit ? `<em>${f.unit}</em>` : ''}</span></label>`;
  return `<div class="bar"><span class="row" style="gap:6px"><button class="icon-btn back" data-go-back aria-label="Назад">${ic('back')}</button><h1>Профиль</h1></span></div>
  <div class="content s-profile">
    <div class="card pcard">
      <div class="phead">${avatarHtml(72)}<span class="pt"><b>${esc(myName() || 'Без имени')}</b><span class="small muted">${her ? 'веду свой цикл' : 'партнёр'}${S.user && S.user.email ? ' · ' + esc(S.user.email) : ''}</span></span></div>
      <div class="tile pidentity">
        <label for="pf-name"><b>${her ? 'Имя в профиле и в паре' : 'Имя в профиле'}</b></label>
        <form id="pf-name-form" class="pf-name-form"><input class="f" id="pf-name" type="text" value="${esc(a.name || (her && S.couple?.herName) || myName())}" placeholder="${esc(named.ph)}" maxlength="40" required autocomplete="nickname">
        <button class="btn" type="submit">Сохранить</button></form>
        <span class="small muted">${her ? 'Это имя видит партнёр. Возраст и вес видишь только ты.' : 'Имя в профиле, возраст и вес видишь только ты.'}</span>
      </div>
      <div class="tile"><b class="small">Аватар</b><div class="avopts">${avas.map(avaBtn).join('')}</div></div>
      <div class="tile pfields pmetrics">${PROFILE_FIELDS.slice(1).map(field).join('')}</div>
    </div>
    <div class="sec-h">Настройки</div>
    ${viewSettings(true)}
  </div>`;
}

function bindProfile(app) {
  const form = $('#pf-name-form', app);
  if (form) form.onsubmit = async e => {
    e.preventDefault();
    const field = $('#pf-name', form), button = $('button', form);
    const name = profileClean('name', field.value);
    if (!name) return toast('Введи имя');
    button.disabled = true;
    try {
      await Store.saveDisplayName(name);
      toast('Имя сохранено');
    } catch (e) { toast('Имя не сохранилось. Попробуй ещё раз.'); }
    finally { button.disabled = false; }
  };
  $$('[data-ava]', app).forEach(b => b.onclick = () => Store.saveProfile({ about: { ...myAbout(), avatar: b.dataset.ava } }).catch(e => toast('Не сохранилось: ' + (e.code || e.message))));
  $$('[data-pf]', app).forEach(inp => inp.onchange = () => {
    const k = inp.dataset.pf, v = profileClean(k, inp.value), raw = inp.value.trim();
    if (raw && v == null) { const f = PROFILE_FIELDS.find(x => x.k === k); toast(`${f.label}: от ${f.min} до ${f.max} ${f.unit || ''}`.trim()); return; }
    const about = { ...myAbout(), [k]: v };   // пусто → null: set(merge) в Firestore не удаляет ключи
    Store.saveProfile({ about }).then(() => toast('Сохранено')).catch(e => toast('Не сохранилось: ' + (e.code || e.message)));
  });
}
if (typeof module !== 'undefined') module.exports = { profileClean, PROFILE_FIELDS };
