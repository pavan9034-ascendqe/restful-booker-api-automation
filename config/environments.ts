import 'dotenv/config';

/**
 * Live Restful Booker environment (https://restful-booker.herokuapp.com).
 * Every value can be overridden in .env (see .env.example).
 */
export const env = {
  name: 'live',
  baseURL: process.env.BASE_URL ?? 'https://restful-booker.herokuapp.com',

  /** The public demo credentials published in the Restful Booker API docs. */
  adminUsername: process.env.ADMIN_USERNAME ?? 'admin',
  adminPassword: process.env.ADMIN_PASSWORD ?? 'password123',

  /**
   * Response-time target per request (ms). The live server is shared and hosted on Heroku, so by
   * default a slow response is reported as a warning annotation instead of failing the test.
   */
  responseTimeSlaMs: Number(process.env.RESPONSE_TIME_SLA_MS ?? 8000),
  /** Set STRICT_SLA=true to make a slow response fail the test. */
  strictSla: process.env.STRICT_SLA === 'true',

  /** Max time for a single HTTP request (ms). The first request can wake a sleeping dyno. */
  requestTimeoutMs: Number(process.env.REQUEST_TIMEOUT_MS ?? 60_000),
  /** Max time for one whole test case (ms). */
  testTimeoutMs: Number(process.env.TEST_TIMEOUT_MS ?? 300_000),
  /** Test files run one at a time by default: the live server is shared with other testers. */
  workers: Number(process.env.WORKERS ?? 1),
  /**
   * Heroku's router answers 502/503/504 when the dyno is restarting or overloaded; such a request
   * never reached the application, so it is retried this many times (with a short back-off).
   */
  maxGatewayRetries: Number(process.env.MAX_GATEWAY_RETRIES ?? 2),
} as const;
