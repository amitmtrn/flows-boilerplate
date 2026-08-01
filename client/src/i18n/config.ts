import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en.json';
import he from './locales/he.json';
import { RTL_LANGUAGES } from '@/lib/config';
import { STORAGE_KEYS, readStorage } from '@/lib/storageKeys';

i18n
  .use(initReactI18next)
  .init({
    resources: {
      en: { translation: en },
      he: { translation: he },
    },
    supportedLngs: ['en', 'he'],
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

export default i18n;
