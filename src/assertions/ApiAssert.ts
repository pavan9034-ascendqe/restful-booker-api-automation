import { expect, test } from '@playwright/test';
import { env } from '../../config/environments';
import { CONTENT_TYPE, STATUS_TEXT } from '../constants';
import type { ApiResponse } from '../core/ApiResponse';
import { validateSchema } from './schemaValidator';

/**
 * Fluent, reusable response assertions. Every failure message includes the request and the
 * response, so a red test explains itself.
 *
 *   verify(res).hasStatus(200).isJson().matchesSchema(bookingSchema).respondsWithinSla();
 *   verify(res).isError(404);   // status 404, text/plain, body exactly "Not Found"
 */
export class ApiAssert<T> {
  constructor(private readonly res: ApiResponse<T>) {}

  private context(): string {
    return `${this.res.method} ${this.res.url} -> ${this.res.status}\nBody: ${this.res.text.slice(0, 500)}`;
  }

  hasStatus(expected: number): this {
    expect(this.res.status, `Unexpected status\n${this.context()}`).toBe(expected);
    return this;
  }

  /**
   * Restful Booker errors (and DELETE's success) are plain text holding only the status text,
   * e.g. 404 -> "Not Found". Checks status, Content-Type text/plain and the exact body.
   */
  isError(status: keyof typeof STATUS_TEXT): this {
    this.hasStatus(status);
    this.hasContentType(CONTENT_TYPE.TEXT);
    expect(this.res.text, `Unexpected body\n${this.context()}`).toBe(STATUS_TEXT[status]);
    return this;
  }

  hasContentType(pattern: RegExp): this {
    expect(this.res.headers['content-type'] ?? '', `Unexpected Content-Type\n${this.context()}`).toMatch(pattern);
    return this;
  }

  isJson(): this {
    return this.hasContentType(CONTENT_TYPE.JSON);
  }

  matchesSchema(schema: object): this {
    const { valid, errors } = validateSchema(this.res.body, schema);
    expect(valid, `Schema validation failed:\n${errors}\n${this.context()}`).toBe(true);
    return this;
  }

  bodyEquals(expected: unknown): this {
    expect(this.res.body as unknown, this.context()).toEqual(expected);
    return this;
  }

  bodyMatches(partial: Record<string, unknown>): this {
    expect(this.res.body as object, this.context()).toMatchObject(partial);
    return this;
  }

  textEquals(expected: string): this {
    expect(this.res.text, this.context()).toBe(expected);
    return this;
  }

  hasHeader(name: string, pattern?: RegExp): this {
    const value = this.res.headers[name.toLowerCase()];
    expect(value, `Missing header "${name}"\n${this.context()}`).toBeDefined();
    if (pattern) expect(value, this.context()).toMatch(pattern);
    return this;
  }

  /**
   * Response-time check. By default a slow response is recorded as an "sla-warning" annotation
   * without failing the test (live latency depends on your network). STRICT_SLA=true makes it fail.
   */
  respondsWithinSla(maxMs: number = env.responseTimeSlaMs): this {
    const msg = `Response took ${this.res.durationMs} ms (SLA ${maxMs} ms): ${this.res.method} ${this.res.url}`;
    if (env.strictSla) {
      expect(this.res.durationMs, `${msg}\n${this.context()}`).toBeLessThanOrEqual(maxMs);
    } else if (this.res.durationMs > maxMs) {
      test.info().annotations.push({ type: 'sla-warning', description: msg });
      console.warn(`[sla-warning] ${msg}`);
    }
    return this;
  }
}

export const verify = <T>(res: ApiResponse<T>) => new ApiAssert(res);

/**
 * Records that a test step asserts the current (defective) behaviour of the API.
 * The HTML report then lists every known defect still present.
 */
export function knownDefect(defect: string): void {
  const info = test.info();
  if (!info.annotations.some((a) => a.type === 'known-defect' && a.description === defect)) {
    info.annotations.push({ type: 'known-defect', description: defect });
  }
}
