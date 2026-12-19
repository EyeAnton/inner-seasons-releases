/* Свайп по строке: открыть действия (отметить, удалить, отправить) — общий компонент.
 * Разметка: .swipe[data-swipe-id] > .sw-acts.sw-left (открывается свайпом вправо) + .sw-acts.sw-right (свайпом влево) + .sw-body.
 * Swipe.bind(root, onAct) — onAct(id, act, el); Swipe.closeAll(). */

/** Решение при отпускании. dx — смещение тела (<0 влево, открывает .sw-right), vx — скорость px/мс (знак как у dx),
 * actW — ширины действий {left, right} (или число для обеих), width — ширина строки, state — 'closed'|'left'|'right' (что открыто до жеста).
 * → 'open-left' (тело сдвинуто влево) | 'open-right' | 'close' | 'full-left' (длинный свайп влево = удалить). */
function swipeDecide({ dx, vx = 0, actW, width = 360, state = 'closed' }) {
  const wl = typeof actW === 'object' ? (actW.left || 0) : (actW || 0), wr = typeof actW === 'object' ? (actW.right || 0) : (actW || 0);
  const FLICK = 0.5;
  if (dx < 0 && wr) {
    if (-dx > width * 0.6) return 'full-left';
    if (vx < -FLICK || -dx > wr / 2) return 'open-left';
    return 'close';
  }
  if (dx > 0 && wl) {
    if (vx > FLICK || dx > wl / 2) return 'open-right';
    return 'close';
  }
  return 'close';
}

const Swipe = (() => {
  let openEl = null;
  const setX = (el, x, anim) => {
    const b = el.querySelector(':scope > .sw-body');
    b.style.transition = anim ? 'transform .2s ease-out' : 'none';
    b.style.transform = x ? `translateX(${x}px)` : '';
  };
  const widths = el => {
    const l = el.querySelector(':scope > .sw-left'), r = el.querySelector(':scope > .sw-right');
    return { left: l ? l.offsetWidth : 0, right: r ? r.offsetWidth : 0 };
  };
  function close(el, anim = true) {
    if (!el) return;
    setX(el, 0, anim); el.classList.remove('sw-open-l', 'sw-open-r', 'sw-drag-l', 'sw-drag-r');
    if (openEl === el) openEl = null;
  }
  function open(el, side, w) {
    if (openEl && openEl !== el) close(openEl);
    openEl = el;
    el.classList.remove('sw-drag-l', 'sw-drag-r');
    el.classList.toggle('sw-open-l', side === 'left'); el.classList.toggle('sw-open-r', side === 'right');
    setX(el, side === 'left' ? -w.right : w.left, true);
  }
  function closeAll() { if (openEl) close(openEl); }

  function bindOne(el, onAct) {
    if (el.dataset.sw) return; el.dataset.sw = '1';
    const body = el.querySelector(':scope > .sw-body');
    if (!body) return;
    const id = el.dataset.swipeId;
    let st = null, moved = false;
    const state = () => el.classList.contains('sw-open-l') ? 'left' : el.classList.contains('sw-open-r') ? 'right' : 'closed';
    const clampX = (x, w) => Math.max(-(w.right ? el.offsetWidth : 0), Math.min(w.left ? w.left * 1.4 : 0, x));
    body.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const w = widths(el), s = state();
      if (!w.left && !w.right) return;
      st = { x: e.clientX, y: e.clientY, t: Date.now(), px: e.clientX, pt: Date.now(), v: 0, w, s, base: s === 'left' ? -w.right : s === 'right' ? w.left : 0, dir: null, id: e.pointerId };
      moved = false;
    });
    body.addEventListener('pointermove', e => {
      if (!st || e.pointerId !== st.id) return;
      const dx = e.clientX - st.x, dy = e.clientY - st.y;
      if (!st.dir) {
        if (Math.abs(dx) < 9 && Math.abs(dy) < 9) return;
        if (Math.abs(dx) > Math.abs(dy)) {
          st.dir = 'h'; moved = true;
          if (openEl && openEl !== el) close(openEl);
          try { body.setPointerCapture(e.pointerId); } catch (_) {}
        } else { st = null; return; }
      }
      const now = Date.now(), dt = now - st.pt;
      if (dt > 0) st.v = (e.clientX - st.px) / dt;
      st.px = e.clientX; st.pt = now;
      const x = clampX(st.base + dx, st.w);
      el.classList.toggle('sw-drag-l', x < 0); el.classList.toggle('sw-drag-r', x > 0);
      setX(el, x, false);
      e.preventDefault();
    });
    const end = e => {
      if (!st || e.pointerId !== st.id) return;
      const s = st; st = null;
      if (s.dir !== 'h') return;
      const m = new DOMMatrixReadOnly(getComputedStyle(body).transform);
      const dx = m.m41, r = swipeDecide({ dx, vx: s.v, actW: s.w, width: el.offsetWidth, state: s.s });
      if (r === 'open-left') open(el, 'left', s.w);
      else if (r === 'open-right') open(el, 'right', s.w);
      else if (r === 'full-left') { close(el); if (onAct) onAct(id, 'delete', el); }
      else close(el);
    };
    body.addEventListener('pointerup', end);
    body.addEventListener('pointercancel', e => { if (st && e.pointerId === st.id) { const had = st.dir === 'h'; st = null; if (had) close(el); } });
    // тап по открытой строке закрывает; после жеста клик гасим
    body.addEventListener('click', e => {
      if (moved) { moved = false; e.stopPropagation(); e.preventDefault(); return; }
      if (state() !== 'closed') { e.stopPropagation(); e.preventDefault(); close(el); }
    }, true);
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-act]');
      if (!b || !el.contains(b) || body.contains(b)) return;
      e.stopPropagation(); close(el);
      if (onAct) onAct(id, b.dataset.act, el);
    });
  }

  function bind(root, onAct) {
    if (!root) return;
    root.querySelectorAll('.swipe').forEach(el => bindOne(el, onAct));
  }
  if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('pointerdown', e => { if (openEl && !openEl.contains(e.target)) close(openEl); }, true);
  return { bind, closeAll, close, decide: swipeDecide };
})();
