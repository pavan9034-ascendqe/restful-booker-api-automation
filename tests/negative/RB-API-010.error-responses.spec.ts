import { test, expect } from '../../src/fixtures';
import { verify } from '../../src/assertions/ApiAssert';
import { BookingBuilder } from '../../src/builders/BookingBuilder';
import { CONTENT_TYPE, HTTP, MEDIA, STATUS_TEXT, TAG } from '../../src/constants';
import { uniqueFamily } from '../../src/utils/random';

/**
 * RB-API-010 - Error responses: unknown routes and ids, unsupported methods, malformed bodies and
 * bad filters all answer the right status with a plain-text body that leaks nothing.
 * Requirement: RB-REQ-ERR-01
 */
test.describe('RB-API-010 Error responses', () => {
  test(`RB-API-010 Unknown routes, ids, methods and malformed input answer clean plain-text errors ${TAG.NEGATIVE} ${TAG.REGRESSION}`, async ({
    api, bookings,
  }) => {
    const family = uniqueFamily('Errors');
    const booking = new BookingBuilder().withFirstname('Ruth').forFamily(family).build();
    let id = 0;
    const errors: { status: number; text: string; type: string }[] = [];
    const keep = <T extends { status: number; text: string; headers: Record<string, string> }>(r: T) => {
      errors.push({ status: r.status, text: r.text, type: r.headers['content-type'] ?? '' });
      return r;
    };

    await test.step('Create one booking to use as a known-good id', async () => {
      id = await bookings.create(booking);
    });

    await test.step('An unknown path (GET /bookings) answers 404 Not Found', async () => {
      verify(keep(await api.health.call('GET', '/bookings'))).isError(HTTP.NOT_FOUND);
    });

    await test.step('GET /booking/abc answers 404', async () => {
      verify(keep(await api.bookings.get('abc'))).isError(HTTP.NOT_FOUND);
    });

    await test.step('GET /booking/0 answers 404', async () => {
      verify(keep(await api.bookings.get(0))).isError(HTTP.NOT_FOUND);
    });

    await test.step('GET /booking/-1 answers 404', async () => {
      verify(keep(await api.bookings.get(-1))).isError(HTTP.NOT_FOUND);
    });

    await test.step('GET /booking/999999999 (never created) answers 404', async () => {
      verify(keep(await api.bookings.get(999_999_999))).isError(HTTP.NOT_FOUND);
    });

    await test.step('A 300-character id answers 404', async () => {
      verify(keep(await api.bookings.get('x'.repeat(300)))).isError(HTTP.NOT_FOUND);
    });

    await test.step('POST /booking/{id} is not a route: 404', async () => {
      verify(keep(await api.health.call('POST', `/booking/${id}`, { body: { json: booking } }))).isError(HTTP.NOT_FOUND);
    });

    await test.step('GET /auth is not a route: 404', async () => {
      verify(keep(await api.health.call('GET', '/auth'))).isError(HTTP.NOT_FOUND);
    });

    await test.step('POST /ping is not a route: 404', async () => {
      verify(keep(await api.health.call('POST', '/ping'))).isError(HTTP.NOT_FOUND);
    });

    await test.step('PUT /booking without an id is not a route: 404', async () => {
      verify(keep(await api.health.call('PUT', '/booking', { body: { json: booking } }))).isError(HTTP.NOT_FOUND);
    });

    await test.step('POST /booking with malformed JSON answers 400 Bad Request', async () => {
      verify(keep(await bookings.createRaw(undefined, { raw: { body: '{"firstname": }', contentType: MEDIA.JSON } }))).isError(HTTP.BAD_REQUEST);
    });

    await test.step('POST /auth with malformed JSON answers 400 Bad Request', async () => {
      verify(keep(await api.auth.createTokenRaw('{"username": "admin",'))).isError(HTTP.BAD_REQUEST);
    });

    await test.step('POST /booking with a plain-text body (Content-Type text/plain) answers 500', async () => {
      verify(keep(await bookings.createRaw(undefined, { raw: { body: 'firstname=Ruth', contentType: MEDIA.TEXT } }))).isError(HTTP.SERVER_ERROR);
    });

    await test.step('An invalid checkout date in the search answers 500', async () => {
      verify(keep(await api.bookings.list({ lastname: family, checkout: '2031-99-99' }))).isError(HTTP.SERVER_ERROR);
    });

    await test.step('The same filter given twice (lastname=a&lastname=b) answers 500', async () => {
      verify(keep(await api.bookings.list({}, { rawQuery: `lastname=${family}&lastname=${family}` }))).isError(HTTP.SERVER_ERROR);
    });

    await test.step('OPTIONS /booking answers 200 with Allow: GET, HEAD, POST', async () => {
      const res = await api.health.call('OPTIONS', '/booking');
      verify(res).hasStatus(HTTP.OK).hasHeader('allow', /^GET, HEAD, POST$/);
    });

    await test.step('HEAD /booking/{id} answers 200 with a JSON Content-Type and no body', async () => {
      const res = await api.bookings.head(id);
      verify(res).hasStatus(HTTP.OK).hasContentType(CONTENT_TYPE.JSON);
      expect(res.text).toBe('');
    });

    await test.step('The known-good booking is untouched by all the failed requests', async () => {
      await bookings.expectBooking(id, booking);
    });

    await test.step('Every error above was text/plain; charset=utf-8 holding only the status text', async () => {
      expect(errors.length).toBeGreaterThanOrEqual(14);
      for (const e of errors) {
        expect(e.type).toMatch(CONTENT_TYPE.TEXT);
        expect(e.text).toBe(STATUS_TEXT[e.status as keyof typeof STATUS_TEXT]);
      }
    });

    await test.step('No error body leaks internals (no stack trace, file path or framework name)', async () => {
      for (const e of errors) expect(e.text).not.toMatch(/at |\.js|Error:|express|node_modules/i);
    });
  });
});
