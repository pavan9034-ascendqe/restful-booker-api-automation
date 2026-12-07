export interface ApiLogEntry {
  timestamp: string;
  method: string;
  url: string;
  requestHeaders?: Record<string, string>;
  requestBody?: unknown;
  status: number;
  durationMs: number;
  responseBody: unknown;
}

/**
 * Collects every request/response made during one test. The fixture attaches the log to the HTML
 * report, so a failed test shows the whole API conversation.
 */
export class ApiLogger {
  private readonly entries: ApiLogEntry[] = [];

  add(entry: ApiLogEntry): void {
    this.entries.push(entry);
    if (process.env.API_DEBUG === 'true') {
      console.log(`[api] ${entry.method} ${entry.url} -> ${entry.status} (${entry.durationMs} ms)`);
    }
  }

  all(): readonly ApiLogEntry[] {
    return this.entries;
  }

  /** Masks secrets (tokens, Basic credentials, passwords) so they never land in reports in clear text. */
  toJSON(): string {
    const mask = (v: string) => (v.length > 6 ? `${v.slice(0, 6)}***` : '***');
    return JSON.stringify(
      this.entries,
      (key, value) => {
        if (typeof value !== 'string') return value;
        const k = key.toLowerCase();
        if (k === 'authorization') return mask(value);
        if (k === 'cookie') return value.replace(/token=([^;]+)/, (_m, t: string) => `token=${mask(t)}`);
        if (k === 'password' || k === 'token') return mask(value);
        return value;
      },
      2,
    );
  }
}
