import { TestBed } from '@angular/core/testing';
import { MessageService, ToastMessageOptions } from 'primeng/api';

import { AUTO_DISMISS_MS, ToastService, UndoId, UNDO_DISMISS_MS } from './toast.service';

interface MessageMock {
  add: ReturnType<typeof vi.fn>;
  clear: ReturnType<typeof vi.fn>;
}

describe('ToastService', () => {
  let messages: MessageMock;
  let service: ToastService;

  beforeEach(() => {
    messages = { add: vi.fn(), clear: vi.fn() };
    TestBed.configureTestingModule({
      providers: [{ provide: MessageService, useValue: messages }],
    });
    service = TestBed.inject(ToastService);
  });

  /** Prima notificare trimisă către `MessageService`. */
  function firstMessage(): ToastMessageOptions {
    return messages.add.mock.calls[0]?.[0] as ToastMessageOptions;
  }

  it('afișează succesul cu închidere automată', () => {
    service.success('Salvat');

    const message = firstMessage();
    expect(message.severity).toBe('success');
    expect(message.sticky).toBe(false);
  });

  it('afișează eroarea ca notificare persistentă', () => {
    service.error('Eșec');

    const message = firstMessage();
    expect(message.severity).toBe('error');
    expect(message.sticky).toBe(true);
    expect(message.life).toBeUndefined();
  });

  it('setează durata de închidere automată pentru notificările obișnuite', () => {
    service.info('Informativ');
    expect(firstMessage().life).toBe(AUTO_DISMISS_MS);
  });

  it('nu afișează bară de timp pentru notificările persistente', () => {
    service.error('Eșec');
    expect(firstMessage().life).toBeUndefined();
  });

  it('afișează varianta undo ca succes, cu titlul „Reușit”', () => {
    service.undo('Șterge', vi.fn());

    const message = firstMessage();
    expect(message.severity).toBe('success');
    expect(message.summary).toBe('Reușit');
  });

  it('folosește durata de anulare pentru varianta undo', () => {
    const id: UndoId = service.undo('Șterge', vi.fn());
    const message = firstMessage();
    expect(message.life).toBe(UNDO_DISMISS_MS);
    expect(message.sticky).toBeUndefined();
    expect(message.data).toEqual({ undoId: id });
  });

  it('asociază o pictogramă fiecărei severități', () => {
    service.success('a');
    service.info('b');
    service.warn('c');
    service.error('d');

    const icons: string[] = messages.add.mock.calls.map(
      (call) => (call[0] as ToastMessageOptions).icon as string,
    );
    expect(icons).toEqual([
      'pi pi-check-circle',
      'pi pi-info-circle',
      'pi pi-exclamation-triangle',
      'pi pi-times-circle',
    ]);
  });

  it('folosește pictograma de anulare pentru varianta undo', () => {
    service.undo('Șterge', vi.fn());
    expect(firstMessage().icon).toBe('pi pi-undo');
  });

  it('afișează varianta undo și rulează callback-ul la anulare', () => {
    const onUndo = vi.fn();
    const id: UndoId = service.undo('Șterge', onUndo);

    const message = messages.add.mock.calls[0]?.[0] as { data: { undoId: number } };
    expect(message.data.undoId).toBe(id);

    service.runUndo(id);

    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(messages.clear).toHaveBeenCalledWith();
  });
});