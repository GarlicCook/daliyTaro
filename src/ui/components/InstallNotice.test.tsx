import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { InstallNotice } from './InstallNotice.tsx';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const NOT_MOVED = 'iPhone과 iPad에서는 Safari에서 쓰던 기록이 이 앱으로 옮겨지지 않아요.';

test('브라우저에서는 홈 화면 추가를 권하고 기록이 지워질 수 있고 나뉜다는 것을 알린다', () => {
  const text = render(<InstallNotice />).container.textContent;
  expect(text).toContain('‘홈 화면에 추가’를 고르면');
  expect(text).toContain(
    'iPhone과 iPad의 Safari에서는 이 앱을 한동안 쓰지 않으면 기록이 지워질 수 있어요. 홈 화면 앱은 기록을 따로 보관하고 Safari에서 쓰던 기록은 옮겨지지 않으니, 처음부터 홈 화면에 추가해 쓰는 편이 좋아요.',
  );
  expect(text).not.toContain(NOT_MOVED);
});

test.each([
  [
    'display-mode: standalone',
    () => vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(display-mode: standalone)',
    })),
  ],
  [
    'navigator.standalone',
    () => vi.stubGlobal('navigator', { ...navigator, standalone: true }),
  ],
])('설치된 앱(%s)에서는 권하지 않고 옮겨지지 않는다는 한 줄만 보여 준다', (_name, install) => {
  install();
  expect(render(<InstallNotice />).container.textContent).toBe(NOT_MOVED);
});
