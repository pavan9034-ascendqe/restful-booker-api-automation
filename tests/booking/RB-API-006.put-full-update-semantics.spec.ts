import { test, expect } from '../../src/fixtures';
import { knownDefect, verify } from '../../src/assertions/ApiAssert';
import { BookingBuilder } from '../../src/builders/BookingBuilder';
import { Auth, type AuthStrategy } from '../../src/auth/AuthStrategy';
import { DEFECT, HTTP, MEDIA, TAG } from '../../src/constants';
import { bookingSchema } from '../../src/schemas';
import { parseXml } from '../../src/utils/serializers';
import { uniqueFamily } from '../../src/utils/random';
import type { Booking } from '../../src/api';

/**
 * RB-API-006 - PUT /booking/{id}: full update rules, validation (400), unknown ids (405),
 * the merge behaviour, the Accept side effect, idempotency and its effect on search.
 * Requirement: RB-REQ-BKG-02
 */
test.describe('RB-API-006 PUT semantics', () => {
  test(`RB-API-006 PUT validates the body, needs an existing id and keeps search in step ${TAG.REGRESSION}`, async ({ api, bookings, authService }) => {
    const family = uniqueFamily('Put');
    const original = new BookingBuilder().withFirstname('Ella').forFamily(family).withPrice(500).withDeposit(true)
      .withDates('2031-09-01', '2031-09-05').withNeeds('Breakfast').build();
    let token: AuthStrategy;
    let id = 0;
    let current: Booking;

    await test.step('Create a booking with additionalneeds "Breakfast" and log in', async () => {
      id = await bookings.create(original);
      token = Auth.cookie(await authService.login());
      current = original;
    });

    await test.step('PUT a complete new body: 200, Booking schema, response equals the body sent', async () => {
      current = { ...original, firstname: 'Ella-Mae', totalprice: 540, depositpaid: false, additionalneeds: 'Late checkout' };
      verify(await api.bookings.update(id, current, token)).hasStatus(HTTP.OK).isJson().matchesSchema(bookingSchema).bodyEquals(current).respondsWithinSla();
    });

    await test.step('GET returns exactly the PUT body', async () => {
      await bookings.expectBooking(id, current);
    });

    await test.step('PUT without additionalneeds keeps the old value "Late checkout" (merge, not replace)', async () => {
      const { additionalneeds, ...withoutNeeds } = current;
      const res = await api.bookings.update(id, withoutNeeds, token);
      verify(res).hasStatus(HTTP.OK);
      expect(res.body.additionalneeds).toBe(additionalneeds);
      knownDefect(DEFECT.PUT_MERGES);
    });

    await test.step('PUT trims spaces around firstname and lastname', async () => {
      const res = await api.bookings.update(id, { ...current, firstname: '  Ella  ', lastname: ` ${family} ` }, token);
      current = { ...current, firstname: 'Ella' };
      verify(res).hasStatus(HTTP.OK).bodyEquals(current);
    });

    await test.step('PUT without lastname answers 400 Bad Request (POST answers 500 for the same mistake)', async () => {
      const { lastname: _drop, ...noLastname } = current;
      verify(await api.bookings.update(id, noLastname, token)).isError(HTTP.BAD_REQUEST);
    });

    await test.step('After the 400 the booking is unchanged', async () => {
      await bookings.expectBooking(id, current);
    });

    await test.step('PUT with an empty JSON object answers 400', async () => {
      verify(await api.bookings.update(id, {}, token)).isError(HTTP.BAD_REQUEST);
    });

    await test.step('PUT with malformed JSON answers 400', async () => {
      verify(await api.bookings.update(id, undefined, token, { raw: { body: '{"firstname":', contentType: MEDIA.JSON } })).isError(HTTP.BAD_REQUEST);
    });

    await test.step('PUT to an id that does not exist answers 405 Method Not Allowed', async () => {
      verify(await api.bookings.update(999_999_999, current, token)).isError(HTTP.METHOD_NOT_ALLOWED);
    });

    await test.step('PUT to a non-numeric id "abc" answers 405', async () => {
      verify(await api.bookings.update('abc', current, token)).isError(HTTP.METHOD_NOT_ALLOWED);
    });

    await test.step('PUT with Accept: text/plain answers 418 I\'m a Teapot...', async () => {
      verify(await api.bookings.update(id, { ...current, totalprice: 999 }, token, { accept: MEDIA.TEXT })).isError(HTTP.TEAPOT);
    });

    await test.step('...but the update was saved: GET shows totalprice 999', async () => {
      current = { ...current, totalprice: 999 };
      await bookings.expectBooking(id, current);
      knownDefect(DEFECT.WRITE_THEN_418);
    });

    await test.step('PUT with Accept: application/xml answers the updated booking as XML', async () => {
      current = { ...current, totalprice: 560 };
      const res = await api.bookings.update(id, current, token, { accept: MEDIA.XML });
      verify(res).hasStatus(HTTP.OK);
      expect(parseXml<{ booking: { totalprice: string; firstname: string } }>(res.text).booking).toMatchObject({ totalprice: '560', firstname: 'Ella' });
    });

    await test.step('PUT new dates (2031-10-01 to 2031-10-06): a checkout filter for the old stay (2031-09-05) no longer finds the booking', async () => {
      current = { ...current, bookingdates: { checkin: '2031-10-01', checkout: '2031-10-06' } };
      await bookings.expectSearch({ lastname: family, checkout: '2031-09-05' }, [id]);
      verify(await api.bookings.update(id, current, token)).hasStatus(HTTP.OK).bodyEquals(current);
      await bookings.expectSearch({ lastname: family, checkout: '2031-09-05' }, []);
    });

    await test.step('The new dates are found by the date filters (checkin 2031-09-30, checkout 2031-10-06)', async () => {
      await bookings.expectSearch({ lastname: family, checkin: '2031-09-30', checkout: '2031-10-06' }, [id]);
    });

    await test.step('PUT is idempotent: the same body twice gives the same response and the same stored booking', async () => {
      const first = await api.bookings.update(id, current, token);
      const second = await api.bookings.update(id, current, token);
      expect(second.body).toEqual(first.body);
      await bookings.expectBooking(id, current);
    });

    await test.step('PUT does not change the id: the booking is listed once under its family', async () => {
      await bookings.expectSearch({ lastname: family }, [id]);
    });

    await test.step('An extra field in the PUT body is ignored in the response', async () => {
      verify(await api.bookings.update(id, { ...current, roomnumber: 12 }, token)).hasStatus(HTTP.OK).matchesSchema(bookingSchema).bodyEquals(current);
    });

    await test.step('PUT without authentication answers 403 and changes nothing', async () => {
      verify(await api.bookings.update(id, { ...current, firstname: 'Intruder' }, Auth.none())).isError(HTTP.FORBIDDEN);
      await bookings.expectBooking(id, current);
    });

    await test.step('Delete the booking: 201 Created, then GET answers 404', async () => {
      verify(await api.bookings.remove(id, token)).isError(HTTP.CREATED);
      await bookings.expectGone(id);
    });
  });
});
