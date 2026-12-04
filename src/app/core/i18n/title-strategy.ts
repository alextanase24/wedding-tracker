import { Injectable, effect, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { ActivatedRouteSnapshot, RouterStateSnapshot, TitleStrategy } from '@angular/router';

import { resolveDictKey } from './dict';
import { I18nService } from './i18n.service';

/** Cheia punctată (`data.titleKey`) de pe cea mai adâncă rută primară. */
function titleKeyFrom(snapshot: RouterStateSnapshot): string | undefined {
  let route: ActivatedRouteSnapshot = snapshot.root;
  let key: string | undefined;
  while (route !== undefined) {
    const data: unknown = route.data['titleKey'];
    if (typeof data === 'string') {
      key = data;
    }
    route = route.children.find((child: ActivatedRouteSnapshot) => child.outlet === 'primary')!;
  }
  return key;
}

/**
 * Titlul paginii derivat din cheia punctată a rutei (`data.titleKey`),
 * rezolvată în dicționarul limbii active; la schimbarea limbii se reaplică.
 */
@Injectable()
export class I18nTitleStrategy extends TitleStrategy {
  private readonly i18n: I18nService = inject(I18nService);
  private readonly titleService: Title = inject(Title);

  /** Ultima stare de navigare, ca să reaplicăm titlul fără acces la `Router`. */
  private lastState: RouterStateSnapshot | null = null;

  constructor() {
    super();
    effect(() => {
      this.i18n.dict();
      if (this.lastState) {
        this.updateTitle(this.lastState);
      }
    });
  }

  override buildTitle(state: RouterStateSnapshot): string | undefined {
    this.lastState = state;
    const key: string | undefined = titleKeyFrom(state);
    if (!key) {
      return undefined;
    }
    return resolveDictKey(this.i18n.dict(), key) || undefined;
  }

  override updateTitle(state: RouterStateSnapshot): void {
    const title: string | undefined = this.buildTitle(state);
    if (title !== undefined) {
      this.titleService.setTitle(title);
    }
  }
}
