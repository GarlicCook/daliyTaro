import { ContentError, loadContent } from '../content/load.ts';
import { type InterpretationProvider, ReloadRequiredError } from './types.ts';

/** 미리 써 둔 해석. 질문은 쓰지 않는다. */
export const builtin: InterpretationProvider = {
  id: 'builtin',

  async interpret({ cards }, signal) {
    const content = await loadContent(
      signal,
      cards.map(({ cardId }) => cardId),
    ).catch((error: unknown) => {
      if (error instanceof ContentError && error.recovery === 'reload') {
        throw new ReloadRequiredError(error.message, { cause: error });
      }
      throw error;
    });
    return {
      providerId: 'builtin',
      cards: cards.map(({ cardId, reversed, position }) => {
        const text = content[cardId]![reversed ? 'reversed' : 'upright'];
        return {
          cardId,
          reversed,
          position,
          positionText: position && text.positions[position],
          general: text.general,
          topics: text.topics,
        };
      }),
      summary: null,
    };
  },
};
