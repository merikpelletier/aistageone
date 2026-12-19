const UPDATE_INTERVAL_MS = 30 * 60 * 1000;

export function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return;

  const publication = location.pathname.match(/^\/mobile\/MOB-[A-F0-9]{1,64}(?=\/?$)/)?.[0];
  const start = async () => {
    try {
      const registration = await navigator.serviceWorker.register(publication ? '/mim-sw.js' : '/sw.js', {
        scope: publication || '/',
        updateViaCache: 'none',
      });

      const checkForUpdate = () => registration.update().catch(() => {});
      window.setInterval(checkForUpdate, UPDATE_INTERVAL_MS);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') checkForUpdate();
      });
    } catch (error) {
      console.error('Service worker registration failed:', error);
    }
  };
  if (publication || document.readyState === 'complete') start();
  else window.addEventListener('load',start,{once:true});
}
