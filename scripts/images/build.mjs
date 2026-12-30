// 원본을 배포용 560×960 AVIF로 바꾸고, 출처 문서와 카드 뒷면을 public/에 둔다.
// 사용법: node scripts/images/build.mjs   (78장에 몇 분 걸림)
//   원본의 sha1과 변환 설정이 같고 변환본이 그대로면 건너뛴다. 자르는 방법을 고쳤으면 public/cards/를 지우고 실행한다.
import path from 'node:path';
import sharp from 'sharp';
import {
  ATTRIBUTION,
  CARD_BACK,
  CARDS,
  digest,
  originalPath,
  OUTPUT,
  outputPath,
  outputSource,
  readIfPresent,
  readManifest,
  ROOT,
  writeAtomic,
  writeManifest,
} from './rules.mjs';

/** 위아래를 똑같이 자르면 맨 위의 숫자가 잘리는 카드. 넘치는 높이를 아래에서만 자른다. */
const KEEP_TOP = ['major-12'];

/**
 * 원본에서 남길 영역. 각 변을 `trim`만큼 자르고, 그래도 스캐너 바탕이 남은 변은 사라질 때까지 더 자른다.
 * 카드가 스캔 안에서 조금씩 기울거나 치우쳐 있어 고정값만으로는 78장 가운데 여러 장에 흰 선이 남는다.
 */
function cardArea(data, { width, height, channels }) {
  // 스캐너 바탕은 흰색이나 옅은 회색이다. 카드 종이는 누렇게 바래 파랑이 훨씬 낮다.
  const isScanner = (x, y) => {
    const index = (y * width + x) * channels;
    const [red, green, blue] = data.subarray(index, index + 3);
    return Math.min(red, green, blue) > 200 && Math.abs(red - blue) < 14;
  };
  // 둥근 모서리의 바탕은 화면에서 가려지므로 모서리 사이만 본다.
  const between = (length, radius) => {
    const corner = Math.round(length * (OUTPUT.trim + radius));
    return Array.from({ length: length - 2 * corner }, (_, index) => corner + index);
  };
  const [columns, rows] = [between(width, 0.065), between(height, 0.038)];
  const inset = (length, showsScanner) => {
    const start = Math.round(length * OUTPUT.trim);
    let clean = start;
    while (showsScanner(clean)) clean += 1;
    return clean === start ? start : clean + 2; // 경계의 번진 픽셀까지
  };
  const onColumn = (x) => rows.filter((y) => isScanner(x, y)).length > 2;
  const onRow = (y) => columns.filter((x) => isScanner(x, y)).length > 2;
  const left = inset(width, onColumn);
  const right = inset(width, (offset) => onColumn(width - 1 - offset));
  const top = inset(height, onRow);
  const bottom = inset(height, (offset) => onRow(height - 1 - offset));
  return { left, top, width: width - left - right, height: height - top - bottom };
}

/** sharp는 따로 시키지 않으면 메타데이터를 남기지 않는다. */
async function convert(cardId, original) {
  const { data, info } = await sharp(original).raw().toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  return sharp(data, { raw: { width, height, channels } })
    .extract(cardArea(data, info))
    .resize(OUTPUT.width, OUTPUT.height, {
      fit: 'cover',
      position: KEEP_TOP.includes(cardId) ? 'top' : 'centre',
    })
    .avif({ quality: OUTPUT.quality, effort: OUTPUT.effort })
    .toBuffer();
}

function writeIfChanged(file, data) {
  const target = path.join(ROOT, file);
  if (readIfPresent(target)?.equals(Buffer.from(data))) return;
  writeAtomic(target, data);
  console.log(file);
}

const attribution = (entries) => `카드 그림 출처

작품: 라이더-웨이트-스미스 타로(Rider-Waite-Smith Tarot), 1909년 "Roses & Lilies" 판본
그림: Pamela Colman Smith (1878-1951)
발행: 1909
스캔: Saskia Jansen (개인 소장본)
제공: Wikimedia Commons
이용 조건: 퍼블릭 도메인(Public domain, PD-old-70-expired)

바꾼 점: 스캔 가장자리를 잘라 내고 ${OUTPUT.width}×${OUTPUT.height} 크기의 AVIF 형식으로 바꿨습니다.
카드 뒷면(card-back.svg)은 이 앱을 위해 새로 그린 그림이며 1909년 판본의 뒷면이 아닙니다.

파일별 주소
${entries.map(({ cardId, descriptionUrl }) => `${cardId}  ${descriptionUrl}`).join('\n')}
`;

const manifest = readManifest();
if (manifest.length !== CARDS.length) throw new Error('원본이 모자랍니다. fetch.mjs를 먼저 실행하세요.');

let converted = 0;
for (const entry of manifest) {
  const { cardId, sha1 } = entry;
  const target = path.join(ROOT, outputPath(cardId));
  const current = readIfPresent(target);
  if (
    current &&
    entry.outputSource === outputSource(sha1) &&
    entry.outputSha256 === digest('sha256', current)
  ) {
    continue;
  }
  const original = readIfPresent(path.join(ROOT, originalPath(cardId)));
  if (!original || digest('sha1', original) !== sha1) throw new Error(`원본이 다름: ${cardId}`);
  const output = await convert(cardId, original);
  writeAtomic(target, output);
  Object.assign(entry, { outputSource: outputSource(sha1), outputSha256: digest('sha256', output) });
  writeManifest(manifest);
  converted += 1;
  console.log(`${cardId} ${output.length}바이트`);
}
writeIfChanged(ATTRIBUTION, attribution(manifest));
writeIfChanged(CARD_BACK.output, readIfPresent(path.join(ROOT, CARD_BACK.source)));
console.log(`변환 ${converted}건, 건너뜀 ${manifest.length - converted}건`);
