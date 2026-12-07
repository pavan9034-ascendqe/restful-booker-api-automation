import { test as base, expect } from '@playwright/test';
import { RestfulBookerApi } from '../api';
import { ApiLogger } from '../core/ApiLogger';
import { AuthService } from '../services/AuthService';
import { BookingService } from '../services/BookingService';
import { ResourceTracker } from '../utils/ResourceTracker';

interface Fixtures {
  logger: ApiLogger;
  tracker: ResourceTracker;
  api: RestfulBookerApi;
  authService: AuthService;
  bookings: BookingService;
}

/**
 * Dependency graph: logger + tracker -> api -> services.
 * After each test the API log is attached to the report, then every booking the test created is deleted.
 */
export const test = base.extend<Fixtures>({
  logger: async ({}, use, testInfo) => {
    const logger = new ApiLogger();
    await use(logger);
    await testInfo.attach('api-log.json', { body: logger.toJSON(), contentType: 'application/json' });
  },

  api: async ({ request, logger }, use) => use(new RestfulBookerApi(request, logger)),

  tracker: async ({ request }, use) => {
    const tracker = new ResourceTracker();
    await use(tracker);
    // Cleanup uses a separate, silent logger so it does not clutter the test's API log.
    await tracker.cleanup(new RestfulBookerApi(request, new ApiLogger()));
  },

  authService: async ({ api }, use) => use(new AuthService(api)),
  bookings: async ({ api, tracker }, use) => use(new BookingService(api, tracker)),
});

export { expect };
