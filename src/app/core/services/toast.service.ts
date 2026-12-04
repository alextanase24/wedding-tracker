import { inject, Injectable } from '@angular/core';
import { MessageService, ToastMessageOptions } from 'primeng/api';

import { I18nService } from '../i18n/i18n.service';

/** Severitățile acceptate de notificările aplicației. */
export type ToastVariant = 'success' | 'info' | 'warn' | 'error';

/** Durata implicită de afișare pentru notificările care se închid singure (ms). */
export const AUTO_DISMISS_MS = 4000;

/** Durata pentru notificările cu acțiune de tip „Anulează” (ms). */
export const UNDO_DISMISS_MS = 6000;

/** Identificatorul unei notificări cu acțiune de anulare. */
export type UndoId = number;

/** Pictograma afișată în stânga notificării, în funcție de severitate. */
const TOAST_ICONS: Record<ToastVariant, string> = {
  success: 'pi pi-check-circle',
  info: 'pi pi-info-circle',
  warn: 'pi pi-exclamation-triangle',
  error: 'pi pi-times-circle',
};

/** Pictograma pentru varianta cu acțiune de anulare. */
const UNDO_ICON = 'pi pi-undo';

/**
 * Serviciu subțire peste `MessageService` din PrimeNG.
 * Eroarea este persistentă (sticky), iar varianta `undo` afișează un buton
 * de anulare. Fiecare notificare este anunțată în regiunea live `aria-live`
 * a containerului `p-toast`.
 */
@Injectable({ providedIn: 'root' })
export class ToastService {
  private readonly messages: MessageService = inject(MessageService);
  private readonly i18n: I18nService = inject(I18nService);

  private sequence = 0;
  private readonly undoHandlers = new Map<UndoId, () => void>();

  /** Afișează o notificare de succes, cu închidere automată. */
  success(detail: string, summary: string = this.i18n.dict().toast.success): void {
    this.show('success', summary, detail);
  }

  /** Afișează o notificare informativă, cu închidere automată. */
  info(detail: string, summary: string = this.i18n.dict().toast.info): void {
    this.show('info', summary, detail);
  }

  /** Afișează o notificare de avertizare, cu închidere automată. */
  warn(detail: string, summary: string = this.i18n.dict().toast.warning): void {
    this.show('warn', summary, detail);
  }

  /** Afișează o eroare persistentă, care se închide doar manual. */
  error(detail: string, summary: string = this.i18n.dict().toast.error): void {
    this.show('error', summary, detail);
  }

  /**
   * Afișează o notificare cu buton de anulare.
   * Întoarce identificatorul acțiunii, folosit de `runUndo`.
   * Fără `key`: `p-toast`-ul gazdă nu are cheie și afișează doar mesaje fără cheie.
   */
  undo(detail: string, onUndo: () => void, summary: string = this.i18n.dict().toast.success): UndoId {
    const id: UndoId = this.nextId();
    this.undoHandlers.set(id, onUndo);
    this.messages.add({
      id,
      severity: 'success',
      summary,
      detail,
      icon: UNDO_ICON,
      closable: true,
      life: UNDO_DISMISS_MS,
      data: { undoId: id },
    });
    return id;
  }

  /** Rulează acțiunea de anulare și închide notificarea corespunzătoare. */
  runUndo(id: UndoId): void {
    const handler: (() => void) | undefined = this.undoHandlers.get(id);
    this.undoHandlers.delete(id);
    this.messages.clear();
    handler?.();
  }

  private show(variant: ToastVariant, summary: string, detail: string): void {
    const persistent: boolean = variant === 'error';
    const message: ToastMessageOptions = {
      severity: variant,
      summary,
      detail,
      icon: TOAST_ICONS[variant],
      sticky: persistent,
      closable: true,
      life: persistent ? undefined : AUTO_DISMISS_MS,
    };
    this.messages.add(message);
  }

  private nextId(): UndoId {
    this.sequence += 1;
    return this.sequence;
  }

}