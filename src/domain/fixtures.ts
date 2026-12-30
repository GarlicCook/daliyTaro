// 테스트에서만 쓴다.
import { createRandomSource, type RandomSource } from './random.ts';

/** 고정 시드 난수(mulberry32). 같은 시드는 항상 같은 결과를 내므로 분포 시험이 우연히 실패하지 않는다. */
export function seededRandom(seed: number): RandomSource {
  let state = seed;
  return createRandomSource(() => {
    state = (state + 0x6d2b79f5) | 0;
    let bits = Math.imul(state ^ (state >>> 15), state | 1);
    bits ^= bits + Math.imul(bits ^ (bits >>> 7), bits | 61);
    return (bits ^ (bits >>> 14)) >>> 0;
  });
}
