// The few labels of the in-chat cube, in the page's languages (en, de, sv).
type Key = 'loading' | 'fullscreen' | 'inline' | 'open' | 'prev' | 'next' | 'play' | 'pause' | 'restart' | 'seeThrough' | 'step';

const LABELS: Record<'en' | 'de' | 'sv', Record<Key, string>> = {
  en: {
    loading: 'Loading cube…',
    fullscreen: 'Fullscreen',
    inline: 'Close fullscreen',
    open: 'Open in Cube Coach',
    prev: 'Previous step',
    next: 'Next step',
    play: 'Play step',
    pause: 'Pause',
    restart: 'Restart',
    seeThrough: 'See-through',
    step: 'Step {k} of {n}',
  },
  de: {
    loading: 'Würfel wird geladen…',
    fullscreen: 'Vollbild',
    inline: 'Vollbild schließen',
    open: 'In Cube Coach öffnen',
    prev: 'Vorheriger Schritt',
    next: 'Nächster Schritt',
    play: 'Schritt abspielen',
    pause: 'Pause',
    restart: 'Von vorn',
    seeThrough: 'Durchsichtig',
    step: 'Schritt {k} von {n}',
  },
  sv: {
    loading: 'Laddar kuben…',
    fullscreen: 'Helskärm',
    inline: 'Stäng helskärm',
    open: 'Öppna i Cube Coach',
    prev: 'Föregående steg',
    next: 'Nästa steg',
    play: 'Spela steget',
    pause: 'Paus',
    restart: 'Börja om',
    seeThrough: 'Genomskinlig',
    step: 'Steg {k} av {n}',
  },
};

export type Labels = Record<Key, string>;

/** Labels for a language tag ('de', 'sv-SE', …); English when unknown. */
export function labelsFor(lang: string | undefined): Labels {
  const l = (lang ?? '').slice(0, 2).toLowerCase();
  return l === 'de' || l === 'sv' ? LABELS[l] : LABELS.en;
}
