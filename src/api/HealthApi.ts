import { ENDPOINT } from '../constants';
import { BaseApiClient, type Method, type RequestOptions } from '../core/BaseApiClient';

/** GET /ping, plus a generic call used by negative tests for unknown routes and unsupported methods. */
export class HealthApi extends BaseApiClient {
  ping() {
    return this.send<string>('GET', ENDPOINT.PING);
  }

  /** Any method on any path (unknown routes, OPTIONS, wrong methods). */
  call(method: Method, path: string, opts: RequestOptions = {}) {
    return this.send<unknown>(method, path, opts);
  }
}
