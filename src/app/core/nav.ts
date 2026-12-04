import { Dict } from './i18n/dict';

/** Identificatorii modulelor aplicației. */
export type ModuleId =
  | 'dashboard'
  | 'guests'
  | 'invitations'
  | 'budget'
  | 'vendors'
  | 'menu'
  | 'itinerary'
  | 'seating'
  | 'tasks'
  | 'gifts'
  | 'events'
  | 'settings';

/** Metadatele fixe ale unui modul; eticheta vine din dicționar la randare. */
export interface NavModuleMeta {
  readonly id: ModuleId;
  readonly path: string;
  readonly icon: string;
  /** `true` pentru modulele ascunse până la selectarea unui eveniment. */
  readonly requiresEvent: boolean;
}

/** Un modul din bara laterală, cu eticheta în limba activă. */
export interface NavModule extends NavModuleMeta {
  readonly label: string;
}

/** Cele doisprezece module, în ordinea de afișare (surtăturile rămân pe poziții). */
export const NAV_MODULES: readonly NavModuleMeta[] = [
  { id: 'dashboard', path: '/dashboard', icon: 'pi pi-home', requiresEvent: false },
  { id: 'guests', path: '/guests', icon: 'pi pi-users', requiresEvent: true },
  { id: 'invitations', path: '/invitations', icon: 'pi pi-envelope', requiresEvent: true },
  { id: 'budget', path: '/budget', icon: 'pi pi-wallet', requiresEvent: true },
  { id: 'vendors', path: '/vendors', icon: 'pi pi-briefcase', requiresEvent: true },
  { id: 'menu', path: '/menu', icon: 'pi pi-book', requiresEvent: true },
  { id: 'itinerary', path: '/itinerary', icon: 'pi pi-calendar-clock', requiresEvent: true },
  { id: 'seating', path: '/seating', icon: 'pi pi-th-large', requiresEvent: true },
  { id: 'tasks', path: '/tasks', icon: 'pi pi-check-square', requiresEvent: true },
  { id: 'gifts', path: '/gifts', icon: 'pi pi-gift', requiresEvent: true },
  { id: 'events', path: '/events', icon: 'pi pi-calendar-plus', requiresEvent: false },
  { id: 'settings', path: '/settings', icon: 'pi pi-cog', requiresEvent: false },
];

/** Modulele cu etichete din dicționar, în ordinea din `NAV_MODULES`. */
export function navModules(dict: Dict): readonly NavModule[] {
  return NAV_MODULES.map((meta: NavModuleMeta) => ({ ...meta, label: dict.nav[meta.id] }));
}

/** Modulul Setări, randat fixat în partea de jos a barei laterale. */
export function settingsModule(dict: Dict): NavModule {
  const found: NavModule | undefined = navModules(dict).find(
    (item: NavModule) => item.id === 'settings',
  );
  if (!found) {
    throw new Error('Modulul Setări lipsește din NAV_MODULES');
  }
  return found;
}
