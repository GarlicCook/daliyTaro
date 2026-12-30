import { builtin } from './builtin.ts';
import type { InterpretationProvider } from './types.ts';

const PROVIDERS: readonly InterpretationProvider[] = [builtin];

/** 새 리딩을 만들 때만 쓴다. 저장된 기록은 기록에 적힌 providerId로 연다. */
export const DEFAULT_PROVIDER_ID = 'builtin';

/** 이 버전이 모르는 id면 undefined */
export function getProvider(id: string): InterpretationProvider | undefined {
  return PROVIDERS.find((provider) => provider.id === id);
}
