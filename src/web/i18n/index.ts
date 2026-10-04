// i18next setup. One JSON file per area ("namespace"); English only for now.
// Adding a language = adding a folder next to en/ with the same files.
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import help from './en/help.json';
import panels from './en/panels.json';
import relay from './en/relay.json';
import shell from './en/shell.json';

export const NAMESPACES = ['shell', 'panels', 'relay', 'help'] as const;

void i18n.use(initReactI18next).init({
  lng: 'en',
  fallbackLng: 'en',
  ns: [...NAMESPACES],
  defaultNS: 'shell',
  resources: { en: { shell, panels, relay, help } },
  interpolation: { escapeValue: false }, // React escapes already
  returnNull: false,
  initAsync: false,
});

export default i18n;
