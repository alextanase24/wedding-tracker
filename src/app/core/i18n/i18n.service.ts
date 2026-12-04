import { Injectable, Signal, computed, inject, signal } from '@angular/core';

import { ApiService } from '../api.service';
import { Dict } from './dict';
import { EN } from './en';
import { RO } from './ro';

/** Limbile disponibile în aplicație. */
export type Lang = 'ro' | 'en';

/** Locales-ul `Intl` folosit la formatarea datelor, per limbă. */
export type DateLocale = 'ro-RO' | 'en-GB';

/** Cheia sub care se persistă limba în setările aplicației. */
const STORAGE_KEY = 'i18n';

/**
 * Ține limba activă (implicit `ro`), expune dicționarul ca semnal reactiv și
 * persistă alegerea sub cheia `i18n` în setările aplicației.
 */
@Injectable({ providedIn: 'root' })
export class I18nService {
  private readonly api: ApiService = inject(ApiService);

  private readonly langState = signal<Lang>('ro');

  /** Limba activă; preferința salvată o înlocuiește la pornire. */
  readonly lang: Signal<Lang> = this.langState.asReadonly();

  /** Dicționarul limbii active (RO sau EN), reactiv la schimbare. */
  readonly dict: Signal<Dict> = computed<Dict>(() => (this.langState() === 'en' ? EN : RO));

  /** Locales-ul `Intl` pentru data, sincron cu limba activă. */
  readonly locale: Signal<DateLocale> = computed<DateLocale>(() =>
    this.langState() === 'en' ? 'en-GB' : 'ro-RO',
  );

  /** Încarcă limba salvată; la eșec rămâne pe română, fără eroare vizibilă. */
  async load(): Promise<void> {
    try {
      const raw: string | null = await this.api.settingsGet(STORAGE_KEY);
      const parsed: unknown = raw === null ? null : JSON.parse(raw);
      if (parsed === 'ro' || parsed === 'en') {
        this.langState.set(parsed);
      }
    } catch {
      // Preferința indisponibilă: se rămâne pe limba implicită.
    }
  }

  /** Schimbă limba imediat și o persistă sub cheia `i18n`. */
  setLang(lang: Lang): void {
    this.langState.set(lang);
    void this.api.settingsSet(STORAGE_KEY, JSON.stringify(lang)).catch(() => undefined);
  }
}
