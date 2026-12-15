// The build version in Settings, as a button: tap it to force the newest version — it asks the
// service worker for an update, empties the app's offline cache and reloads. Saved data
// (your cube, patterns, settings) lives in localStorage and is not touched.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

async function forceReload(): Promise<void> {
  let scope = '';
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    scope = reg?.scope ?? '';
    await reg?.update();
    await reg?.unregister();
  } catch {
    // No service worker (or blocked): a plain reload still fetches the newest page.
  }
  try {
    // Workbox ends cache names with the app's scope; other apps on this origin keep theirs.
    for (const key of await caches.keys()) if (scope && key.endsWith(scope)) await caches.delete(key);
  } catch {
    // Cache API unavailable: nothing to clear.
  }
  window.location.reload();
}

export default function VersionLine() {
  const { t } = useTranslation('shell');
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        void forceReload();
      }}
      className="min-h-11 self-start rounded-lg text-left text-[13px] text-[var(--muted)] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
    >
      {busy ? t('settings.reloading') : t('settings.version', { version: __APP_VERSION__ })}
      {!busy && <span className="block text-[var(--accent)]">{t('settings.reload')}</span>}
    </button>
  );
}
