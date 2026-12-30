export interface RandomSource {
  /** 0 이상 max 미만의 정수를 고르게 돌려준다. max는 1부터 2^32까지의 정수 */
  nextInt(max: number): number;
}

const UINT32_RANGE = 2 ** 32;

/** nextUint32는 0 이상 2^32 미만의 정수를 고르게 돌려주는 원천 */
export function createRandomSource(nextUint32: () => number): RandomSource {
  return {
    nextInt(max) {
      // 나머지만 쓰면 작은 수가 조금 더 자주 나온다. max의 배수로 채우지 못한 끝부분의 값은 버리고 다시 뽑는다.
      const limit = UINT32_RANGE - (UINT32_RANGE % max);
      let value = nextUint32();
      while (value >= limit) value = nextUint32();
      return value % max;
    },
  };
}

export const cryptoRandom = createRandomSource(
  () => crypto.getRandomValues(new Uint32Array(1))[0]!,
);

/** 128비트 난수를 16진수 32자로 적은 id. crypto.randomUUID는 HTTPS나 localhost가 아니면 없어서 쓰지 않는다. */
export function newId(random: RandomSource): string {
  return Array.from({ length: 4 }, () =>
    random.nextInt(UINT32_RANGE).toString(16).padStart(8, '0'),
  ).join('');
}
