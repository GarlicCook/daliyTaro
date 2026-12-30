import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config.ts';

// 테스트 프로세스가 물려받는 기본 시간대. 다른 시간대는 테스트 안에서 바꾸고 되돌린다.
process.env.TZ = 'Asia/Seoul';

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      // PC가 바쁠 때 기본값 5초로는 도구를 불러오는 시험이 가끔 시간을 넘긴다. 전체 제한은 게이트가 건다.
      testTimeout: 60_000,
      hookTimeout: 60_000,
      projects: [
        {
          extends: true,
          test: { name: 'src', environment: 'jsdom', include: ['src/**/*.test.{ts,tsx}'] },
        },
        {
          extends: true,
          test: { name: 'scripts', environment: 'node', include: ['scripts/**/*.test.mjs'] },
        },
      ],
    },
  }),
);
