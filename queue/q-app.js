/* Fluffed staff app: lets the staff board install on a tablet like an app
   (home-screen icon, opens full screen, still opens when the Wi-Fi drops).
   Loaded by staff.html only, before q-staff.js. */
window.FQ = window.FQ || {};
(function () {
  const A = FQ.app = { prompt: null };
  const subs = [];
  const tell = () => subs.forEach(f => { try { f(); } catch (e) { console.error(e); } });
  A.onChange = f => subs.push(f);

  const mq = window.matchMedia ? matchMedia('(display-mode: standalone), (display-mode: fullscreen)') : null;
  A.installed = () => !!((mq && mq.matches) || navigator.standalone);
  // iPadOS Safari says it is a Mac, so also look for a touch screen
  A.ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  // what "install" does in this browser:
  // 'prompt' = Chrome, Edge, Samsung (their own install pop-up)
  // 'ios'    = iPad / iPhone (Share, then Add to Home Screen)
  // 'menu'   = any other browser (its menu has the option)
  // ''       = already running as the app
  A.how = () => (A.installed() ? '' : A.prompt ? 'prompt' : A.ios ? 'ios' : 'menu');

  addEventListener('beforeinstallprompt', e => { e.preventDefault(); A.prompt = e; tell(); });
  addEventListener('appinstalled', () => { A.prompt = null; A.justInstalled = true; tell(); });
  if (mq && mq.addEventListener) mq.addEventListener('change', tell);

  A.install = async () => {
    const p = A.prompt;
    if (!p) return false;
    A.prompt = null; // each pop-up can only be shown once
    p.prompt();
    const r = await p.userChoice.catch(() => null);
    tell();
    return !!(r && r.outcome === 'accepted');
  };

  if (A.installed()) document.documentElement.classList.add('is-app');

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    addEventListener('load', () => {
      navigator.serviceWorker.register('staff-sw.js', { scope: 'staff' }).catch(e => console.warn('offline copy not set up', e));
    });
  }
})();
