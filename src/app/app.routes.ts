import { Routes } from '@angular/router';

import { unsavedChangesGuard } from './core/guards/unsaved-changes.guard';

/**
 * Rute leneșe, câte una pentru fiecare modul. Paginile sunt goale,
 * cu excepția setărilor, care conțin doar secțiunea de aspect.
 */
export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
  {
    path: 'dashboard',
    loadComponent: () => import('./features/dashboard/dashboard').then((m) => m.Dashboard),
    data: { titleKey: 'nav.dashboard' },
  },
  { path: 'guests', loadComponent: () => import('./features/guests/guests').then((m) => m.Guests), data: { titleKey: 'nav.guests' } },
  { path: 'invitations', loadComponent: () => import('./features/invitations/invitations').then((m) => m.Invitations), data: { titleKey: 'nav.invitations' } },
  { path: 'budget', loadComponent: () => import('./features/budget/budget').then((m) => m.Budget), data: { titleKey: 'nav.budget' } },
  { path: 'vendors', loadComponent: () => import('./features/vendors/vendors').then((m) => m.Vendors), data: { titleKey: 'nav.vendors' } },
  { path: 'menu', loadComponent: () => import('./features/menu/menu').then((m) => m.MenuPage), data: { titleKey: 'nav.menu' } },
  { path: 'itinerary', loadComponent: () => import('./features/itinerary/itinerary').then((m) => m.Itinerary), data: { titleKey: 'nav.itinerary' } },
  { path: 'seating', loadComponent: () => import('./features/seating/seating').then((m) => m.Seating), data: { titleKey: 'nav.seating' } },
  { path: 'tasks', loadComponent: () => import('./features/tasks/tasks').then((m) => m.Tasks), data: { titleKey: 'nav.tasks' } },
  { path: 'gifts', loadComponent: () => import('./features/gifts/gifts').then((m) => m.Gifts), data: { titleKey: 'nav.gifts' } },
  {
    path: 'events',
    loadComponent: () => import('./features/events/events').then((m) => m.Events),
    data: { titleKey: 'nav.events' },
  },
  {
    path: 'settings',
    data: { titleKey: 'nav.settings' },
    children: [
      {
        path: '',
        loadComponent: () =>
          import('./features/settings/settings-index').then((m) => m.SettingsIndex),
        data: { titleKey: 'nav.settings' },
      },
      {
        path: 'general',
        loadComponent: () =>
          import('./features/settings/settings-general').then((m) => m.SettingsGeneral),
        data: { titleKey: 'settings.general.title' },
      },
      {
        path: 'appearance',
        loadComponent: () =>
          import('./features/settings/settings-appearance').then((m) => m.SettingsAppearance),
        canDeactivate: [unsavedChangesGuard],
        data: { titleKey: 'settings.appearance.title' },
      },
      {
        path: 'language',
        loadComponent: () =>
          import('./features/settings/settings-language').then((m) => m.SettingsLanguage),
        data: { titleKey: 'settings.language.title' },
      },
      {
        path: 'date',
        loadComponent: () =>
          import('./features/settings/settings-date').then((m) => m.SettingsDate),
        data: { titleKey: 'settings.date.title' },
      },
      {
        path: 'nomenclatures',
        loadComponent: () =>
          import('./features/settings/settings-nomenclatures').then(
            (m) => m.SettingsNomenclatures,
          ),
        data: { titleKey: 'settings.nomenclature.title' },
      },
      {
        path: 'connection',
        loadComponent: () =>
          import('./features/settings/settings-connection').then((m) => m.SettingsConnection),
        data: { titleKey: 'settings.connection.title' },
      },
    ],
  },
  { path: '**', redirectTo: 'dashboard' },
];