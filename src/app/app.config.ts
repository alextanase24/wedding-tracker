import {
  ApplicationConfig,
  DEFAULT_CURRENCY_CODE,
  provideAppInitializer,
  provideZonelessChangeDetection,
  inject,
} from '@angular/core';
import { provideRouter, TitleStrategy, withComponentInputBinding } from '@angular/router';
import { providePrimeNG } from 'primeng/config';
import { MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';

import { THEME_OPTIONS, WEDDING_PRESET } from './core/theme/theme.config';
import { ThemeService } from './core/services/theme.service';
import { SavedColorsService } from './core/services/saved-colors.service';
import { UiScaleService } from './core/ui-scale.service';
import { I18nService } from './core/i18n/i18n.service';
import { CurrencyService } from './core/currency.service';
import { I18nTitleStrategy } from './core/i18n/title-strategy';
import { routes } from './app.routes';

/**
 * Configurația aplicației: zoneless, rutele modulelor, preset PrimeNG cu aspect
 * iOS, tema încărcată la pornire și moneda implicită configurabilă.
 */
export const appConfig: ApplicationConfig = {
  providers: [
    provideZonelessChangeDetection(),
    provideRouter(routes, withComponentInputBinding()),
    providePrimeNG({
      theme: {
        preset: WEDDING_PRESET,
        options: THEME_OPTIONS,
      },
      overlayAppendTo: 'body',
    }),
    provideAppInitializer(() => inject(ThemeService).load()),
    provideAppInitializer(() => inject(SavedColorsService).load()),
    provideAppInitializer(() => inject(I18nService).load()),
    provideAppInitializer(() => inject(UiScaleService).load()),
    provideAppInitializer(() => inject(CurrencyService).load()),
    { provide: TitleStrategy, useClass: I18nTitleStrategy },
    MessageService,
    // DialogService PrimeNG nu e `providedIn: 'root'`, deci se declară explicit.
    DialogService,
    // Moneda implicită: RON; pentru EUR se schimbă doar această valoare.
    { provide: DEFAULT_CURRENCY_CODE, useValue: 'RON' },
  ],
};