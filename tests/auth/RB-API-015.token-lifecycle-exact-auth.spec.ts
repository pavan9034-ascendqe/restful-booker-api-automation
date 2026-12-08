import { test, expect } from '../../src/fixtures';
import { verify } from '../../src/assertions/ApiAssert';
import { BookingBuilder } from '../../src/builders/BookingBuilder';
import { Auth } from '../../src/auth/AuthStrategy';
import { HTTP, TAG } from '../../src/constants';
import { env } from '../../config/environments';
import type { Booking } from '../../src/api';
import { uniqueFamily } from '../../src/utils/random';

test.describe('RB-API-015 Token lifecycle and exact authentication', () => {
  test(`RB-API-015 Tokens remain independently valid and only exact auth is accepted ${TAG.SECURITY} ${TAG.REGRESSION}`, async ({
    api, authService, bookings,
  }) => {
    let tokenA = '';
    let tokenB = '';
    let tokenC = '';
    const family = uniqueFamily('Search');
    const tia: Booking = new BookingBuilder()
      .withFirstname('Tia')
      .forFamily(family)
      .withPrice(200)
      .withDates('2032-09-01', '2032-09-03')
      .withNeeds('Breakfast')
      .build();
    const uma: Booking = new BookingBuilder()
      .withFirstname('Uma')
      .forFamily(family)
      .withPrice(200)
      .withDates('2032-09-01', '2032-09-03')
      .withNeeds('Breakfast')
      .build();
    let tiaId = 0;
    let umaId = 0;
    let currentTia = tia;
    let currentUma = uma;

    await test.step('Log in with JSON credentials and validate token A format', async () => {
      tokenA = await authService.login('json');
      expect(tokenA).toMatch(/^[0-9a-f]{15}$/);
    });

    await test.step('Log in again with JSON credentials and confirm token B is distinct', async () => {
      tokenB = await authService.login('json');
      expect(tokenB).toMatch(/^[0-9a-f]{15}$/);
      expect(tokenB).not.toBe(tokenA);
    });

    await test.step('Log in with form credentials and confirm token C is distinct', async () => {
      tokenC = await authService.login('form');
      expect(tokenC).toMatch(/^[0-9a-f]{15}$/);
      expect(tokenC).not.toBe(tokenA);
      expect(tokenC).not.toBe(tokenB);
    });

    await test.step('Create Tia and Uma bookings in one run-unique family without authentication', async () => {
      tiaId = await bookings.create(tia);
      umaId = await bookings.create(uma);
      expect(tiaId).toBeGreaterThan(10);
      expect(umaId).toBeGreaterThan(10);
      expect(umaId).not.toBe(tiaId);
    });

    await test.step('Token A replaces Tia booking with PUT and the response matches the replacement', async () => {
      currentTia = { ...currentTia, totalprice: 210 };
      verify(await api.bookings.update(tiaId, currentTia, Auth.cookie(tokenA)))
        .hasStatus(HTTP.OK)
        .bodyEquals(currentTia);
    });

    await test.step('Token B patches Tia booking successfully', async () => {
      currentTia = { ...currentTia, totalprice: 220 };
      verify(await api.bookings.partialUpdate(tiaId, { totalprice: 220 }, Auth.cookie(tokenB)))
        .hasStatus(HTTP.OK)
        .bodyEquals(currentTia);
    });

    await test.step('Token C patches Tia booking successfully', async () => {
      currentTia = { ...currentTia, totalprice: 230 };
      verify(await api.bookings.partialUpdate(tiaId, { totalprice: 230 }, Auth.cookie(tokenC)))
        .hasStatus(HTTP.OK)
        .bodyEquals(currentTia);
    });

    await test.step('Token A remains reusable after tokens B and C are issued', async () => {
      currentTia = { ...currentTia, totalprice: 240 };
      verify(await api.bookings.partialUpdate(tiaId, { totalprice: 240 }, Auth.cookie(tokenA)))
        .hasStatus(HTTP.OK)
        .bodyEquals(currentTia);
    });

    await test.step('Reject non-exact token cookie values, cookie name, header location, and empty token', async () => {
      const invalidAuth = [
        Auth.raw('uppercased token cookie', { Cookie: `token=${tokenA.toUpperCase()}` }),
        Auth.raw('extended token cookie', { Cookie: `token=${tokenA}0` }),
        Auth.raw('truncated token cookie', { Cookie: `token=${tokenA.slice(0, -1)}` }),
        Auth.raw('case-sensitive cookie name', { Cookie: `Token=${tokenA}` }),
        Auth.raw('token request header instead of cookie', { token: tokenA }),
        Auth.raw('empty token cookie', { Cookie: 'token=' }),
      ];
      for (const auth of invalidAuth) {
        verify(await api.bookings.partialUpdate(tiaId, { totalprice: 1 }, auth)).isError(HTTP.FORBIDDEN);
      }
    });

    await test.step('Rejected attempts leave Tia and every other booking field unchanged', async () => {
      await bookings.expectBooking(tiaId, currentTia);
    });

    await test.step('Runtime-computed exact Basic credentials patch additional needs to Cot', async () => {
      currentTia = { ...currentTia, additionalneeds: 'Cot' };
      verify(await api.bookings.partialUpdate(tiaId, { additionalneeds: 'Cot' }, authService.basicAuth()))
        .hasStatus(HTTP.OK)
        .bodyEquals(currentTia);
    });

    await test.step('An extra space makes the otherwise valid Basic header invalid', async () => {
      const exactBasicValue = Auth.basicValue(env.adminUsername, env.adminPassword);
      const nonExactBasic = Auth.raw('Basic header with extra space', {
        Authorization: exactBasicValue.replace('Basic ', 'Basic  '),
      });
      verify(await api.bookings.partialUpdate(tiaId, { totalprice: 1 }, nonExactBasic))
        .isError(HTTP.FORBIDDEN);
    });

    await test.step('Token A and token B concurrently update their separate bookings', async () => {
      currentTia = { ...currentTia, firstname: 'Tia-A' };
      currentUma = { ...currentUma, firstname: 'Uma-B' };
      const [tiaResponse, umaResponse] = await Promise.all([
        api.bookings.partialUpdate(tiaId, { firstname: 'Tia-A' }, Auth.cookie(tokenA)),
        api.bookings.partialUpdate(umaId, { firstname: 'Uma-B' }, Auth.cookie(tokenB)),
      ]);
      verify(tiaResponse).hasStatus(HTTP.OK).bodyEquals(currentTia);
      verify(umaResponse).hasStatus(HTTP.OK).bodyEquals(currentUma);
      await Promise.all([
        bookings.expectBooking(tiaId, currentTia),
        bookings.expectBooking(umaId, currentUma),
      ]);
    });

    await test.step('Token A deletes Uma and remains valid for another Tia update', async () => {
      verify(await api.bookings.remove(umaId, Auth.cookie(tokenA))).isError(HTTP.CREATED);
      currentTia = { ...currentTia, totalprice: 250 };
      verify(await api.bookings.partialUpdate(tiaId, { totalprice: 250 }, Auth.cookie(tokenA)))
        .hasStatus(HTTP.OK)
        .bodyEquals(currentTia);
    });

    await test.step('Token C deletes Tia; both deleted IDs answer 404', async () => {
      verify(await api.bookings.remove(tiaId, Auth.cookie(tokenC))).isError(HTTP.CREATED);
      await Promise.all([bookings.expectGone(tiaId), bookings.expectGone(umaId)]);
    });

    await test.step('Searching the run-unique family surname returns an empty list', async () => {
      await bookings.expectSearch({ lastname: family }, []);
    });
  });
});
