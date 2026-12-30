import { devices, type PlaywrightTestConfig } from '@playwright/test';
import base from './playwright.config.ts';

// iPhone의 Safari에 가까운 WebKit으로 네 기능을 온라인에서 본다. 게이트에는 없고 먼저 빌드해 둔 dist를 쓴다.
// pwa.spec.ts와 a11y.spec.ts는 Chromium에서만 되는 서비스 워커 시험과 CDP를 쓰므로 뺀다.
const config: PlaywrightTestConfig = {
  ...base,
  testMatch: ['daily', 'spread', 'history', 'encyclopedia'].map((name) => `${name}.spec.ts`),
  projects: [{ name: 'webkit', use: devices['iPhone 15'] }],
};
export default config;
