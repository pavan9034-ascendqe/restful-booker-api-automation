import { test, expect } from '../../src/fixtures';
import { verify } from '../../src/assertions/ApiAssert';
import { Auth } from '../../src/auth/AuthStrategy';
import { BookingBuilder } from '../../src/builders/BookingBuilder';
import { HTTP } from '../../src/constants';
import type { Booking } from '../../src/api';
import { uniqueFamily } from '../../src/utils/random';

/**
 * RB-API-018 - Repeated requests: distinguish idempotent reads/updates from
 * create, login and delete behavior.
 * Requirement: RB-REQ-BKG-05
 */
test.describe('RB-API-018 Repeated requests and idempotency', () => {
  test('Repeated reads and updates are stable; creates, logins and deletes are not', async ({ api, bookings, authService }) => {
    const family = uniqueFamily('Search');
    const original: Booking = new BookingBuilder().withFirstname('Ray').forFamily(family).withPrice(410).withDeposit(true)
      .withDates('2033-02-01', '2033-02-04').withNeeds('Breakfast').build();
    const changed: Booking = { ...original, totalprice: 450 };
    let token = '';
    let id = 0;
    let twinId = 0;
    let recreatedId = 0;

    await test.step('Create the booking and log in', async () => {
      id = await bookings.create(original);
      token = await authService.login();
      expect(token).not.toBe('');
    });

    await test.step('GET the booking three times and confirm identical 200 bodies', async () => {
      const responses = await Promise.all([api.bookings.get(id), api.bookings.get(id), api.bookings.get(id)]);
      for (const response of responses) verify(response).hasStatus(HTTP.OK).bodyEquals(original);
      expect(responses[1].body).toEqual(responses[0].body);
      expect(responses[2].body).toEqual(responses[0].body);
    });

    await test.step('POST the identical payload again and confirm it creates a new id with the same booking', async () => {
      twinId = await bookings.create(original);
      expect(twinId).not.toBe(id);
      await bookings.expectBooking(twinId, original);
    });

    await test.step('Search by family and find both booking ids', async () => {
      await bookings.expectSearch({ lastname: family }, [id, twinId]);
    });

    await test.step('PUT the changed body three times and confirm identical 200 responses', async () => {
      const auth = Auth.cookie(token);
      const responses = await Promise.all([
        api.bookings.update(id, changed, auth),
        api.bookings.update(id, changed, auth),
        api.bookings.update(id, changed, auth),
      ]);
      for (const response of responses) verify(response).hasStatus(HTTP.OK).bodyEquals(changed);
      expect(responses[1].body).toEqual(responses[0].body);
      expect(responses[2].body).toEqual(responses[0].body);
    });

    await test.step('GET after the repeated PUTs equals the changed body', async () => {
      await bookings.expectBooking(id, changed);
    });

    await test.step('PATCH additionalneeds to Cot three times and confirm identical 200 responses', async () => {
      const auth = Auth.cookie(token);
      const patched: Booking = { ...changed, additionalneeds: 'Cot' };
      const responses = await Promise.all([
        api.bookings.partialUpdate(id, { additionalneeds: 'Cot' }, auth),
        api.bookings.partialUpdate(id, { additionalneeds: 'Cot' }, auth),
        api.bookings.partialUpdate(id, { additionalneeds: 'Cot' }, auth),
      ]);
      for (const response of responses) verify(response).hasStatus(HTTP.OK).bodyEquals(patched);
      expect(responses[1].body).toEqual(responses[0].body);
      expect(responses[2].body).toEqual(responses[0].body);
    });

    await test.step('PATCH an empty object three times and confirm nothing changes', async () => {
      const expected: Booking = { ...changed, additionalneeds: 'Cot' };
      const auth = Auth.cookie(token);
      const responses = await Promise.all([
        api.bookings.partialUpdate(id, {}, auth),
        api.bookings.partialUpdate(id, {}, auth),
        api.bookings.partialUpdate(id, {}, auth),
      ]);
      for (const response of responses) verify(response).hasStatus(HTTP.OK).bodyEquals(expected);
      expect(responses[1].body).toEqual(responses[0].body);
      expect(responses[2].body).toEqual(responses[0].body);
    });

    await test.step('Confirm the twin booking was not affected by updates', async () => {
      await bookings.expectBooking(twinId, original);
    });

    await test.step('DELETE the first booking and confirm 201 Created', async () => {
      verify(await api.bookings.remove(id, Auth.cookie(token))).isError(HTTP.CREATED);
    });

    await test.step('DELETE the first booking a second time and confirm 405', async () => {
      verify(await api.bookings.remove(id, Auth.cookie(token))).isError(HTTP.METHOD_NOT_ALLOWED);
    });

    await test.step('DELETE the first booking a third time and confirm 405', async () => {
      verify(await api.bookings.remove(id, Auth.cookie(token))).isError(HTTP.METHOD_NOT_ALLOWED);
    });

    await test.step('GET the deleted booking twice and confirm 404 both times', async () => {
      verify(await api.bookings.get(id)).isError(HTTP.NOT_FOUND);
      verify(await api.bookings.get(id)).isError(HTTP.NOT_FOUND);
    });

    await test.step('PUT the deleted id twice and confirm 405; GET confirms it remains deleted', async () => {
      const auth = Auth.cookie(token);
      verify(await api.bookings.update(id, changed, auth)).isError(HTTP.METHOD_NOT_ALLOWED);
      verify(await api.bookings.update(id, changed, auth)).isError(HTTP.METHOD_NOT_ALLOWED);
      await bookings.expectGone(id);
    });

    await test.step('Log in twice and confirm each successful login returns a different token', async () => {
      const firstToken = await authService.login();
      const secondToken = await authService.login();
      expect(firstToken).not.toBe(secondToken);
    });

    await test.step('Log in twice with a wrong password and confirm identical bad-credentials bodies', async () => {
      const credentials = { username: 'admin', password: 'nope' };
      const first = await api.auth.createToken(credentials);
      const second = await api.auth.createToken(credentials);
      verify(first).hasStatus(HTTP.OK).isJson().bodyEquals({ reason: 'Bad credentials' });
      verify(second).hasStatus(HTTP.OK).isJson().bodyEquals({ reason: 'Bad credentials' });
      expect(second.body).toEqual(first.body);
    });

    await test.step('Repeat the family search and confirm only the twin remains in both results', async () => {
      const first = await bookings.search({ lastname: family });
      const second = await bookings.search({ lastname: family });
      expect(first).toEqual([twinId]);
      expect(second).toEqual([twinId]);
      expect(second).toEqual(first);
    });

    await test.step('HEAD the twin booking twice and confirm 200 both times', async () => {
      const first = await api.bookings.head(twinId);
      const second = await api.bookings.head(twinId);
      verify(first).hasStatus(HTTP.OK);
      verify(second).hasStatus(HTTP.OK);
      expect(first.text).toBe('');
      expect(second.text).toBe('');
    });

    await test.step('GET /ping three times and confirm 201 Created each time', async () => {
      const responses = await Promise.all([api.health.ping(), api.health.ping(), api.health.ping()]);
      for (const response of responses) verify(response).isError(HTTP.CREATED);
    });

    await test.step('Re-create the deleted booking and confirm a greater id, then delete it', async () => {
      recreatedId = await bookings.create(original);
      expect(recreatedId).toBeGreaterThan(id);
      verify(await api.bookings.remove(recreatedId, Auth.cookie(token))).isError(HTTP.CREATED);
    });

    await test.step('Delete the twin with Basic auth and confirm the family search is empty', async () => {
      verify(await api.bookings.remove(twinId, authService.basicAuth())).isError(HTTP.CREATED);
      await bookings.expectSearch({ lastname: family }, []);
    });
  });
});
