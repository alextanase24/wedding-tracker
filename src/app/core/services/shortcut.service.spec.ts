import { TestBed } from '@angular/core/testing';

import {
  gotoBinding,
  platformFromUserAgent,
  SHORTCUTS,
  ShortcutBinding,
  ShortcutService,
} from './shortcut.service';

/** Creează un eveniment de tastatură cu modificatorii dați. */
function keyEvent(init: KeyboardEventInit): KeyboardEvent {
  return new KeyboardEvent('keydown', { key: 'k', ...init });
}

describe('ShortcutService', () => {
  let service: ShortcutService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(ShortcutService);
  });

  it('detectează platforma din userAgent', () => {
    expect(platformFromUserAgent('Mozilla/5.0 (Macintosh)')).toBe('macos');
    expect(platformFromUserAgent('Mozilla/5.0 (Windows NT 10.0)')).toBe('windows');
    expect(platformFromUserAgent('Mozilla/5.0 (X11; Linux x86_64)')).toBe('linux');
  });

  it('etichetează modificatorul per platformă', () => {
    const binding: ShortcutBinding = SHORTCUTS.palette;
    expect(service.label(binding, 'macos')).toBe('⌘K');
    expect(service.label(binding, 'windows')).toBe('Ctrl+K');
    expect(service.label(binding, 'linux')).toBe('Ctrl+K');
  });

  it('potrivește Cmd pe macOS și Ctrl pe Windows', () => {
    const binding: ShortcutBinding = SHORTCUTS.palette;
    expect(service.matches(keyEvent({ metaKey: true }), binding, 'macos')).toBe(true);
    expect(service.matches(keyEvent({ ctrlKey: true }), binding, 'macos')).toBe(false);
    expect(service.matches(keyEvent({ ctrlKey: true }), binding, 'windows')).toBe(true);
    expect(service.matches(keyEvent({ metaKey: true }), binding, 'windows')).toBe(false);
  });

  it('nu declanșează scurtătura în câmpurile de text', () => {
    const handler = vi.fn();
    service.register(SHORTCUTS.palette, handler);
    service.start();

    const input: HTMLInputElement = document.createElement('input');
    document.body.appendChild(input);
    input.dispatchEvent(keyEvent({ ctrlKey: true, bubbles: true }));
    expect(handler).not.toHaveBeenCalled();

    document.body.dispatchEvent(keyEvent({ ctrlKey: true, bubbles: true }));
    expect(handler).toHaveBeenCalledTimes(1);

    input.remove();
  });

  it('permite scurtături în câmpuri doar când este cerut explicit', () => {
    const handler = vi.fn();
    service.register({ key: 's', mod: true }, handler, { allowInInput: true });
    service.start();

    const input: HTMLInputElement = document.createElement('input');
    document.body.appendChild(input);
    input.dispatchEvent(keyEvent({ key: 's', ctrlKey: true, bubbles: true }));
    expect(handler).toHaveBeenCalledTimes(1);

    input.remove();
  });

  it('construiește legătura pentru goto', () => {
    expect(gotoBinding(3)).toEqual({ key: '3', mod: true });
  });
});