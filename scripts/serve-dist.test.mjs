import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { startServer } from './serve-dist.mjs';

let temp;
let servers;

beforeEach(async () => {
  temp = await mkdtemp(path.join(os.tmpdir(), 'serve-dist-'));
  servers = [];
  await writeFile(path.join(temp, 'secret.txt'), 'secret');
});

afterEach(async () => {
  await Promise.all(servers.map((server) => server.close()));
  await rm(temp, { recursive: true });
});

async function serve(name) {
  const root = path.join(temp, name);
  await mkdir(path.join(root, 'assets'), { recursive: true });
  await writeFile(path.join(root, 'index.html'), `<h1>${name}</h1>`);
  await writeFile(path.join(root, 'assets', 'a.js'), `'${name}'`);
  const server = await startServer({ root, port: 0 });
  servers.push(server);
  return { ...server, root };
}

/** fetch는 `..`를 미리 정리해 버리므로 요청 경로를 그대로 보내는 http.request를 쓴다. */
function get(port, requestPath) {
  return new Promise((resolve, reject) => {
    http
      .get({ host: '127.0.0.1', port, path: requestPath }, async (response) => {
        const chunks = await response.toArray();
        resolve({
          status: response.statusCode,
          type: response.headers['content-type'],
          body: Buffer.concat(chunks).toString(),
        });
      })
      .on('error', reject);
  });
}

test('/sub/path/ 아래에서 dist의 파일을 준다', async () => {
  const { port } = await serve('one');
  expect(await get(port, '/sub/path/')).toEqual({
    status: 200,
    type: 'text/html; charset=utf-8',
    body: '<h1>one</h1>',
  });
  expect(await get(port, '/sub/path/assets/a.js?v=1')).toEqual({
    status: 200,
    type: 'text/javascript; charset=utf-8',
    body: "'one'",
  });
});

test.each([
  '/',
  '/index.html',
  '/assets/a.js',
  '/sub/path',
  '/sub/pathological/index.html',
  '/sub/path/missing.js',
  '/sub/path/assets',
])('경로 밖이거나 없는 파일은 404: %s', async (requestPath) => {
  const { port } = await serve('one');
  expect(await get(port, requestPath)).toMatchObject({ status: 404, body: '' });
});

test.each([
  '/sub/path/../secret.txt',
  '/sub/path/../../secret.txt',
  '/sub/path/%2e%2e/secret.txt',
  '/sub/path/..%2fsecret.txt',
  '/sub/path/..%5csecret.txt',
  '/sub/path/assets/../index.html',
  '/sub/path/%',
])('`..`가 있거나 해석할 수 없는 요청은 404: %s', async (requestPath) => {
  const { port } = await serve('one');
  expect(await get(port, requestPath)).toMatchObject({ status: 404, body: '' });
});

test('여러 서버를 따로 띄우고 하나만 닫을 수 있다', async () => {
  const [one, two] = [await serve('one'), await serve('two')];
  expect(one.port).not.toBe(two.port);
  expect((await get(one.port, '/sub/path/')).body).toBe('<h1>one</h1>');
  expect((await get(two.port, '/sub/path/')).body).toBe('<h1>two</h1>');

  await writeFile(path.join(one.root, 'index.html'), '<h1>changed</h1>');
  expect((await get(one.port, '/sub/path/')).body).toBe('<h1>changed</h1>');
  expect((await get(two.port, '/sub/path/')).body).toBe('<h1>two</h1>');

  await one.close();
  await expect(get(one.port, '/sub/path/')).rejects.toThrow();
  expect((await get(two.port, '/sub/path/')).status).toBe(200);
});
