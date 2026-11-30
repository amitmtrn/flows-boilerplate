import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en.json';
import he from './locales/he.json';
import { readStorage, writeStorage } from '@/infra/appStorage';
import { RTL_LANGUAGES, SUPPORTED_LANGUAGES } from '@/lib/config';
import { STORAGE_KEYS } from '@/lib/storageKeys';

i18n
  .use(initReactI18next)
  .init({
    resources: {
      en: { translation: en },
      he: { translation: he },
    },
    supportedLngs: [...SUPPORTED_LANGUAGES],
    nonExplicitSupportedLngs: true,
    load: 'languageOnly',
    lng: readStorage(STORAGE_KEYS.appLanguage) ?? 'en',
    fallbackLng: 'en',
    defaultNS: 'translation',
    interpolation: { escapeValue: false },
  });

/**
 * Single source of truth for document direction. Every language change routes through here, so
 * `dir`, `lang` and the `.rtl` class can never disagree with the active language.
 */
function updateDocumentDirection(language: string) {
  const base = (language ?? 'en').split('-')[0].toLowerCase();
  const isRtl = RTL_LANGUAGES.includes(base);

  document.documentElement.lang = base;
  document.documentElement.dir = isRtl ? 'rtl' : 'ltr';
  document.documentElement.classList.toggle('rtl', isRtl);
}

i18n.on('languageChanged', updateDocumentDirection);
updateDocumentDirection(i18n.language);

// The choice is persisted HERE, so a component only calls `i18n.changeLanguage` (no storage in the UI layers).
i18n.on('languageChanged', (language) => writeStorage(STORAGE_KEYS.appLanguage, language.split('-')[0]));

export default i18n;
