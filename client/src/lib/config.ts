/** Pure application constants. Environment-derived settings (API host, native shell) are `infra/env.ts`. */
export const SUPPORTED_LANGUAGES = ['en', 'he'] as const;
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

export const RTL_LANGUAGES: string[] = ['he', 'ar', 'fa', 'ur'];
