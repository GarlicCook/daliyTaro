import { cp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium, type Locator, type Page } from '@playwright/test';
import { startServer } from '../scripts/serve-dist.mjs';
import { expect, test as base } from './fixtures.ts';
import { button, deckCard, heading } from './locators.ts';
import { readStore } from './storage.ts';

/** 게이트와 이 파일의 서버가 주는 빌드 폴더. 여기 있는 파일은 다른 테스트도 쓰므로 고치지 않는다. */
const DIST = process.env.E2E_DIST ?? 'dist';
const QUESTION = '이직해도 될까요?';

interface Site {
  root: string;
  url: string;
}

const test = base.extend<{ site: Site }>({
  /** 이 테스트만 쓰는 빌드 사본과 서버 */
  // eslint-disable-next-line no-empty-pattern -- Playwright는 첫 인자로 구조 분해만 받는다.
  site: async ({}, use, testInfo) => {
    const root = testInfo.outputPath('dist');
    await cp(DIST, root, { recursive: true });
    const server = await startServer({ root, port: 0 });
    await use({ root, url: server.url });
    await server.close();
    await rm(root, { recursive: true });
  },
});

test.use({ serviceWorkers: 'allow' });

const cards = (page: Page) => page.getByRole('article');
const goTo = (page: Page, menu: string) =>
  page.getByRole('navigation', { name: '주 메뉴' }).getByRole('link', { name: menu }).click();

const updateNotice = (page: Page) =>
  page.getByRole('status').filter({ hasText: '새 버전이 있어요.' });
const reloadNotice = (page: Page) =>
  page.getByRole('status').filter({ hasText: '다른 창에서 업데이트했어요.' });

/** 정보 화면에 오프라인 준비가 끝났다고 나올 때까지 기다린다. 주소만 바꾸므로 새로고침은 없다. */
async function waitUntilReady(page: Page) {
  await page.getByRole('link', { name: '앱 정보' }).click();
  await expect(page.locator('dt:text-is("오프라인 사용") + dd')).toHaveText(/^준비됐어요/);
  // 처음 설치된 것은 업데이트가 아니다.
  await expect(updateNotice(page)).toHaveCount(0);
  await expect(reloadNotice(page)).toHaveCount(0);
}

/** 이 뒤로 문서를 새로 연 횟수 */
function countLoads(page: Page) {
  let count = 0;
  page.on('load', () => (count += 1));
  return () => count;
}

const expectPictures = (images: Locator, count: number) =>
  expect
    .poll(() =>
      images.evaluateAll(
        (all: HTMLImageElement[]) => all.filter((image) => image.naturalWidth > 0).length,
      ),
    )
    .toBe(count);

async function openDeck(page: Page) {
  await page.getByRole('textbox', { name: '질문' }).fill(QUESTION);
  await button(page, '카드 고르기').click();
}
const expectPicks = (page: Page, count: number) =>
  expect(page.getByRole('button', { name: /^(과거|현재|미래) 빼기$/ })).toHaveCount(count);

test('첫 방문 뒤 새로고침 없이 오프라인에서 네 기능이 되고, 빌드한 파일이 모두 열린다', async ({
  page,
  context,
}) => {
  const loads = countLoads(page);
  await page.goto('./');
  await waitUntilReady(page);
  await context.setOffline(true);

  // 해석과 글꼴은 화면이 이미 받아 두었을 수 있어, 서비스 워커에 있는지는 하나씩 다시 요청해서 본다.
  const entries = await readdir(DIST, { recursive: true, withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isFile() && !/^(sw|workbox-\w+)\.js$/.test(entry.name))
    .map((entry) => path.relative(DIST, path.join(entry.parentPath, entry.name)));
  expect(files.filter((file) => file.endsWith('.avif'))).toHaveLength(78);
  expect(files.filter((file) => file.endsWith('.json'))).toHaveLength(5);
  const missing = await page.evaluate(async (all) => {
    const isMissing = await Promise.all(
      all.map((file) =>
        fetch(file).then(
          ({ ok }) => !ok,
          () => true,
        ),
      ),
    );
    return all.filter((_, index) => isMissing[index]);
  }, files);
  expect(missing).toEqual([]);

  await goTo(page, '오늘');
  await button(page, '카드 뽑기').click();
  await expect(page.getByRole('heading', { name: '전반' })).toBeVisible();
  await expectPictures(cards(page).getByRole('img'), 1);

  await goTo(page, '세 장');
  await openDeck(page);
  for (const place of [1, 2, 27]) await deckCard(page, place).click();
  await button(page, '이 세 장으로 보기').click();
  await expect(cards(page)).toHaveCount(3);
  await expectPictures(cards(page).getByRole('img'), 3);

  await goTo(page, '기록');
  await page.getByRole('main').getByRole('link', { name: QUESTION }).click();
  await expect(heading(page)).toHaveText('카드 풀이');
  await expect(page.getByRole('heading', { name: '전반' })).toHaveCount(3);

  await goTo(page, '도감');
  const pictures = page.getByRole('main').getByRole('img');
  await expect(pictures).toHaveCount(78);
  for (const picture of await pictures.all()) await picture.scrollIntoViewIfNeeded();
  await expectPictures(pictures, 78);
  expect(loads()).toBe(1);
});

test('오프라인에서 새로고침하고 카드 주소를 바로 열 수 있다', async ({ page, context }) => {
  await page.goto('./');
  await waitUntilReady(page);
  await context.setOffline(true);

  await page.reload();
  await expect(heading(page)).toHaveText('앱 정보');

  const other = await context.newPage();
  await other.goto('./#/cards/cups-07');
  await expect(heading(other)).toHaveText('컵 7');
  await expectPictures(other.getByRole('main').getByRole('img'), 1);
  await expect(other.getByRole('heading', { name: '전반' })).toBeVisible();
});

test.describe('업데이트', () => {
  test.use({ baseURL: ({ site }, use) => use(site.url) });

  const isNewVersion = (page: Page) =>
    expect(page.locator('html')).toHaveAttribute('data-version', 'new');
  const isOldVersion = (page: Page) =>
    expect(page.locator('html')).not.toHaveAttribute('data-version');

  /** 새 버전을 올린다. 화면에서 알아볼 수 있게 index.html에 표시를 넣고, sw.js가 그 파일을 새로 받게 한다. */
  async function publish({ root }: Site) {
    for (const [name, before, after] of [
      ['index.html', '<html', '<html data-version="new"'],
      ['sw.js', /(\{url:"index\.html",revision:")\w+/, '$1new'],
    ] as const) {
      const file = path.join(root, name);
      const text = await readFile(file, 'utf8');
      expect(text).toMatch(before);
      await writeFile(file, text.replace(before, after));
    }
  }

  /** 앱이 다시 보일 때처럼 새 버전을 확인하게 한다. */
  const showAgain = (page: Page) =>
    page.evaluate(() => void document.dispatchEvent(new Event('visibilitychange')));

  test('첫 방문 탭은 설치할 때 새로고침하지 않고, 업데이트를 누르면 한 번만 새로고침해 새 버전이 된다', async ({
    page,
    site,
  }) => {
    const loads = countLoads(page);
    await page.goto('./');
    await waitUntilReady(page);
    await goTo(page, '오늘');
    await button(page, '카드 뽑기').click();
    const picture = cards(page).getByRole('img');
    const name = await picture.getAttribute('alt');
    await expect(heading(page)).toBeFocused();

    await publish(site);
    await showAgain(page);
    await expect(updateNotice(page)).toBeVisible();
    await expect(heading(page)).toBeFocused();
    await expect(picture).toHaveAttribute('alt', name!);
    await isOldVersion(page);
    expect(loads()).toBe(1);

    await button(page, '업데이트').click();
    await isNewVersion(page);
    await expect(picture).toHaveAttribute('alt', name!);
    expect((await readStore(page)).readings).toHaveLength(1);

    // 새 워커가 맡은 뒤 다시 확인해도 안내나 새로고침이 되풀이되지 않는다.
    await waitUntilReady(page);
    await page.evaluate(async () => (await navigator.serviceWorker.ready).update());
    await expect(updateNotice(page)).toHaveCount(0);
    await expect(reloadNotice(page)).toHaveCount(0);
    expect(loads()).toBe(2);
  });

  test('두 탭이면 누른 탭만 새로고침하고, 다른 탭은 고르던 카드를 둔 채 알린다', async ({
    page,
    context,
    site,
  }) => {
    await page.goto('./');
    await waitUntilReady(page);
    const other = await context.newPage();
    const loads = countLoads(other);
    await other.goto('./#/spread');
    await openDeck(other);
    for (const place of [1, 2]) await deckCard(other, place).click();

    await publish(site);
    await showAgain(page);
    await expect(updateNotice(page)).toBeVisible();
    await expect(updateNotice(other)).toBeVisible();
    // 누르지 않고 새로고침하면 옛 버전 그대로이고 다시 알린다.
    await other.reload();
    await isOldVersion(other);
    await expect(updateNotice(other)).toBeVisible();
    await expectPicks(other, 2);

    await button(page, '업데이트').click();
    await isNewVersion(page);
    await expect(reloadNotice(other)).toBeVisible();
    await expect(updateNotice(other)).toHaveCount(0);
    await isOldVersion(other);
    await expectPicks(other, 2);
    expect(loads()).toBe(2);

    await button(other, '새로고침').click();
    await isNewVersion(other);
    await expect(other.getByText(QUESTION)).toBeVisible();
    await expectPicks(other, 2);
    await expect(reloadNotice(other)).toHaveCount(0);
    expect(loads()).toBe(3);
  });
});

test.describe('설치 조건', () => {
  /** 브라우저가 설치를 막는 까닭. 설치 가능 여부는 시크릿 창이 아닌 실제 Chromium에서만 잴 수 있다. */
  async function readInstallability(url: string, profile: string) {
    const context = await chromium.launchPersistentContext(profile, { channel: 'chromium' });
    try {
      const page = await context.newPage();
      await page.goto(url);
      const session = await context.newCDPSession(page);
      const { errors } = await session.send('Page.getAppManifest');
      const { installabilityErrors } = await session.send('Page.getInstallabilityErrors');
      return [
        ...errors.map(({ message }) => message),
        ...installabilityErrors.map(({ errorId }) => errorId),
      ];
    } finally {
      await context.close();
      await rm(profile, { recursive: true });
    }
  }

  test('설치할 수 있고, manifest가 망가진 사본에서는 까닭이 나온다', async ({
    baseURL,
    site,
  }, testInfo) => {
    const manifest = JSON.parse(await readFile(path.join(DIST, 'manifest.webmanifest'), 'utf8'));
    expect(manifest).toEqual({
      name: 'daliyTaro',
      short_name: 'daliyTaro',
      lang: 'ko',
      start_url: './',
      scope: './',
      display: 'standalone',
      theme_color: '#A9C4C1',
      background_color: '#A9C4C1',
      icons: [
        { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
        { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    });
    expect(await readInstallability(baseURL!, testInfo.outputPath('good'))).toEqual([]);

    const broken = JSON.stringify({ ...manifest, name: '', short_name: '', icons: [] });
    await writeFile(path.join(site.root, 'manifest.webmanifest'), broken);
    const errors = await readInstallability(site.url, testInfo.outputPath('broken'));
    expect(errors).toContain('manifest-missing-name-or-short-name');
    expect(errors).toContain('manifest-missing-suitable-icon');
  });
});
