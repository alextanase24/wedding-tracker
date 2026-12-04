import { Injectable, Signal, signal } from '@angular/core';

import { APP_VERSION } from '../app-version';
import { LATEST_RELEASE_URL, UPDATE_CACHE_KEY, UPDATE_CHECK_INTERVAL_MS, UpdateInfo } from '../app-info';
import { isNewerVersion } from '../version';

interface CachedCheck {
  at: number;
  info: UpdateInfo | null;
}

/** Verifică ultimul release GitHub și expune eventuala versiune nouă. */
@Injectable({ providedIn: 'root' })
export class UpdateService {
  private readonly state = signal<UpdateInfo | null>(null);
  readonly available: Signal<UpdateInfo | null> = this.state.asReadonly();
  private readonly checkAt = signal<number | null>(null);
  readonly lastCheckAt: Signal<number | null> = this.checkAt.asReadonly();

  async check(): Promise<void> {
    const cached: CachedCheck | null = this.readCache();
    if (cached && Date.now() - cached.at < UPDATE_CHECK_INTERVAL_MS) {
      this.state.set(cached.info);
      this.checkAt.set(cached.at);
      return;
    }

    let info: UpdateInfo | null;
    try {
      const response: Response = await fetch(LATEST_RELEASE_URL, {
        headers: { Accept: 'application/vnd.github+json' },
      });
      if (!response.ok) {
        this.state.set(null);
        return;
      }
      const payload: unknown = await response.json();
      info = this.toInfo(payload);
    } catch {
      this.state.set(null);
      return;
    }

    this.state.set(info);
    const now: number = Date.now();
    this.checkAt.set(now);
    this.writeCache({ at: now, info });
  }

  private toInfo(payload: unknown): UpdateInfo | null {
    if (typeof payload !== 'object' || payload === null) return null;
    const record: Record<string, unknown> = payload as Record<string, unknown>;
    const tag: unknown = record['tag_name'];
    const url: unknown = record['html_url'];
    if (typeof tag !== 'string' || typeof url !== 'string') return null;
    const version: string = tag.replace(/^v/i, '').trim();
    return isNewerVersion(version, APP_VERSION) ? { version, url } : null;
  }

  private readCache(): CachedCheck | null {
    try {
      const raw: string | null = localStorage.getItem(UPDATE_CACHE_KEY);
      if (!raw) return null;
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed !== 'object' || parsed === null) return null;
      const record: Record<string, unknown> = parsed as Record<string, unknown>;
      const at: unknown = record['at'];
      const info: unknown = record['info'];
      if (typeof at !== 'number' || !Number.isFinite(at)) return null;
      if (info !== null && !this.isUpdateInfo(info)) return null;
      return { at, info };
    } catch {
      return null;
    }
  }

  private isUpdateInfo(value: unknown): value is UpdateInfo {
    if (typeof value !== 'object' || value === null) return false;
    const record: Record<string, unknown> = value as Record<string, unknown>;
    return typeof record['version'] === 'string' && typeof record['url'] === 'string';
  }

  private writeCache(value: CachedCheck): void {
    try {
      localStorage.setItem(UPDATE_CACHE_KEY, JSON.stringify(value));
    } catch {
      /* cache indisponibil; verificarea următoare reface fetch-ul */
    }
  }
}
