'use strict';

/* Boot after the checkout and dashboard components have registered. */
window.addEventListener('DOMContentLoaded',async () => {
  const r = await j('/api/me');
  if (r.ok) await enterApp(r.data.staff);
  else {
    $('#login').classList.add('on');
    $('#app').classList.remove('on');
    $('#loginMsg').classList.add('err');
    $('#u').focus();
  }
});
