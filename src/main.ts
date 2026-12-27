import './styles.css';
import { registerSW } from 'virtual:pwa-register';
import { App } from './ui/app';

const root = document.querySelector<HTMLDivElement>('#app');
if (root) {
  const app = new App(root);
  app.start();

  // A new service worker waits for the app's signal. The app shows a Reload
  // button and reloads only when the player taps it, so a deploy never wipes
  // an active run.
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      app.handleUpdateReady(applyUpdate);
    },
    onOfflineReady() {
      app.handleOfflineReady();
    },
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      // Look for a new build while the app stays open: on a timer, when the
      // tab becomes visible again, when the device comes back online, and
      // once shortly after start.
      let checking = false;
      const checkForUpdate = (): void => {
        if (checking || document.visibilityState !== 'visible') return;
        checking = true;
        void registration
          .update()
          .catch(() => undefined)
          .finally(() => {
            checking = false;
          });
      };
      window.setInterval(checkForUpdate, 60_000);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') checkForUpdate();
      });
      window.addEventListener('online', checkForUpdate);
      window.setTimeout(checkForUpdate, 3_000);
    },
  });

  function applyUpdate(): void {
    const sw = 'serviceWorker' in navigator ? navigator.serviceWorker : null;
    const controlled = sw?.controller != null;
    void updateSW(true);
    if (sw && !controlled) {
      // This page loaded before a worker took control, so the update helper
      // will not reload it. Reload once the new worker is active.
      let reloaded = false;
      let attempts = 0;
      let timer = 0;
      const finish = (): void => {
        if (reloaded) return;
        reloaded = true;
        window.clearInterval(timer);
        window.location.reload();
      };
      sw.addEventListener('controllerchange', finish, { once: true });
      timer = window.setInterval(() => {
        attempts += 1;
        void sw
          .getRegistration()
          .then((reg) => {
            if (reg?.active && !reg.waiting && !reg.installing) finish();
          })
          .catch(() => undefined);
        if (attempts >= 25) window.clearInterval(timer);
      }, 200);
    }
  }

  // PWA shortcut ("Begin run") opens the run setup directly.
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.get('action') === 'run') {
      url.searchParams.delete('action');
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
      app.handleShortcutRun();
    }
  } catch {
    // Ignore malformed URLs.
  }
}
