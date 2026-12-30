// 공용 검사가 정말 실패를 내는지 본다. test.fail은 실패해야 통과하는 테스트다.
import { expect, test } from './fixtures.ts';

test.fail('다른 출처로 나간 요청이 있으면 실패한다', async ({ page }) => {
  await page.route('https://example.com/**', (route) =>
    route.fulfill({ headers: { 'access-control-allow-origin': '*' } }),
  );
  await page.goto('./');
  await page.evaluate(() => fetch('https://example.com/a'));
});

test.fail('콘솔 오류가 있으면 실패한다', async ({ page }) => {
  await page.goto('./');
  await page.evaluate(() => console.error('일부러 낸 오류'));
});

test.fail('막아 둔 서비스 워커가 화면을 맡으면 실패한다', async ({ page }) => {
  await page.goto('./');
  await page.evaluate(() =>
    Object.defineProperty(navigator.serviceWorker, 'controller', { value: { scriptURL: 'sw.js' } }),
  );
});

test('허용한 패턴의 오류만 지나간다', async ({ page, allowError }) => {
  allowError(/^일부러 낸 오류$/);
  await page.goto('./');
  await page.evaluate(() => console.error('일부러 낸 오류'));
  await expect(page.getByRole('main')).toBeVisible();
});
