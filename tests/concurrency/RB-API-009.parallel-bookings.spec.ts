import { test, expect } from '../../src/fixtures';
import { verify } from '../../src/assertions/ApiAssert';
import { BookingBuilder } from '../../src/builders/BookingBuilder';
import { Auth, type AuthStrategy } from '../../src/auth/AuthStrategy';
import { HTTP, TAG } from '../../src/constants';
import { createdBookingSchema } from '../../src/schemas';
import { uniqueFamily } from '../../src/utils/random';
import type { Booking, CreatedBooking } from '../../src/api';
import type { ApiResponse } from '../../src/core/ApiResponse';

const GUESTS = ['Ada', 'Ben', 'Cleo', 'Dan', 'Eve', 'Finn', 'Gia', 'Hal'];

/**
 * RB-API-009 - Parallel requests: eight bookings created, read, updated and deleted at the same time
 * must never mix up ids or data; concurrent updates of one booking must leave a consistent result.
 * Requirement: RB-REQ-CON-01
 */
test.describe('RB-API-009 Parallel bookings', () => {
  test(`RB-API-009 Eight parallel bookings keep their own ids and data through updates and deletes ${TAG.REGRESSION}`, async ({ api, bookings, authService }) => {
    const family = uniqueFamily('Parallel');
    const sent: Booking[] = GUESTS.map((name, i) =>
      new BookingBuilder().withFirstname(name).forFamily(family).withPrice(100 + i).withDates('2032-01-10', '2032-01-12').withNeeds('Breakfast').build(),
    );
    let created: ApiResponse<CreatedBooking>[] = [];
    let ids: number[] = [];
    let tokens: AuthStrategy[] = [];
    const current: Booking[] = [...sent];

    await test.step('Log in twice in parallel: two different valid tokens', async () => {
      const [a, b] = await Promise.all([authService.login(), authService.login()]);
      expect(a).not.toBe(b);
      tokens = [Auth.cookie(a), Auth.cookie(b)];
    });

    await test.step('Create eight bookings for one family in parallel: every response is 200', async () => {
      created = await Promise.all(sent.map((b) => api.bookings.create(b)));
      created.forEach((r) => {
        verify(r).hasStatus(HTTP.OK).respondsWithinSla();
        bookings.track(r.body.bookingid);
      });
      ids = created.map((r) => r.body.bookingid);
    });

    await test.step('All eight responses match the CreatedBooking schema', async () => {
      created.forEach((r) => verify(r).isJson().matchesSchema(createdBookingSchema));
    });

    await test.step('All eight ids are unique positive integers', async () => {
      expect(new Set(ids).size).toBe(8);
      ids.forEach((id) => expect(Number.isInteger(id) && id > 0).toBe(true));
    });

    await test.step('Each response echoes its own guest (no mix-up between parallel requests)', async () => {
      created.forEach((r, i) => expect(r.body.booking).toEqual(sent[i]));
    });

    await test.step('Read all eight back in parallel: each equals what was sent', async () => {
      const read = await Promise.all(ids.map((id) => bookings.read(id)));
      read.forEach((b, i) => expect(b).toEqual(sent[i]));
    });

    await test.step('The family search returns exactly the eight ids', async () => {
      await bookings.expectSearch({ lastname: family }, ids);
    });

    await test.step("Searching each guest's first name returns only that guest's id", async () => {
      const found = await Promise.all(GUESTS.map((name) => bookings.search({ firstname: name, lastname: family })));
      found.forEach((list, i) => expect(list).toEqual([ids[i]]));
    });

    await test.step('PATCH a different price on every booking in parallel (alternating the two tokens)', async () => {
      const res = await Promise.all(ids.map((id, i) => api.bookings.partialUpdate(id, { totalprice: 1000 + i }, tokens[i % 2])));
      res.forEach((r, i) => {
        current[i] = { ...current[i], totalprice: 1000 + i };
        verify(r).hasStatus(HTTP.OK).bodyEquals(current[i]);
      });
    });

    await test.step('Each booking shows its own new price (no cross-talk)', async () => {
      const read = await Promise.all(ids.map((id) => bookings.read(id)));
      read.forEach((b, i) => expect(b.totalprice).toBe(1000 + i));
    });

    await test.step('PUT new dates (2032-02-01 to 2032-02-03) on the first four bookings in parallel', async () => {
      const res = await Promise.all(ids.slice(0, 4).map((id, i) => {
        current[i] = { ...current[i], bookingdates: { checkin: '2032-02-01', checkout: '2032-02-03' } };
        return api.bookings.update(id, current[i], tokens[0]);
      }));
      res.forEach((r, i) => verify(r).hasStatus(HTTP.OK).bodyEquals(current[i]));
    });

    await test.step('The last four bookings keep their old dates', async () => {
      const read = await Promise.all(ids.slice(4).map((id) => bookings.read(id)));
      read.forEach((b) => expect(b.bookingdates).toEqual({ checkin: '2032-01-10', checkout: '2032-01-12' }));
    });

    await test.step('The checkin filter 2032-01-31 finds exactly the four moved bookings', async () => {
      await bookings.expectSearch({ lastname: family, checkin: '2032-01-31' }, ids.slice(0, 4));
    });

    await test.step('Five PATCHes of the SAME booking with different additionalneeds at once all answer 200', async () => {
      const values = ['Cot', 'Sea view', 'Quiet room', 'Early checkin', 'Parking'];
      const res = await Promise.all(values.map((v, i) => api.bookings.partialUpdate(ids[7], { additionalneeds: v }, tokens[i % 2])));
      res.forEach((r) => verify(r).hasStatus(HTTP.OK));
    });

    await test.step('The booking ends with exactly one of the five values (last write wins, no corruption)', async () => {
      const b = await bookings.read(ids[7]);
      expect(['Cot', 'Sea view', 'Quiet room', 'Early checkin', 'Parking']).toContain(b.additionalneeds);
      current[7] = { ...current[7], additionalneeds: b.additionalneeds };
    });

    await test.step('Its other fields were not touched by the race', async () => {
      await bookings.expectBooking(ids[7], current[7]);
    });

    await test.step('Delete the first four bookings in parallel with the token: 201 each', async () => {
      const res = await Promise.all(ids.slice(0, 4).map((id) => api.bookings.remove(id, tokens[1])));
      res.forEach((r) => verify(r).isError(HTTP.CREATED));
    });

    await test.step('The last four bookings are still readable and unchanged', async () => {
      const read = await Promise.all(ids.slice(4).map((id) => bookings.read(id)));
      read.forEach((b, i) => expect(b).toEqual(current[i + 4]));
    });

    await test.step('The family search returns exactly the last four ids', async () => {
      await bookings.expectSearch({ lastname: family }, ids.slice(4));
    });

    await test.step('Delete the last four in parallel with Basic auth: 201 each', async () => {
      const res = await Promise.all(ids.slice(4).map((id) => api.bookings.remove(id, authService.basicAuth())));
      res.forEach((r) => verify(r).isError(HTTP.CREATED));
    });

    await test.step('All eight ids answer 404 and the family search is empty', async () => {
      await Promise.all(ids.map((id) => bookings.expectGone(id)));
      await bookings.expectSearch({ lastname: family }, []);
    });
  });
});
