// 빌드 결과를 하위 경로에 올린 정적 호스트를 흉내 낸다.
// 사용법: node scripts/serve-dist.mjs [--root dist] [--port 4180]
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { parseArgs } from 'node:util';

const BASE = '/sub/path/';

const CONTENT_TYPES = {
  '.avif': 'image/avif',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
};

/** 요청 주소에 해당하는 root 안의 상대 경로. 줄 수 없는 주소면 null. */
function toRelativePath(requestUrl) {
  let pathname;
  try {
    pathname = decodeURIComponent(requestUrl.split(/[?#]/, 1)[0]);
  } catch {
    return null;
  }
  if (!pathname.startsWith(BASE) || pathname.split(/[\\/]/).includes('..')) return null;
  return pathname.slice(BASE.length) || 'index.html';
}

/** root는 요청마다 읽으므로 서버를 띄운 뒤에 만들거나 고쳐도 된다. port 0은 빈 포트를 뜻한다. */
export async function startServer({ root, port }) {
  const server = http.createServer(async (request, response) => {
    const file = toRelativePath(request.url);
    const body = file === null ? null : await readFile(path.join(root, file)).catch(() => null);
    if (body === null) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, {
      'content-type': CONTENT_TYPES[path.extname(file)] ?? 'application/octet-stream',
      'cache-control': 'no-cache',
    });
    response.end(body);
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  const actualPort = server.address().port;
  return {
    port: actualPort,
    url: `http://127.0.0.1:${actualPort}${BASE}`,
    close: () =>
      new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
      }),
  };
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      root: { type: 'string', default: 'dist' },
      port: { type: 'string', default: '4180' },
    },
  });
  const { url } = await startServer({ root: values.root, port: Number(values.port) });
  console.log(url);
}
