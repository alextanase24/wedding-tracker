import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Signal,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { PrimeTemplate } from 'primeng/api';
import { Toast } from 'primeng/toast';
import { TooltipModule } from 'primeng/tooltip';

import { APP_VERSION } from './core/app-version';
import { BUILD_TIME_TOKEN } from './core/build-info';
import { NAV_MODULES, NavModule, NavModuleMeta, navModules, settingsModule } from './core/nav';
import { ConnectivityService } from './core/services/connectivity.service';
import { EventContextService } from './core/services/event-context.service';
import { UpdateService } from './core/services/update.service';
import {
  gotoBinding,
  GOTO_COUNT,
  SHORTCUTS,
  ShortcutService,
} from './core/services/shortcut.service';
import { ToastService } from './core/services/toast.service';
import { CommandPalette } from './shared/ui/command-palette/command-palette';
import { ShortcutCheatsheet } from './shared/ui/shortcut-cheatsheet/shortcut-cheatsheet';
import { ConfirmDialog } from './shared/ui/confirm-dialog/confirm-dialog';
import { UnsavedChangesDialog } from './shared/ui/unsaved-changes/unsaved-changes-dialog';
import { EventBanner } from './shared/ui/event-banner/event-banner';
import { ConnectivityBanner } from './shared/ui/connectivity-banner/connectivity-banner';
import { Welcome } from './features/welcome/welcome';
import { UpdateDialog } from './features/update/update-dialog';
import { Dict } from './core/i18n/dict';
import { I18nService } from './core/i18n/i18n.service';
import { DialogService } from './shared/dialog/dialog.service';

/**
 * Scheletul aplicației: bară laterală colapsabilă, banner de eveniment și
 * ecran de bun venit când nu este selectat niciun eveniment, declanșatoare
 * pentru paletă și scurtături, plus containerele de notificări și dialoguri.
 * Conținutul vine din rute.
 */
@Component({
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    Toast,
    PrimeTemplate,
    ConfirmDialog,
    UnsavedChangesDialog,
    EventBanner,
    ConnectivityBanner,
    Welcome,
    UpdateDialog,
    TooltipModule,
  ],
  selector: 'app-root',
  styleUrl: './app.css',
  template: `
    <div class="wt-shell" [class.is-collapsed]="collapsed()" [class.is-entering]="entering()" #shell>
      <a class="wt-skip" [href]="'#content'">{{ ro.app.skipToContent }}</a>

      <aside class="wt-sidebar" id="wt-sidebar">
        <div class="wt-sidebar__brand">
          <span class="wt-sidebar__mark" aria-hidden="true">
            <span class="wt-sidebar__monogram">W</span>
            <span class="wt-sidebar__dot"></span>
          </span>
          <span class="wt-sidebar__name">{{ ro.app.name }}</span>
        </div>
        <nav [attr.aria-label]="ro.nav.primaryLabel">
          <ul class="wt-nav">
            @for (item of modules(); track item.id) {
              <li>
                <a
                  class="wt-nav__link"
                  [routerLink]="item.path"
                  routerLinkActive="is-active"
                  [attr.aria-label]="item.label"
                  [pTooltip]="item.label"
                  [tooltipDisabled]="!collapsed()"
                  tooltipPosition="right"
                >
                  <i [class]="item.icon" aria-hidden="true"></i>
                  <span class="wt-nav__label">{{ item.label }}</span>
                </a>
              </li>
            }
          </ul>
          <div class="wt-sidebar__footer">
            <div class="wt-sidebar__divider" aria-hidden="true"></div>
            <div class="wt-update-slot" [class.is-open]="updateVersion() !== null">
              <div class="wt-update-slot__clip">
                <a
                  class="wt-nav__link wt-sidebar__update"
                  href="#"
                  (click)="openUpdate($event)"
                  [attr.aria-label]="updateVersion() === null ? null : ro.update.aria + ': v' + updateVersion()"
                  [attr.title]="updateVersion() === null ? null : ro.update.badge + ' v' + updateVersion()"
                  [attr.aria-hidden]="updateVersion() === null ? 'true' : null"
                  [attr.tabindex]="updateVersion() === null ? '-1' : null"
                >
                  <span class="wt-sidebar__update-icon" aria-hidden="true">
                    <i class="pi pi-cloud-download"></i>
                  </span>
                  <span class="wt-nav__label">{{ ro.update.badge }}</span>
                  <span class="wt-sidebar__update-version">v{{ updateVersion() }}</span>
                </a>
              </div>
            </div>
            <a
              class="wt-nav__link wt-sidebar__settings"
              [routerLink]="settingsItem.path"
              routerLinkActive
              #settingsRla="routerLinkActive"
              [class.is-active]="settingsRla.isActive"
              [attr.aria-label]="settingsItem.label"
              [attr.aria-current]="settingsRla.isActive ? 'page' : null"
              [pTooltip]="settingsItem.label"
              [tooltipDisabled]="!collapsed()"
              tooltipPosition="right"
            >
              <i [class]="settingsItem.icon" aria-hidden="true"></i>
              <span class="wt-nav__label">{{ settingsItem.label }}</span>
            </a>
          </div>
        </nav>
      </aside>

      <div class="wt-main">
        <header class="wt-topbar">
          <button
            type="button"
            class="wt-iconbtn wt-topbar__toggle"
            [attr.aria-label]="collapsed() ? ro.nav.expand : ro.nav.collapse"
            [attr.aria-expanded]="!collapsed()"
            [pTooltip]="collapsed() ? ro.tooltips.expandMenu : ro.tooltips.collapseMenu"
            tooltipPosition="bottom"
            (click)="collapsed.set(!collapsed())"
          >
            <i class="pi" [class.pi-bars]="collapsed()" [class.pi-angle-left]="!collapsed()" aria-hidden="true"></i>
          </button>

          <div class="wt-topbar__actions">
            <button
              type="button"
              class="wt-iconbtn"
              [attr.aria-label]="ro.app.openPalette"
              [attr.aria-keyshortcuts]="paletteKeyshortcuts()"
              [pTooltip]="ro.tooltips.palette"
              tooltipPosition="bottom"
              (click)="openPalette()"
            >
              <i class="pi pi-search" aria-hidden="true"></i>
            </button>
            <button
              type="button"
              class="wt-iconbtn"
              [attr.aria-label]="ro.app.openShortcuts"
              [pTooltip]="ro.tooltips.shortcuts"
              tooltipPosition="bottom"
              (click)="openCheatsheet()"
            >
              <i class="pi pi-question-circle" aria-hidden="true"></i>
            </button>
          </div>
        </header>

        <wt-connectivity-banner />

        <main class="wt-content" id="content">
          @if (showWelcome()) {
            <wt-welcome />
          } @else {
            <wt-event-banner />
            <router-outlet />
          }
        </main>

        <footer class="wt-footer">
          <span
            class="wt-version"
            tabindex="0"
            [attr.aria-label]="versionAria()"
            [pTooltip]="versionTooltip() ?? ''"
            [tooltipDisabled]="versionTooltip() === null"
            tooltipEvent="both"
            tooltipPosition="top"
          >v{{ APP_VERSION }}</span>
          <span
            class="wt-connectivity"
            [class.is-offline]="!connectivity.isOnline()"
            tabindex="0"
            [attr.aria-label]="connectivity.isOnline() ? ro.connectivity.online : ro.connectivity.offline"
            [pTooltip]="connectivity.isOnline() ? ro.connectivity.online : ro.connectivity.offline"
            tooltipPosition="top"
            tooltipEvent="both"
            role="status"
            aria-live="polite"
          >
            <span class="wt-connectivity__dot" aria-hidden="true"></span>
          </span>
        </footer>
      </div>
    </div>

    <app-confirm-dialog />
    <app-unsaved-changes-dialog />
    @if (updates.dialogOpen()) {
      <wt-update-dialog />
    }

    <p-toast position="bottom-right" [baseZIndex]="10000" class="wt-toast">
      <ng-template pTemplate="message" let-message>
        <div class="wt-toast__body">
          <i
            class="wt-toast__icon"
            [class]="message.icon + ' wt-toast__icon--' + message.severity"
            aria-hidden="true"
          ></i>
          <div class="wt-toast__content">
            @if (message.summary) {
              <p class="wt-toast__summary">{{ message.summary }}</p>
            }
            <p class="wt-toast__detail">{{ message.detail }}</p>
            @if (message.data?.undoId != null) {
              <button
                type="button"
                class="wt-toast__undo"
                (click)="toast.runUndo(message.data.undoId)"
              >
                {{ ro.toast.undo }}
              </button>
            }
            @if (message.sticky !== true && message.life) {
              <span
                class="wt-toast__timer"
                aria-hidden="true"
                [style.animation-duration]="message.life + 'ms'"
              ></span>
            }
          </div>
        </div>
      </ng-template>
    </p-toast>
  `,
})
export class App {
  private readonly i18n: I18nService = inject(I18nService);

  protected get ro(): Dict {
    return this.i18n.dict();
  }
  protected readonly APP_VERSION: string = APP_VERSION;

  private readonly buildTime: string = inject(BUILD_TIME_TOKEN);

  /** Marca de timp construcției, formatată „dd/MM/yyyy HH:mm”; null dacă lipsește sau e invalidă. */
  private static formatBuildStamp(raw: string): string | null {
    const date: Date = new Date(raw);
    if (Number.isNaN(date.getTime())) {
      return null;
    }
    const pad = (value: number): string => String(value).padStart(2, '0');
    return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  /** Textul tooltipului versiunii cu data construcției; null când marca de timp lipsește. */
  protected readonly versionTooltip = computed<string | null>(() => {
    const stamp: string | null = App.formatBuildStamp(this.buildTime);
    return stamp === null ? null : this.ro.app.versionUpdated.replace('{DATE}', stamp);
  });

  /** Eticheta ARIA a pastilei: versiunea și, când există, data construcției. */
  protected readonly versionAria = computed<string>(() => {
    const tooltip: string | null = this.versionTooltip();
    return tooltip === null ? `v${APP_VERSION}` : `v${APP_VERSION} · ${tooltip}`;
  });
  protected readonly eventContext: EventContextService = inject(EventContextService);
  protected readonly toast: ToastService = inject(ToastService);
  protected readonly updates: UpdateService = inject(UpdateService);
  protected readonly connectivity: ConnectivityService = inject(ConnectivityService);

  /** Versiunea disponibilă, sau null când nu există actualizare. */
  protected readonly updateVersion = computed<string | null>(() => this.updates.available()?.version ?? null);

  /** Deschide dialogul de actualizare doar când există o versiune nouă. */
  protected openUpdate(event: MouseEvent): void {
    event.preventDefault();
    if (this.updateVersion() !== null) this.updates.openDialog();
  }

  /** Modulul Setări, randat separat în subsolul barei laterale. */
  protected get settingsItem(): NavModule {
    return settingsModule(this.ro);
  }

  /** Bara laterală este restrânsă. */
  readonly collapsed = signal<boolean>(false);

  private readonly shell = viewChild<ElementRef<HTMLElement>>('shell');

  /** Marchează tranziția unică „fără eveniment → eveniment selectat”. */
  protected readonly entering = signal<boolean>(false);
  private hasEntered = false;

  private static readonly prefersReducedMotion = (): boolean =>
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  /**
   * Rulează tranziția de intrare a meniului și a conținutului la prima
   * selectare a unui eveniment. Scopată pe shell, cu `element.startViewTransition`
   * când există; altfel clasa `is-entering` animă prin CSS. Animația nu se
   * repetă la navigările ulterioare și e oprită de `prefers-reduced-motion`.
   */
  private runEnterTransition(update: () => void): void {
    if (this.hasEntered || App.prefersReducedMotion()) {
      update();
      return;
    }
    this.hasEntered = true;
    const el: HTMLElement | undefined = this.shell()?.nativeElement;
    const scope = el as (HTMLElement & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } }) | undefined;
    if (scope && typeof scope.startViewTransition === 'function') {
      const transition = scope.startViewTransition(update);
      transition.ready.catch(() => undefined);
      return;
    }
    this.entering.set(true);
    update();
    setTimeout(() => this.entering.set(false), 360);
  }

  /** Pornește animarea la trecerea de la „niciun eveniment” la eveniment selectat. */
  private watchSelection(): void {
    let previous: boolean = this.eventContext.hasSelection();
    toObservable(this.eventContext.hasSelection)
      .pipe(takeUntilDestroyed(this.destroyed))
      .subscribe((selected: boolean) => {
        if (selected && !previous) {
          this.runEnterTransition(() => undefined);
        }
        previous = selected;
      });
  }

  private readonly shortcuts: ShortcutService = inject(ShortcutService);
  private readonly router: Router = inject(Router);
  private readonly dialogs: DialogService = inject(DialogService);
  private readonly destroyed = inject(DestroyRef);

  /** Rutele care au sens și fără eveniment selectat (Panou, Evenimente, Setări). */
  private static readonly EXEMPT_PREFIXES: readonly string[] = ['/dashboard', '/events', '/settings'];

  /** URL-ul curent, ca semnal, pentru decizia „bun venit vs. rută”. */
  private readonly url: Signal<string> = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );

  /** Modulele vizibile: tot meniul cu eveniment selectat, altfel doar Evenimente.
      Setări nu apare în listă — este fixat în subsolul barei laterale. */
  protected readonly modules = computed<readonly NavModule[]>(() =>
    navModules(this.ro).filter(
      (item: NavModule) =>
        item.id !== 'settings' && (!item.requiresEvent || this.eventContext.hasSelection()),
    ),
  );

  /**
   * Ecranul de bun venit înlocuiește conținutul când nu este selectat niciun
   * eveniment, cu excepția rutelor accesibile și fără el (Evenimente, Setări);
   * nu este nevoie de gardă de rută, filtrele acoperă tot navigarea.
   */
  protected readonly showWelcome = computed<boolean>(() => {
    if (this.eventContext.hasSelection()) {
      return false;
    }
    const current: string = this.url();
    return !App.EXEMPT_PREFIXES.some((prefix: string) => current.startsWith(prefix));
  });

  /** Combinația de tastatură pentru paletă, în format ARIA. */
  protected readonly paletteKeyshortcuts = computed<string>(() =>
    this.shortcuts.ariaKeyshortcuts(SHORTCUTS.palette),
  );

  constructor() {
    this.registerShortcuts();
    this.shortcuts.start();
    this.watchSelection();
    void this.loadEvents();
    void this.connectivity.start();
    effect(() => {
      if (this.connectivity.isOnline()) void this.updates.check();
    });
  }

  /** Deschide paleta de comenzi; o cerere repetată cât e deschisă e no-op (`open()` rezolvă null). */
  protected openPalette(): void {
    void this.dialogs.open(CommandPalette, {
      heading: this.ro.palette.title,
      form: false,
      styleClass: 'wt-palette',
    });
  }

  /** Deschide foaia de scurtături. */
  protected openCheatsheet(): void {
    void this.dialogs.open(ShortcutCheatsheet, {
      heading: this.ro.shortcuts.title,
      form: false,
      styleClass: 'wt-sheet wt-sheet--cheatsheet',
    });
  }

  private registerShortcuts(): void {
    this.shortcuts.register(SHORTCUTS.palette, () => this.openPalette());
    this.shortcuts.register(SHORTCUTS.cheatsheet, () => this.openCheatsheet());
    this.shortcuts.register(SHORTCUTS.settings, () => void this.router.navigate(['/settings']));
    this.shortcuts.register(SHORTCUTS.newItem, () =>
      this.toast.info(this.ro.module.description, this.ro.shortcuts.newItem),
    );
    this.shortcuts.register(SHORTCUTS.search, () =>
      this.toast.info(this.ro.module.description, this.ro.shortcuts.search),
    );

    // Maparea rămâne pe poziția din NAV_MODULES (fără renumerotare); modulele
    // fără eveniment selectat nu răspund la scurtătură.
    for (let index = 1; index <= GOTO_COUNT; index += 1) {
      const target: NavModuleMeta | undefined = NAV_MODULES[index - 1];
      if (!target) {
        break;
      }
      const path: string = target.path;
      this.shortcuts.register(gotoBinding(index), () => {
        if (target.requiresEvent && !this.eventContext.hasSelection()) {
          return;
        }
        void this.router.navigate([path]);
      });
    }
  }

  /** Încarcă evenimentele în contextul aplicației (bannerul și bun venit citesc semnalul). */
  private async loadEvents(): Promise<void> {
    try {
      await this.eventContext.load();
    } catch {
      // Fără evenimente, bun venit afișează starea goală cu legătură.
    }
  }
}
