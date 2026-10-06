// "Install app" hint in Settings: a button where the browser offers installation (Android and
// desktop Chrome/Edge fire `beforeinstallprompt`), a one-line how-to on iPhone/iPad Safari and
// other phone browsers, and nothing once the app already runs from the home screen.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Hint } from './ui';

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

// The event fires once, early, possibly before Settings is ever opened: keep it at module level.
let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as InstallPromptEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    notify();
  });
}

export function isStandalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.matchMedia?.('(display-mode: fullscreen)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function isIos() {
  const ua = navigator.userAgent;
  // iPadOS reports itself as a Mac; touch support tells it apart.
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

export default function InstallHint() {
  const { t } = useTranslation('shell');
  const [, rerender] = useState(0);
  useEffect(() => {
    const l = () => rerender((n) => n + 1);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);

  if (isStandalone()) return null;
  if (deferred) {
    const prompt = deferred;
    return (
      <div id="install-hint" className="flex flex-col gap-2">
        <Hint>{t('install.why')}</Hint>
        <Button
          className="self-start"
          onClick={async () => {
            await prompt.prompt();
            await prompt.userChoice;
            deferred = null;
            notify();
          }}
        >
          {t('install.button')}
        </Button>
      </div>
    );
  }
  if (isIos()) return <div id="install-hint"><Hint>{t('install.ios')}</Hint></div>;
  // Other phone browsers (e.g. Firefox on Android) install from their own menu.
  if (window.matchMedia?.('(pointer: coarse)').matches) return <div id="install-hint"><Hint>{t('install.menu')}</Hint></div>;
  return null;
}
