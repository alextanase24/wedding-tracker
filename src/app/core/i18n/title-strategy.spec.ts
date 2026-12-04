import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, TitleStrategy } from '@angular/router';
import { providePrimeNG } from 'primeng/config';

import { ApiService } from '../api.service';
import { THEME_OPTIONS, WEDDING_PRESET } from '../theme/theme.config';
import { routes } from '../../app.routes';
import { I18nService } from './i18n.service';
import { I18nTitleStrategy } from './title-strategy';

describe('I18nTitleStrategy', () => {
  beforeEach(() => {
    const api = {
      settingsGet: vi.fn().mockResolvedValue(null),
      settingsSet: vi.fn().mockResolvedValue(undefined),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        { provide: TitleStrategy, useClass: I18nTitleStrategy },
        { provide: ApiService, useValue: api },
        providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
      ],
    });
    document.title = '';
  });

  it('setează titlul din cheia rutei și îl actualizează la schimbarea limbii', async () => {
    const router: Router = TestBed.inject(Router);
    await router.navigateByUrl('/dashboard');
    expect(document.title).toBe('Panou');

    TestBed.inject(I18nService).setLang('en');
    TestBed.tick();

    expect(document.title).toBe('Dashboard');
  });
});
