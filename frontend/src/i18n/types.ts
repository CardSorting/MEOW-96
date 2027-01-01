// [LAYER: UI]
import type { EN_MESSAGES } from "./packs/en.ts";

export type LocaleDirection = "ltr" | "rtl";

export interface LocaleMetadata {
  code: string;
  nativeName: string;
  englishName: string;
  dir: LocaleDirection;
  bcp47: string;
  aliases?: string[];
}

export type TranslationKey = keyof typeof EN_MESSAGES;
export type TranslationCatalog = Record<TranslationKey, string>;
export type PartialTranslationCatalog = Partial<TranslationCatalog>;

export type LocalePackModule =
  | PartialTranslationCatalog
  | {
      default?: PartialTranslationCatalog;
      MESSAGES?: PartialTranslationCatalog;
    };

export type LocalePackLoader = () => Promise<LocalePackModule> | LocalePackModule;

export interface LocaleCatalogLoadResult {
  code: string;
  catalog: TranslationCatalog;
  failed: boolean;
  error?: string;
}
