// Commons에서 1909년 판본 원본 78장을 받아 assets/cards-original/에 두고 cards-manifest.json에 기록한다.
// 사용법: node scripts/images/fetch.mjs   (78장에 7~20분 걸림. 네트워크를 쓰므로 게이트에 넣지 않는다)
//   받은 파일의 sha1이 Commons 값과 같아야 저장한다. 이미 맞는 파일은 건너뛰므로 중단 뒤에 이어받을 수 있다.
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  CARDS,
  commonsTitle,
  descriptionUrl,
  digest,
  isLicensed,
  originalPath,
  readIfPresent,
  readManifest,
  ROOT,
  writeAtomic,
  writeManifest,
} from './rules.mjs';

const API = 'https://commons.wikimedia.org/w/api.php';
const FILE_HOST = 'https://upload.wikimedia.org/';
const HEADERS = { 'User-Agent': 'tarot-asset-fetch/1.0 (one-time 78-file download)' };
/** 2초 간격에서는 곧바로 429가 났고, 이 간격에서는 74장 뒤에 한 번 났다(Retry-After 600초). */
const INTERVAL_MS = 5_500;
const TIMEOUT_MS = 120_000;
const MAX_RETRIES = 5;
const BACKOFF_MS = { first: 30_000, max: 300_000 };
const TITLES_PER_QUERY = 50;

let lastRequestEndedAt = -Infinity;

/** 한 번에 하나씩, 앞 요청이 끝난 뒤 간격을 두고 요청한다. 429와 5xx, 끊긴 연결만 다시 시도한다. */
async function request(url) {
  for (let attempt = 0; ; attempt += 1) {
    await sleep(Math.max(0, lastRequestEndedAt + INTERVAL_MS - performance.now()));
    const { body, problem, retryable, retryAfter } = await requestOnce(url);
    lastRequestEndedAt = performance.now();
    if (body) return body;
    if (!retryable || attempt === MAX_RETRIES) throw new Error(`${problem}: ${url}`);
    const wait =
      retryAfterMs(retryAfter) ?? Math.min(BACKOFF_MS.first * 2 ** attempt, BACKOFF_MS.max);
    console.log(`${problem}. ${Math.round(wait / 1000)}초 뒤 다시 시도 (${attempt + 1}/${MAX_RETRIES})`);
    await sleep(wait);
  }
}

async function requestOnce(url) {
  try {
    const response = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (response.ok) return { body: Buffer.from(await response.arrayBuffer()) };
    await response.body?.cancel();
    return {
      problem: `HTTP ${response.status}`,
      retryable: response.status === 429 || response.status >= 500,
      retryAfter: response.headers.get('retry-after'),
    };
  } catch (error) {
    return { problem: error.message, retryable: true };
  }
}

/** Retry-After는 초 또는 날짜로 온다. 없거나 읽을 수 없으면 undefined */
function retryAfterMs(value) {
  if (!value) return undefined;
  const wait = /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - Date.now();
  return Number.isNaN(wait) ? undefined : Math.max(0, wait);
}

const ENTITIES = { amp: '&', quot: '"', lt: '<', gt: '>', nbsp: ' ', '#39': "'", '#039': "'" };
const plainText = (html) =>
  html
    .replace(/<[^>]*>/g, '')
    .replace(/&(#?\w+);/g, (entity, name) => ENTITIES[name] ?? entity)
    .trim();

function toEntry(cardId, { title, imageinfo }) {
  if (!imageinfo) throw new Error(`Commons에 없는 파일: ${title}`);
  const [{ url, sha1, width, height, extmetadata }] = imageinfo;
  const field = (name) => plainText(extmetadata[name]?.value ?? '');
  const originalUrl = new URL(url);
  for (const name of [...originalUrl.searchParams.keys()]) {
    if (name.startsWith('utm_')) originalUrl.searchParams.delete(name);
  }
  if (!originalUrl.href.startsWith(FILE_HOST)) throw new Error(`낯선 주소: ${originalUrl.href}`);
  return {
    cardId,
    commonsTitle: title,
    descriptionUrl: descriptionUrl(title),
    originalUrl: originalUrl.href,
    sha1,
    license: field('LicenseShortName'),
    licenseCode: field('License'),
    artist: field('Artist'),
    dateOriginal: field('DateTimeOriginal'),
    description: field('ImageDescription'),
    credit: field('Credit'),
    width,
    height,
  };
}

/** 카드들의 Commons 기록. 라이선스 조건이 하나라도 다르면 그림을 받기 전에 멈춘다. */
async function queryCommons(cards) {
  const entries = [];
  for (let start = 0; start < cards.length; start += TITLES_PER_QUERY) {
    const group = cards.slice(start, start + TITLES_PER_QUERY);
    const query = new URLSearchParams({
      action: 'query',
      prop: 'imageinfo',
      iiprop: 'url|size|sha1|extmetadata',
      iiextmetadatafilter:
        'LicenseShortName|License|Artist|DateTimeOriginal|ImageDescription|Credit',
      titles: group.map(commonsTitle).join('|'),
      format: 'json',
      formatversion: '2',
    });
    const { pages } = JSON.parse(await request(`${API}?${query}`)).query;
    const byTitle = new Map(pages.map((page) => [page.title, page]));
    entries.push(
      ...group.map((card) => {
        const title = commonsTitle(card);
        return toEntry(card.id, byTitle.get(title) ?? { title });
      }),
    );
  }
  const refused = entries.filter((entry) => !isLicensed(entry)).map(({ cardId }) => cardId);
  if (refused.length > 0) throw new Error(`라이선스 조건이 다른 파일: ${refused.join(', ')}`);
  return entries;
}

const manifest = new Map(readManifest().map((entry) => [entry.cardId, entry]));
const hasOriginal = ({ cardId, sha1 }) => {
  const data = readIfPresent(path.join(ROOT, originalPath(cardId)));
  return data !== null && digest('sha1', data) === sha1;
};

const missing = CARDS.filter(({ id }) => !manifest.has(id) || !hasOriginal(manifest.get(id)));
let downloaded = 0;
for (const entry of await queryCommons(missing)) {
  if (!hasOriginal(entry)) {
    const data = await request(entry.originalUrl);
    if (digest('sha1', data) !== entry.sha1) throw new Error(`sha1이 다름: ${entry.cardId}`);
    writeAtomic(path.join(ROOT, originalPath(entry.cardId)), data);
    downloaded += 1;
    console.log(`${entry.cardId} ${data.length}바이트`);
  }
  // 변환 기록은 남겨 둔다. 원본이 바뀌었으면 build.mjs가 outputSource로 알아챈다.
  const { outputSource, outputSha256 } = manifest.get(entry.cardId) ?? {};
  manifest.set(entry.cardId, { ...entry, outputSource, outputSha256 });
  writeManifest([...manifest.values()]);
}
console.log(`내려받기 ${downloaded}건, 건너뜀 ${CARDS.length - downloaded}건`);
