/* Старт */
/* ================= старт ================= */
applyTheme();
try { Store.init(); } catch (e) { $('#app').innerHTML = '<p class="pad">Ошибка запуска: ' + esc(e.message) + '</p>'; }
render();
notifyOnStart();
textsLoad();
// Фоновые и холодные FCM intent поступают через одноразовый нативный мост.
// Наблюдаем готовность экрана (в частности завершение входа/разблокировки),
// не вмешиваясь в render() и не обращаясь за содержимым уведомления.
if (A && A.takePushTarget) {
  const target = document.getElementById('app');
  if (target && typeof MutationObserver !== 'undefined') {
    new MutationObserver(PartnerPushRoute.wake).observe(target, { childList: true, attributes: true, attributeFilter: ['data-b'] });
  }
  PartnerPushRoute.wake();
}
