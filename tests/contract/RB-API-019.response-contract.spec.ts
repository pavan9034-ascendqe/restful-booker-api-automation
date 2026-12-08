import { test, expect } from '../../src/fixtures';
import { env } from '../../config/environments';
import { knownDefect, verify } from '../../src/assertions/ApiAssert';
import { Auth, type AuthStrategy } from '../../src/auth/AuthStrategy';
import { BookingBuilder } from '../../src/builders/BookingBuilder';
import { CONTENT_TYPE, DEFECT, HTTP, MEDIA, TAG } from '../../src/constants';
import type { ApiResponse } from '../../src/core/ApiResponse';
import {
  badCredentialsSchema,
  bookingIdsSchema,
  bookingSchema,
  createdBookingSchema,
  tokenSchema,
} from '../../src/schemas';
import { parseXml } from '../../src/utils/serializers';
import { uniqueFamily } from '../../src/utils/random';

/**
 * RB-API-019 - Verify the status, response media type, body contract, and latency/header contract
 * for each documented response used by this endpoint matrix.
 * Requirement: RB-REQ-CTR-01
 */
test.describe('RB-API-019 API response contract', () => {
  test(`RB-API-019 Every endpoint honours its response contract ${TAG.CONTRACT} ${TAG.REGRESSION}`, async ({
    api, bookings,
  }) => {
    const family = uniqueFamily('Search');
    const original = new BookingBuilder()
      .withFirstname('Cora')
      .forFamily(family)
      .withPrice(333)
      .withDeposit(true)
      .withDates('2033-03-01', '2033-03-03')
      .withNeeds('Breakfast')
      .build();
    const responses: ApiResponse<unknown>[] = [];
    const capture = <T>(response: ApiResponse<T>): ApiResponse<T> => {
      responses.push(response as ApiResponse<unknown>);
      return response;
    };
    let auth: AuthStrategy;
    let bookingId = 0;

    await test.step('GET /ping returns 201 and the exact plain-text health response', async () => {
      const response = capture(await api.health.ping());
      verify(response).isError(HTTP.CREATED);
      expect(response.text).toBe('Created');
    });

    await test.step('POST /auth with valid credentials returns the strict Token schema', async () => {
      const response = capture(await api.auth.createToken({ username: env.adminUsername, password: env.adminPassword }));
      verify(response).hasStatus(HTTP.OK).isJson().matchesSchema(tokenSchema);
      expect(Object.keys(response.body).sort()).toEqual(['token']);
      expect(response.body.token).toMatch(/^[0-9a-f]{15}$/);
      auth = Auth.cookie(response.body.token);
    });

    await test.step('POST /auth with invalid credentials returns the exact BadCredentials response', async () => {
      const response = capture(await api.auth.createToken({ username: 'admin', password: 'x' }));
      verify(response).hasStatus(HTTP.OK).isJson().matchesSchema(badCredentialsSchema)
        .bodyEquals({ reason: 'Bad credentials' });
      expect(Object.keys(response.body).sort()).toEqual(['reason']);
    });

    await test.step('POST /booking creates the requested booking with 200 and exactly bookingid and booking', async () => {
      const response = capture(await api.bookings.create(original));
      verify(response).hasStatus(HTTP.OK).isJson().matchesSchema(createdBookingSchema);
      expect(Object.keys(response.body).sort()).toEqual(['booking', 'bookingid']);
      expect(response.body.booking).toEqual(original);
      bookingId = response.body.bookingid;
      bookings.track(bookingId);
      expect(Number.isInteger(bookingId) && bookingId >= 1).toBe(true);
    });

    await test.step('The created booking has exactly the six allowed keys and exact bookingdates keys', async () => {
      const response = capture(await api.bookings.get(bookingId));
      verify(response).hasStatus(HTTP.OK).isJson().matchesSchema(bookingSchema);
      expect(Object.keys(response.body).sort()).toEqual([
        'additionalneeds', 'bookingdates', 'depositpaid', 'firstname', 'lastname', 'totalprice',
      ]);
      expect(Object.keys(response.body.bookingdates).sort()).toEqual(['checkin', 'checkout']);
      expect(response.body).toEqual(original);
    });

    await test.step('bookingid is an integer greater than or equal to one', async () => {
      expect(Number.isInteger(bookingId)).toBe(true);
      expect(bookingId).toBeGreaterThanOrEqual(1);
    });

    await test.step('totalprice is an integer and depositpaid is a boolean', async () => {
      const response = capture(await api.bookings.get(bookingId));
      verify(response).hasStatus(HTTP.OK).isJson().matchesSchema(bookingSchema);
      expect(Number.isInteger(response.body.totalprice)).toBe(true);
      expect(typeof response.body.depositpaid).toBe('boolean');
    });

    await test.step('checkin and checkout use YYYY-MM-DD text values', async () => {
      const response = capture(await api.bookings.get(bookingId));
      verify(response).hasStatus(HTTP.OK).isJson().matchesSchema(bookingSchema);
      expect(response.body.bookingdates.checkin).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(response.body.bookingdates.checkout).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });

    await test.step('GET /booking/{id} returns a Booking with no bookingid field', async () => {
      const response = capture(await api.bookings.get(bookingId));
      verify(response).hasStatus(HTTP.OK).isJson().matchesSchema(bookingSchema);
      expect(Object.keys(response.body)).not.toContain('bookingid');
      expect(response.body).toEqual(original);
    });

    await test.step('GET /booking filtered by the unique lastname returns exactly this booking id', async () => {
      const response = capture(await api.bookings.list({ lastname: family }));
      verify(response).hasStatus(HTTP.OK).isJson().matchesSchema(bookingIdsSchema);
      expect(response.body).toEqual([{ bookingid: bookingId }]);
    });

    await test.step('PUT /booking/{id} updates totalprice to 340 and returns a Booking schema', async () => {
      const updated = { ...original, totalprice: 340 };
      const response = capture(await api.bookings.update(bookingId, updated, auth));
      verify(response).hasStatus(HTTP.OK).isJson().matchesSchema(bookingSchema).bodyEquals(updated);
    });

    await test.step('PATCH /booking/{id} updates totalprice to 350 and returns a Booking schema', async () => {
      const updated = { ...original, totalprice: 350 };
      const response = capture(await api.bookings.partialUpdate(bookingId, { totalprice: 350 }, auth));
      verify(response).hasStatus(HTTP.OK).isJson().matchesSchema(bookingSchema).bodyEquals(updated);
    });

    await test.step('Accept: application/xml returns 200 with an XML document rooted at booking', async () => {
      const response = capture(await api.bookings.get(bookingId, { accept: MEDIA.XML }));
      verify(response).hasStatus(HTTP.OK).hasContentType(CONTENT_TYPE.XML_AS_HTML);
      const xml = parseXml<Record<string, unknown>>(response.text);
      expect(Object.keys(xml)).toEqual(['booking']);
      expect(response.text).toMatch(/^<\?xml version='1\.0'\?>\s*<booking>/);
      knownDefect(DEFECT.XML_CONTENT_TYPE);
    });

    await test.step('DELETE without authentication returns exact 403 Forbidden text', async () => {
      const response = capture(await api.bookings.remove(bookingId, Auth.none()));
      verify(response).isError(HTTP.FORBIDDEN);
    });

    await test.step('PUT {} with the token returns exact 400 Bad Request text', async () => {
      const response = capture(await api.bookings.update(bookingId, {}, auth));
      verify(response).isError(HTTP.BAD_REQUEST);
    });

    await test.step('GET with Accept: text/plain returns exact 418 I\'m a Teapot text', async () => {
      const response = capture(await api.bookings.get(bookingId, { accept: MEDIA.TEXT }));
      verify(response).isError(HTTP.TEAPOT);
    });

    await test.step('POST /booking {} returns exact 500 Internal Server Error text', async () => {
      const response = capture(await api.bookings.create({}));
      verify(response).isError(HTTP.SERVER_ERROR);
    });

    await test.step('Authenticated DELETE returns exact 201 Created text', async () => {
      const response = capture(await api.bookings.remove(bookingId, auth));
      verify(response).isError(HTTP.CREATED);
    });

    await test.step('GET of the deleted booking returns exact 404 Not Found text', async () => {
      const response = capture(await api.bookings.get(bookingId));
      verify(response).isError(HTTP.NOT_FOUND);
    });

    await test.step('Deleting the already-deleted booking returns exact 405 Method Not Allowed text', async () => {
      const response = capture(await api.bookings.remove(bookingId, auth));
      verify(response).isError(HTTP.METHOD_NOT_ALLOWED);
    });

    await test.step('Every captured response has Content-Type and is measured against the warning-only 8-second SLA', async () => {
      for (const response of responses) {
        verify(response).hasHeader('content-type').respondsWithinSla(8000);
      }
    });
  });
});
