import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { registerPwa } from './register.ts';

const { registerSW } = vi.hoisted(() => ({
  registerSW: vi.fn<typeof import('virtual:pwa-register').registerSW>(() => () =>
    Promise.resolve(),
  ),
}));
vi.mock('virtual:pwa-register', () => ({ registerSW }));

const HOUR = 60 * 60 * 1000;

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('서비스 워커가 없거나 접근이 막힌 브라우저에서도 앱을 멈추지 않는다', () => {
  vi.stubGlobal('navigator', {});
  expect(registerPwa().getSnapshot()).toBe('none');

  vi.stubGlobal('navigator', {
    get serviceWorker() {
      throw new DOMException('접근 거부', 'SecurityError');
    },
  });
  expect(registerPwa().getSnapshot()).toBe('none');
});

test('보이는 동안 60분마다, 그리고 다시 보일 때 새 버전을 확인하고, 실패해도 이어 간다', () => {
  registerPwa();
  const update = vi.fn(() => Promise.reject(new TypeError('오프라인')));
  registerSW.mock.lastCall![0]!.onRegisteredSW!('sw.js', {
    update,
  } as unknown as ServiceWorkerRegistration);
  const visibility = vi.spyOn(document, 'visibilityState', 'get');
  expect(update).not.toHaveBeenCalled();

  vi.advanceTimersByTime(2 * HOUR);
  expect(update).toHaveBeenCalledTimes(2);

  visibility.mockReturnValue('hidden');
  document.dispatchEvent(new Event('visibilitychange'));
  vi.advanceTimersByTime(HOUR);
  expect(update).toHaveBeenCalledTimes(2);

  visibility.mockReturnValue('visible');
  document.dispatchEvent(new Event('visibilitychange'));
  expect(update).toHaveBeenCalledTimes(3);
});
