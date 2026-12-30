import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { fakeFile, fileNameOf } from '../../content/fixtures.ts';

let CardScreen: (typeof import('./CardScreen.tsx'))['CardScreen'];
let answer: (name: string) => Response | Promise<Response>;
const fetchMock = vi.fn(async (url: unknown) => answer(fileNameOf(url)));

beforeEach(async () => {
  answer = (name) => Response.json(fakeFile(name));
  fetchMock.mockClear();
  vi.stubGlobal('fetch', fetchMock);
  // 받은 파일은 load.ts가 기억하므로 시험마다 새로 불러온다.
  vi.resetModules();
  ({ CardScreen } = await import('./CardScreen.tsx'));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const button = (name: string) => screen.queryByRole('button', { name });

test('풀이를 기다리는 동안 그림과 안내를 보여 주고, 그 카드가 있는 파일만 받는다', async () => {
  let respond!: () => void;
  answer = (name) =>
    new Promise((resolve) => (respond = () => resolve(Response.json(fakeFile(name)))));
  render(<CardScreen id="wands-03" />);
  expect(screen.getByRole('status').textContent).toBe('풀이를 불러오고 있어요.');
  expect(screen.getByRole('img', { name: '완드 3' })).toBeTruthy();

  respond();
  expect(await screen.findByText('wands-03.upright.general')).toBeTruthy();
  expect(screen.queryByRole('status')).toBeNull();
  expect(fetchMock.mock.calls.map(([url]) => fileNameOf(url))).toEqual(['wands']);
});

test('풀이를 받지 못해도 카드는 보이고, 다시 시도하면 고른 방향의 풀이가 나온다', async () => {
  answer = () => Promise.reject(new TypeError('Failed to fetch'));
  render(<CardScreen id="wands-03" />);
  expect((await screen.findByRole('alert')).textContent).toContain('인터넷 연결');
  expect(button('새로고침')).toBeNull();
  await userEvent.click(screen.getByRole('radio', { name: '역방향' }));
  expect(screen.getByRole('img', { name: '완드 3, 역방향' })).toBeTruthy();

  answer = (name) => Response.json(fakeFile(name));
  await userEvent.click(button('다시 시도')!);
  // 누른 버튼이 사라지므로 초점을 제목에 둔다.
  expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
  expect(await screen.findByText('wands-03.reversed.future')).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});

test('풀이 파일이 사라졌으면 다시 시도 대신 새로고침을 권한다', async () => {
  answer = () => new Response(null, { status: 404 });
  render(<CardScreen id="wands-03" />);
  expect((await screen.findByRole('alert')).textContent).toContain('풀이 파일을 찾지 못했어요');
  expect(button('새로고침')).toBeTruthy();
  expect(button('다시 시도')).toBeNull();
});
