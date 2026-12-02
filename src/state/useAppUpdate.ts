import { useSyncExternalStore } from 'react';
import { registerSW } from 'virtual:pwa-register';

/**
 * New releases. The service worker fetches one in the background and waits (`registerType: 'prompt'`), so the running
 * version keeps all its own files, including the Claude chunk it loads later. It switches when he taps Update on Home,
 * or by itself once the app has been fully closed.
 */

let ready = false;
const listeners = new Set<() => void>();
let switchOver: (reload?: boolean) => Promise<void> = async () => {};

/** iOS keeps an installed app alive for days, so look for a release on every return to it, at most this often. */
const CHECK_EVERY = 10 * 60_000;

export function watchForUpdates() {
  switchOver = registerSW({
    onNeedRefresh() {
      ready = true;
      listeners.forEach((l) => l());
    },
    onRegisteredSW(_url, registration) {
      let last = Date.now();
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible' || Date.now() - last < CHECK_EVERY) return;
        last = Date.now();
        registration?.update().catch(() => {}); // offline: next time
      });
    },
  });
}

/** Switch to the waiting version; the page reloads as it takes over (or after 3 s, should that signal not come). */
export function applyUpdate() {
  switchOver(true);
  setTimeout(() => window.location.reload(), 3000);
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export const useUpdateReady = () => useSyncExternalStore(subscribe, () => ready);
