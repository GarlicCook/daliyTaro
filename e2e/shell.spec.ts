import packageJson from '../package.json' with { type: 'json' };
import { expect, test } from './fixtures.ts';
import { heading } from './locators.ts';

test('메뉴로 이동하면 창 제목이 바뀌고 제목이 초점을 받는다', async ({ page }) => {
  await page.goto('./#/cards');
  for (const [menu, hash, title] of [
    ['오늘', '#/', '오늘의 카드'],
    ['세 장', '#/spread', '세 장 뽑기'],
    ['기록', '#/history', '리딩 기록'],
    ['도감', '#/cards', '카드 도감'],
  ] as const) {
    const link = page.getByRole('navigation').getByRole('link', { name: menu });
    await link.click();
    await expect(page).toHaveURL(new RegExp(`/sub/path/${hash}$`));
    await expect(page).toHaveTitle(`${title} - daliyTaro`);
    await expect(heading(page)).toHaveText(title);
    await expect(heading(page)).toBeFocused();
    await expect(link).toHaveAttribute('aria-current', 'page');
  }
});

test('주소로 바로 연 화면마다 제목이 있다', async ({ page }) => {
  for (const [hash, title] of [
    ['#/reading/some-id', '카드 풀이'],
    ['#/cards/cups-07', '컵 7'],
    ['#/about', '앱 정보'],
  ] as const) {
    await page.goto(`./${hash}`);
    await expect(heading(page)).toHaveText(title);
    await expect(page).toHaveTitle(`${title} - daliyTaro`);
  }
});

test('없는 경로와 없는 카드는 안내를 보여 주고 첫 화면이나 도감으로 보낸다', async ({ page }) => {
  const noCard = '이 주소에 맞는 카드가 없어요';
  for (const [hash, message, link, title] of [
    ['#/nowhere', '주소가 바뀌었거나 잘못 적힌 것 같아요.', '첫 화면으로 가기', '오늘의 카드'],
    ['#/cards/cups-15', noCard, '첫 화면으로 가기', '오늘의 카드'],
    ['#/cards/없는-id', noCard, '도감으로 가기', '카드 도감'],
  ] as const) {
    await page.goto(`./${hash}`);
    await expect(heading(page)).toHaveText('없는 화면이에요');
    await expect(page.getByRole('main')).toContainText(message);
    await page.getByRole('link', { name: link }).click();
    await expect(heading(page)).toHaveText(title);
    await expect(heading(page)).toBeFocused();
  }
});

test('첫 화면의 안내에서 정보 화면으로 갔다가 돌아오면 눌렀던 링크가 초점을 받는다', async ({
  page,
}) => {
  await page.goto('./');
  await expect(page.getByText('의료, 법률, 투자 판단을 대신하지 않아요')).toBeVisible();
  const link = page.getByRole('link', { name: '앱 정보' });
  await link.click();
  await expect(heading(page)).toBeFocused();
  await expect(heading(page)).toHaveText('앱 정보');
  await page.goBack();
  await expect(heading(page)).toHaveText('오늘의 카드');
  await expect(link).toBeFocused();
});

test('정보 화면에 안내, 출처, 라이선스, 앱 상태가 있다', async ({ page, request }) => {
  await page.goto('./#/about');
  const main = page.getByRole('main');
  for (const text of [
    '오락과 성찰을 위한 것이에요. 의료, 법률, 투자 판단을 대신하지 않아요.',
    'Pamela Colman Smith',
    'Saskia Jansen',
    'SIL Open Font License 1.1',
    '이 기기의 브라우저에 저장해요.',
  ]) {
    await expect(main).toContainText(text);
  }
  const fact = (name: string) => main.locator(`dt:text-is("${name}") + dd`);
  await expect(fact('기록 수')).toHaveText('0개');
  await expect(fact('저장 형식')).toHaveText('버전 1');
  await expect(fact('앱 버전')).toHaveText(packageJson.version);

  for (const [name, text] of [
    ['카드 78장의 원본 주소 보기', 'major-00'],
    ['글꼴 라이선스 전문 보기', 'SIL OPEN FONT LICENSE Version 1.1'],
  ] as const) {
    const href = await main.getByRole('link', { name }).getAttribute('href');
    const response = await request.get(href!);
    expect(await response.text()).toContain(text);
  }
});

test('내비게이션은 휴대전화에서 아래, 1024px부터 위에 있고 내용을 가리지 않는다', async ({
  page,
}) => {
  const box = async (role: 'navigation' | 'main' | 'contentinfo') =>
    (await page.getByRole(role).boundingBox())!;
  await page.goto('./#/about');
  await expect(heading(page)).toBeVisible();

  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  let nav = await box('navigation');
  const ground = await box('contentinfo');
  expect(nav.y).toBeGreaterThan(740 - 100);
  expect(ground.y + ground.height).toBeLessThanOrEqual(nav.y + 1);

  await page.setViewportSize({ width: 1024, height: 740 });
  await page.evaluate(() => window.scrollTo(0, 0));
  nav = await box('navigation');
  expect(nav.y).toBeLessThan(100);
  expect(nav.y + nav.height).toBeLessThanOrEqual((await box('main')).y + 1);
});
