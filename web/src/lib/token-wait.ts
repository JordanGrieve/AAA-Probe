// Scans waiting for a bot-check token (components/useBotCheck.tsx). Each wait ends one of two
// ways, and either way leaves nothing behind: the token comes (every waiting scan gets it and
// its timer is cleared), or the time runs out (that scan goes without one and is taken off the
// list, so a later token doesn't go to it).

export interface TokenWaits {
  /** The next token, or null after `limitMs` without one. */
  wait(): Promise<string | null>;
  /** Hands `token` (null: none is coming) to every scan waiting now. */
  answer(token: string | null): void;
  /** How many scans are waiting. */
  waiting(): number;
}

export function tokenWaits(limitMs: number): TokenWaits {
  const waits = new Set<{ resolve: (token: string | null) => void; timer: ReturnType<typeof setTimeout> }>();
  return {
    wait() {
      return new Promise((resolve) => {
        const entry = {
          resolve,
          timer: setTimeout(() => {
            waits.delete(entry);
            resolve(null);
          }, limitMs),
        };
        waits.add(entry);
      });
    },
    answer(token) {
      const now = [...waits];
      waits.clear();
      for (const { resolve, timer } of now) {
        clearTimeout(timer);
        resolve(token);
      }
    },
    waiting: () => waits.size,
  };
}
