// 모든 spec은 @playwright/test 대신 이 파일에서 가져온다. 아래 검사가 모든 테스트에 붙는다.
import { test as base, expect } from '@playwright/test';

interface Fixtures {
  /** 오류를 일부러 내는 테스트만 부른다. 이 패턴에 맞는 콘솔 오류와 예외는 실패로 치지 않는다. */
  allowError: (pattern: RegExp) => void;
}

export const test = base.extend<Fixtures>({
  // 테스트가 연 모든 탭에서 다른 출처로 나간 요청과 콘솔 오류를 모아, 끝날 때 0건인지 본다.
  // 서비스 워커를 막은 테스트에서는 워커가 맡은 탭이 없는지도 본다. 있으면 워커 없이 되는지 확인한 것이 아니다.
  allowError: [
    async ({ context, baseURL, serviceWorkers }, use) => {
      const { origin } = new URL(baseURL!);
      const foreignRequests: string[] = [];
      const errors: string[] = [];
      const allowed: RegExp[] = [];
      context.on('request', (request) => {
        const url = new URL(request.url());
        if (/^https?:$/.test(url.protocol) && url.origin !== origin) {
          foreignRequests.push(url.href);
        }
      });
      context.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
      });
      context.on('weberror', (webError) => errors.push(String(webError.error())));

      await use((pattern) => allowed.push(pattern));

      expect.soft(foreignRequests, '다른 출처로 나간 요청').toEqual([]);
      const unexpected = errors.filter((text) => !allowed.some((pattern) => pattern.test(text)));
      expect.soft(unexpected, '콘솔 오류').toEqual([]);
      if (serviceWorkers !== 'block') return;
      const controllers = await Promise.all(
        // about:blank에는 navigator.serviceWorker가 없다.
        context
          .pages()
          .map((page) => page.evaluate(() => navigator.serviceWorker?.controller?.scriptURL)),
      );
      expect.soft(controllers.filter(Boolean), '화면을 맡은 서비스 워커').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
