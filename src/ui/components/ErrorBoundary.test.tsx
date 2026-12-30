import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { version } from '../../../package.json';
import { ErrorBoundary } from './ErrorBoundary.tsx';

const QUESTION = '이직해도 괜찮을까요?';

function Broken(): never {
  throw new RangeError(`${QUESTION} 를 그리지 못함`);
}

// React는 받은 예외를 콘솔에도 쓴다.
beforeEach(() => void vi.spyOn(console, 'error').mockImplementation(() => {}));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

test('문제가 없으면 자식을 그대로 보여 준다', () => {
  render(<ErrorBoundary>{QUESTION}</ErrorBoundary>);
  expect(document.body.textContent).toBe(QUESTION);
});

test('그리다가 예외가 나면 안내, 다시 열기 버튼, 펼칠 수 있는 오류 정보를 보여 준다', async () => {
  const onReopen = vi.fn();
  render(
    <ErrorBoundary onReopen={onReopen}>
      <p>{QUESTION}</p>
      <Broken />
    </ErrorBoundary>,
  );

  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('화면을 열지 못했어요');
  expect(screen.getByRole('alert').textContent).toContain('저장된 기록은 지우지 않았어요');

  const details = screen.getByText('오류 정보').closest('details')!;
  expect(details.open).toBe(false);
  expect(details.textContent).toContain('RangeError');
  expect(details.textContent).toContain(version);
  expect(document.body.textContent).not.toContain('이직');

  await userEvent.click(screen.getByRole('button', { name: '다시 열기' }));
  expect(onReopen).toHaveBeenCalledOnce();
});

test('멈춘 화면에서만 넘겨받은 안내를 함께 보여 준다', () => {
  render(<ErrorBoundary notice="새 버전이 있어요.">{QUESTION}</ErrorBoundary>);
  expect(document.body.textContent).toBe(QUESTION);
  cleanup();

  render(
    <ErrorBoundary notice="새 버전이 있어요.">
      <Broken />
    </ErrorBoundary>,
  );
  expect(screen.getByRole('main').textContent).toContain('새 버전이 있어요.');
});
