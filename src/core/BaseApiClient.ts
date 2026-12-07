import type { APIRequestContext } from '@playwright/test';
import { env } from '../../config/environments';
import type { AuthStrategy } from '../auth/AuthStrategy';
import { MEDIA } from '../constants';
import type { ApiLogger } from './ApiLogger';
import type { ApiResponse } from './ApiResponse';

export type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS';
export type Query = Record<string, string | number>;

/** A request body: a JSON value, or raw text sent with an explicit Content-Type (XML, form, malformed JSON...). */
export type Body = { json: unknown } | { raw: string; contentType: string };

export interface RequestOptions {
  auth?: AuthStrategy;
  query?: Query;
  /** Raw query string appended as-is (e.g. a repeated parameter "lastname=a&lastname=b"). */
  rawQuery?: string;
  body?: Body;
  /** Accept header. Default application/json. */
  accept?: string;
  headers?: Record<string, string>;
}

const GATEWAY_ERRORS = new Set([502, 503, 504]);

/**
 * The single place where HTTP happens. Endpoint clients extend it, so headers, auth, timing,
 * parsing, gateway retries and logging are written once.
 */
export abstract class BaseApiClient {
  constructor(
    protected readonly request: APIRequestContext,
    protected readonly logger: ApiLogger,
  ) {}

  protected async send<T>(method: Method, path: string, opts: RequestOptions = {}): Promise<ApiResponse<T>> {
    const headers: Record<string, string> = { Accept: opts.accept ?? MEDIA.JSON, ...opts.auth?.headers(), ...opts.headers };
    let data: string | undefined;
    if (opts.body && 'json' in opts.body) {
      headers['Content-Type'] = MEDIA.JSON;
      data = JSON.stringify(opts.body.json);
    } else if (opts.body) {
      headers['Content-Type'] = opts.body.contentType;
      data = opts.body.raw;
    }
    const url = opts.rawQuery ? `${path}?${opts.rawQuery}` : path;

    // Heroku's router answers 502/503/504 while the dyno restarts: the app never saw the request, so retry.
    let attempt = 0;
    let started = Date.now();
    let res = await this.request.fetch(url, { method, headers, params: opts.query, data, timeout: env.requestTimeoutMs, maxRedirects: 0 });
    while (GATEWAY_ERRORS.has(res.status()) && attempt < env.maxGatewayRetries) {
      attempt++;
      console.warn(`[api] ${res.status()} on ${method} ${url}: retry ${attempt}/${env.maxGatewayRetries} in ${2 * attempt}s`);
      await new Promise((r) => setTimeout(r, 2000 * attempt));
      started = Date.now();
      res = await this.request.fetch(url, { method, headers, params: opts.query, data, timeout: env.requestTimeoutMs, maxRedirects: 0 });
    }
    const durationMs = Date.now() - started;

    const text = method === 'HEAD' ? '' : await res.text();
    let body: unknown = text;
    if ((res.headers()['content-type'] ?? '').startsWith(MEDIA.JSON)) {
      try {
        body = JSON.parse(text);
      } catch {
        /* keep raw text */
      }
    }

    this.logger.add({
      timestamp: new Date(started).toISOString(),
      method,
      url: res.url(),
      requestHeaders: headers,
      requestBody: opts.body && 'json' in opts.body ? opts.body.json : data,
      status: res.status(),
      durationMs,
      responseBody: body,
    });

    return { status: res.status(), body: body as T, text, headers: res.headers(), durationMs, url: res.url(), method };
  }
}
