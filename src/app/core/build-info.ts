import { InjectionToken } from '@angular/core';

import { BUILD_TIME } from './build-info.generated';

/** Marca de timp ISO a construcției; injectabilă pentru teste deterministe. */
export const BUILD_TIME_TOKEN = new InjectionToken<string>('BUILD_TIME', {
  providedIn: 'root',
  factory: (): string => BUILD_TIME,
});
