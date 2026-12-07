import { test, expect } from '../../src/fixtures';
import { verify } from '../../src/assertions/ApiAssert';
import { BookingBuilder } from '../../src/builders/BookingBuilder';
import { Auth, type AuthStrategy } from '../../src/auth/AuthStrategy';
import { HTTP, MSG, TAG } from '../../src/constants';
import { badCredentialsSchema, tokenSchema } from '../../src/schemas';
import { env } from '../../config/environments';
import type { Booking } from '../../src/api';

/**
 * RB-API-002 - Authentication and authorisation matrix: who may change or delete a booking.
 * Every rejected attempt must leave the booking untouched; every accepted mechanism must work.
 * Requirement: RB-REQ-SEC-01
 */
test.describe('RB-API-002 Authentication and authorisation', () => {
  test(`RB-API-002 Only a valid token cookie or the exact Basic header may change or delete a booking ${TAG.SECURITY} ${TAG.REGRESSION}`, async ({
    api, bookings, authService,
  }) => {
    let tokenA = '';
    let tokenB = '';
    let id = 0;
    let current: Booking;
    const original = new BookingBuilder().withFirstname('Mia').withPrice(300).withNeeds('Breakfast').build();
    /** Every mechanism that must be refused. */
    const refused = (): AuthStrategy[] => [
        Auth.none(),
        Auth.cookie('0123456789abcde'),
        Auth.bearer(tokenA),
        Auth.basic(env.adminUsername, 'wrong-password'),
        Auth.raw('lowercase basic', { Authorization: Auth.basicValue(env.adminUsername, env.adminPassword).replace('Basic', 'basic') }),
    ];

    await test.step('Valid credentials return a 15-character lowercase hex token', async () => {
      tokenA = await authService.login();
      expect(tokenA).toMatch(/^[0-9a-f]{15}$/);
    });

    await test.step('A second login returns a different token', async () => {
      tokenB = await authService.login();
      expect(tokenB).not.toBe(tokenA);
    });

    await test.step('A wrong password answers 200 with reason "Bad credentials" and no token', async () => {
      const res = await api.auth.createToken({ username: env.adminUsername, password: 'not-the-password' });
      verify(res).hasStatus(HTTP.OK).isJson().matchesSchema(badCredentialsSchema).bodyEquals({ reason: MSG.BAD_CREDENTIALS });
    });

    await test.step('Credentials are case-sensitive: username "ADMIN" answers "Bad credentials"', async () => {
      const res = await api.auth.createToken({ username: env.adminUsername.toUpperCase(), password: env.adminPassword });
      verify(res).hasStatus(HTTP.OK).bodyEquals({ reason: MSG.BAD_CREDENTIALS });
    });

    await test.step('An empty JSON body answers "Bad credentials"', async () => {
      verify(await api.auth.createToken({})).hasStatus(HTTP.OK).bodyEquals({ reason: MSG.BAD_CREDENTIALS });
    });

    await test.step('Form-encoded credentials (application/x-www-form-urlencoded) also return a token', async () => {
      const res = await api.auth.createToken({ username: env.adminUsername, password: env.adminPassword }, { format: 'form' });
      verify(res).hasStatus(HTTP.OK).isJson().matchesSchema(tokenSchema);
    });

    await test.step('Create a booking to protect (creating needs no authentication)', async () => {
      id = await bookings.create(original);
      current = original;
    });

    await test.step('PUT without any authentication answers 403 Forbidden', async () => {
      verify(await api.bookings.update(id, { ...original, firstname: 'Hacker' }, Auth.none())).isError(HTTP.FORBIDDEN);
    });

    await test.step('PATCH without any authentication answers 403 Forbidden', async () => {
      verify(await api.bookings.partialUpdate(id, { firstname: 'Hacker' }, Auth.none())).isError(HTTP.FORBIDDEN);
    });

    await test.step('DELETE without any authentication answers 403 Forbidden', async () => {
      verify(await api.bookings.remove(id, Auth.none())).isError(HTTP.FORBIDDEN);
    });

    await test.step('A made-up token in the cookie is rejected (403) for PUT, PATCH and DELETE', async () => {
      const fake = Auth.cookie('0123456789abcde');
      verify(await api.bookings.update(id, original, fake)).isError(HTTP.FORBIDDEN);
      verify(await api.bookings.partialUpdate(id, { firstname: 'Hacker' }, fake)).isError(HTTP.FORBIDDEN);
      verify(await api.bookings.remove(id, fake)).isError(HTTP.FORBIDDEN);
    });

    await test.step('A real token sent as "Authorization: Bearer <token>" is rejected (403)', async () => {
      verify(await api.bookings.partialUpdate(id, { firstname: 'Hacker' }, Auth.bearer(tokenA))).isError(HTTP.FORBIDDEN);
    });

    await test.step('Basic auth with a wrong password is rejected (403)', async () => {
      verify(await api.bookings.partialUpdate(id, { firstname: 'Hacker' }, Auth.basic(env.adminUsername, 'wrong-password'))).isError(HTTP.FORBIDDEN);
    });

    await test.step('Basic auth with a lowercase scheme ("basic ...") is rejected (403)', async () => {
      const lower = Auth.raw('lowercase basic', { Authorization: Auth.basicValue(env.adminUsername, env.adminPassword).replace('Basic', 'basic') });
      verify(await api.bookings.remove(id, lower)).isError(HTTP.FORBIDDEN);
    });

    await test.step('After every rejected attempt the booking is unchanged', async () => {
      for (const auth of refused()) {
        verify(await api.bookings.partialUpdate(id, { totalprice: 1 }, auth)).isError(HTTP.FORBIDDEN);
      }
      await bookings.expectBooking(id, original);
    });

    await test.step('The first token (cookie) replaces the booking with PUT (200)', async () => {
      current = { ...original, firstname: 'Mia-Put', totalprice: 310 };
      verify(await api.bookings.update(id, current, Auth.cookie(tokenA))).hasStatus(HTTP.OK).bodyEquals(current);
    });

    await test.step('The second token (cookie) updates it with PATCH (200): both tokens are valid at the same time', async () => {
      current = { ...current, totalprice: 320 };
      verify(await api.bookings.partialUpdate(id, { totalprice: 320 }, Auth.cookie(tokenB))).hasStatus(HTTP.OK).bodyEquals(current);
    });

    await test.step('The token also works among other cookies ("theme=dark; token=...; lang=en")', async () => {
      current = { ...current, additionalneeds: 'Extra bed' };
      const res = await api.bookings.partialUpdate(id, { additionalneeds: 'Extra bed' }, Auth.cookie(tokenA, { theme: 'dark', lang: 'en' }));
      verify(res).hasStatus(HTTP.OK).bodyEquals(current);
    });

    await test.step('Basic auth with admin:password123 updates it with PATCH (200)', async () => {
      current = { ...current, depositpaid: !current.depositpaid };
      verify(await api.bookings.partialUpdate(id, { depositpaid: current.depositpaid }, authService.basicAuth())).hasStatus(HTTP.OK).bodyEquals(current);
    });

    await test.step('A valid token cookie is enough even when a wrong Basic header is also sent (PATCH 200)', async () => {
      current = { ...current, totalprice: 330 };
      const both = Auth.combine(Auth.cookie(tokenB), Auth.basic(env.adminUsername, 'wrong-password'));
      verify(await api.bookings.partialUpdate(id, { totalprice: 330 }, both)).hasStatus(HTTP.OK).bodyEquals(current);
    });

    await test.step('GET shows the last authorised change', async () => {
      await bookings.expectBooking(id, current);
    });

    await test.step('Delete with Basic auth answers 201 Created and the booking is gone (404)', async () => {
      verify(await api.bookings.remove(id, authService.basicAuth())).isError(HTTP.CREATED);
      await bookings.expectGone(id);
    });
  });
});
