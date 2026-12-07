import { test, expect } from '../../src/fixtures';
import { knownDefect, verify } from '../../src/assertions/ApiAssert';
import { BookingBuilder } from '../../src/builders/BookingBuilder';
import { Auth, type AuthStrategy } from '../../src/auth/AuthStrategy';
import { CONTENT_TYPE, DEFECT, HTTP, TAG } from '../../src/constants';
import { uniqueFamily } from '../../src/utils/random';
import type { Booking } from '../../src/api';

/**
 * RB-API-008 - DELETE and id integrity: deleting one booking of three leaves the others intact,
 * every write on a deleted id answers 405, ids are never reused, and ids are parsed with parseInt.
 * Requirement: RB-REQ-BKG-04
 */
test.describe('RB-API-008 Delete and ids', () => {
  test(`RB-API-008 Deleting one booking leaves the others intact and its id is never reused ${TAG.REGRESSION}`, async ({ api, bookings, authService }) => {
    const family = uniqueFamily('Delete');
    const guests: Booking[] = ['First', 'Middle', 'Last'].map((name, i) =>
      new BookingBuilder().withFirstname(name).forFamily(family).withPrice(200 + i * 100).withDates(`2031-12-0${i + 1}`, `2031-12-1${i + 1}`).build(),
    );
    const ids: number[] = [];
    let token: AuthStrategy;
    let newId = 0;

    await test.step('Create three bookings one after another: their ids strictly increase', async () => {
      for (const g of guests) ids.push(await bookings.create(g));
      expect(ids[1]).toBeGreaterThan(ids[0]);
      expect(ids[2]).toBeGreaterThan(ids[1]);
      token = Auth.cookie(await authService.login());
    });

    await test.step('Each booking reads back exactly as created', async () => {
      for (const [i, id] of ids.entries()) await bookings.expectBooking(id, guests[i]);
    });

    await test.step('All three ids are in GET /booking and in the family search', async () => {
      const all = await bookings.search({});
      expect(all).toEqual(expect.arrayContaining(ids));
      await bookings.expectSearch({ lastname: family }, ids);
    });

    await test.step('Delete the middle booking with the token: 201, Content-Type text/plain, body "Created"', async () => {
      verify(await api.bookings.remove(ids[1], token)).isError(HTTP.CREATED).hasContentType(CONTENT_TYPE.TEXT);
    });

    await test.step('The middle booking answers 404 Not Found', async () => {
      await bookings.expectGone(ids[1]);
    });

    await test.step('The first and last bookings are still there and unchanged', async () => {
      await bookings.expectBooking(ids[0], guests[0]);
      await bookings.expectBooking(ids[2], guests[2]);
    });

    await test.step('The family search and GET /booking no longer contain the middle id', async () => {
      await bookings.expectSearch({ lastname: family }, [ids[0], ids[2]]);
      await bookings.expectListed(ids[1], false);
    });

    await test.step('Deleting the middle booking again answers 405 Method Not Allowed', async () => {
      verify(await api.bookings.remove(ids[1], token)).isError(HTTP.METHOD_NOT_ALLOWED);
    });

    await test.step('PUT on the deleted id answers 405', async () => {
      verify(await api.bookings.update(ids[1], guests[1], token)).isError(HTTP.METHOD_NOT_ALLOWED);
    });

    await test.step('PATCH on the deleted id answers 405, and it is still 404 afterwards', async () => {
      verify(await api.bookings.partialUpdate(ids[1], { firstname: 'Back' }, token)).isError(HTTP.METHOD_NOT_ALLOWED);
      await bookings.expectGone(ids[1]);
    });

    await test.step('DELETE without authentication answers 403 and the first booking survives', async () => {
      verify(await api.bookings.remove(ids[0], Auth.none())).isError(HTTP.FORBIDDEN);
      await bookings.expectBooking(ids[0], guests[0]);
    });

    await test.step('DELETE with a made-up token answers 403', async () => {
      verify(await api.bookings.remove(ids[0], Auth.cookie('ffffffffffffff0'))).isError(HTTP.FORBIDDEN);
    });

    await test.step('DELETE with a non-numeric id "abc" answers 405', async () => {
      verify(await api.bookings.remove('abc', token)).isError(HTTP.METHOD_NOT_ALLOWED);
    });

    await test.step('DELETE with id 0 answers 405', async () => {
      verify(await api.bookings.remove(0, token)).isError(HTTP.METHOD_NOT_ALLOWED);
    });

    await test.step('DELETE /booking without an id answers 404 (no such route)', async () => {
      verify(await api.health.call('DELETE', '/booking', { auth: token })).isError(HTTP.NOT_FOUND);
    });

    await test.step('Ids are read with parseInt: GET /booking/{first}.9 and /booking/{first}abc return the first booking', async () => {
      verify(await api.bookings.get(`${ids[0]}.9`)).hasStatus(HTTP.OK).bodyEquals(guests[0]);
      verify(await api.bookings.get(`${ids[0]}abc`)).hasStatus(HTTP.OK).bodyEquals(guests[0]);
      knownDefect(DEFECT.ID_PARSEINT);
    });

    await test.step('A new booking gets an id greater than all three: the deleted id is not reused', async () => {
      newId = await bookings.create(new BookingBuilder().withFirstname('New').forFamily(family).build());
      expect(newId).toBeGreaterThan(ids[2]);
    });

    await test.step('Delete the first booking with Basic auth: 201', async () => {
      verify(await api.bookings.remove(ids[0], authService.basicAuth())).isError(HTTP.CREATED);
    });

    await test.step('Delete the last and the new booking with the token: 201 each', async () => {
      verify(await api.bookings.remove(ids[2], token)).isError(HTTP.CREATED);
      verify(await api.bookings.remove(newId, token)).isError(HTTP.CREATED);
    });

    await test.step('All four ids now answer 404', async () => {
      for (const id of [...ids, newId]) await bookings.expectGone(id);
    });

    await test.step('The family search returns an empty list', async () => {
      await bookings.expectSearch({ lastname: family }, []);
    });
  });
});
