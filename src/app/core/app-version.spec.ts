import { version } from '../../../package.json';
import { APP_VERSION } from './app-version';

describe('APP_VERSION', () => {
  it('provine din package.json și respectă formatul semantic', () => {
    expect(APP_VERSION).toBe(version);
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+/);
  });
});
