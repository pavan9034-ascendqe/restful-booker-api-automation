import type { APIRequestContext } from '@playwright/test';
import type { ApiLogger } from '../core/ApiLogger';
import { AuthApi } from './AuthApi';
import { BookingApi } from './BookingApi';
import { HealthApi } from './HealthApi';

/** Facade: one object exposing every endpoint client, sharing the request context and the logger. */
export class RestfulBookerApi {
  readonly auth: AuthApi;
  readonly bookings: BookingApi;
  readonly health: HealthApi;

  constructor(request: APIRequestContext, logger: ApiLogger) {
    this.auth = new AuthApi(request, logger);
    this.bookings = new BookingApi(request, logger);
    this.health = new HealthApi(request, logger);
  }
}

export * from './models';
