import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { APP_NAME } from './src/config.ts';

const gateDir = process.env.GATE_DIR;

/** 앱 바깥으로는 아무것도 요청하지 못하게 한다. 개발 서버는 인라인 스크립트를 쓰므로 빌드에만 넣는다. */
const contentSecurityPolicy: Plugin = {
  name: 'content-security-policy',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      attrs: {
        'http-equiv': 'Content-Security-Policy',
        content:
          "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'none'",
      },
      injectTo: 'head-prepend',
    },
  ],
};

export default defineConfig({
  base: './',
  cacheDir: gateDir && `${gateDir}/vite`,
  build: {
    // 위의 정책은 그림만 data: 주소를 허용한다. 작은 해석 파일이나 글꼴이 주소 안에 들어가면 열리지 않는다.
    assetsInlineLimit: (file) => (file.endsWith('.svg') ? undefined : false),
  },
  plugins: [
    react(),
    { name: 'app-name', transformIndexHtml: (html) => html.replaceAll('%APP_NAME%', APP_NAME) },
    contentSecurityPolicy,
    VitePWA({
      // 등록은 src/pwa/register.ts가 한다.
      injectRegister: false,
      registerType: 'prompt',
      manifest: {
        name: APP_NAME,
        short_name: APP_NAME,
        lang: 'ko',
        start_url: './',
        scope: './',
        display: 'standalone',
        theme_color: '#A9C4C1',
        background_color: '#A9C4C1',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icons/maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      // 아래 globPatterns가 이미 담는다. 켜 두면 같은 아이콘이 목록에 두 번 들어간다.
      includeManifestIcons: false,
      workbox: {
        cacheId: 'daliytaro',
        // 없으면 처음 연 화면은 새로고침하기 전까지 오프라인에서 쓸 수 없다.
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        navigateFallback: 'index.html',
        globPatterns: ['**/*.{html,js,css,json,woff2,avif,svg,png,txt}'],
      },
    }),
  ],
});
