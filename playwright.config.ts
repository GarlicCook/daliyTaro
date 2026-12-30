import { defineConfig, devices } from '@playwright/test';

// 게이트는 자기 서버를 먼저 띄우고 포트를 E2E_PORT로, 그 서버가 주는 빌드 폴더를 E2E_DIST로 넘긴다.
// 직접 실행하면 dist를 여기서 띄운다.
const gatePort = process.env.E2E_PORT;
const baseURL = `http://127.0.0.1:${gatePort ?? 4179}/sub/path/`;

export default defineConfig({
  testDir: 'e2e',
  workers: 2,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL,
    locale: 'ko-KR',
    timezoneId: 'Asia/Seoul',
    // 테스트마다 그림 78장을 받지 않게 한다. pwa.spec.ts만 허용한다.
    serviceWorkers: 'block',
  },
  projects: [
    { name: 'mobile', use: { ...devices['Pixel 7'], viewport: { width: 360, height: 740 } } },
  ],
  webServer: gatePort
    ? undefined
    : { command: `"${process.execPath}" scripts/serve-dist.mjs --port 4179`, url: baseURL },
});
