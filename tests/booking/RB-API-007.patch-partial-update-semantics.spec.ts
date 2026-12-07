import { test, expect } from '../../src/fixtures';
import { knownDefect, verify } from '../../src/assertions/ApiAssert';
import { BookingBuilder } from '../../src/builders/BookingBuilder';
import { Auth, type AuthStrategy } from '../../src/auth/AuthStrategy';
import { DEFECT, HTTP, MEDIA, TAG } from '../../src/constants';
import { bookingSchema } from '../../src/schemas';
import { INVALID_DATE_OUTPUT } from '../../src/utils/dates';
import { parseXml } from '../../src/utils/serializers';
import { uniqueFamily } from '../../src/utils/random';
import type { Booking } from '../../src/api';

/**
 * RB-API-007 - PATCH /booking/{id}: one field at a time, nested bookingdates, missing validation,
 * unknown ids, Accept handling and every body format. The expected booking is tracked step by step.
 * Requirement: RB-REQ-BKG-03
 */
test.describe('RB-API-007 PATCH semantics', () => {
  test(`RB-API-007 PATCH changes only the fields sent, in JSON, XML and form bodies ${TAG.REGRESSION}`, async ({ api, bookings, authService }) => {
    const family = uniqueFamily('Patch');
    const original = new BookingBuilder().withFirstname('Owen').forFamily(family).withPrice(350).withDeposit(false)
      .withDates('2031-11-01', '2031-11-04').withoutNeeds().build();
    let token: AuthStrategy;
    let id = 0;
    let current: Booking = original;

    const patch = async (body: Record<string, unknown>, expected: Booking) => {
      const res = await api.bookings.partialUpdate(id, body, token);
      verify(res).hasStatus(HTTP.OK).isJson().bodyEquals(expected).respondsWithinSla();
      current = expected;
    };

    await test.step('Create a booking without additionalneeds and log in', async () => {
      id = await bookings.create(original);
      token = Auth.cookie(await authService.login());
    });

    await test.step('PATCH only firstname: firstname changes, every other field stays', async () => {
      await patch({ firstname: 'Oliver' }, { ...current, firstname: 'Oliver' });
    });

    await test.step('PATCH totalprice and depositpaid together', async () => {
      await patch({ totalprice: 420, depositpaid: true }, { ...current, totalprice: 420, depositpaid: true });
    });

    await test.step('PATCH adds additionalneeds to a booking that had none', async () => {
      await patch({ additionalneeds: 'Extra bed' }, { ...current, additionalneeds: 'Extra bed' });
    });

    await test.step('PATCH both dates inside bookingdates', async () => {
      const bookingdates = { checkin: '2031-11-10', checkout: '2031-11-12' };
      await patch({ bookingdates }, { ...current, bookingdates });
    });

    await test.step('PATCH with only bookingdates.checkin replaces the whole object: checkout becomes "0NaN-aN-aN"', async () => {
      const res = await api.bookings.partialUpdate(id, { bookingdates: { checkin: '2031-11-11' } }, token);
      verify(res).hasStatus(HTTP.OK);
      expect(res.body.bookingdates).toEqual({ checkin: '2031-11-11', checkout: INVALID_DATE_OUTPUT });
      knownDefect(DEFECT.PATCH_NESTED);
    });

    await test.step('Repair the dates by PATCHing both of them again', async () => {
      const bookingdates = { checkin: '2031-11-11', checkout: '2031-11-13' };
      await patch({ bookingdates }, { ...current, bookingdates });
    });

    await test.step('PATCH with an empty JSON object answers 200 and changes nothing', async () => {
      await patch({}, current);
    });

    await test.step('PATCH accepts an empty firstname "" (no validation, unlike PUT)', async () => {
      await patch({ firstname: '' }, { ...current, firstname: '' });
      knownDefect(DEFECT.PATCH_NO_VALIDATION);
    });

    await test.step('PATCH keeps spaces around names (no trimming, unlike POST and PUT)', async () => {
      await patch({ firstname: '  Oliver  ' }, { ...current, firstname: '  Oliver  ' });
    });

    await test.step('PATCH totalprice "abc" is stored and returned as null', async () => {
      await patch({ totalprice: 'abc' }, { ...current, totalprice: null });
    });

    await test.step('Restore name and price with one PATCH; an unknown field in it is ignored', async () => {
      await patch({ firstname: 'Oliver', totalprice: 430, loyaltytier: 'gold' }, { ...current, firstname: 'Oliver', totalprice: 430 });
      verify(await api.bookings.get(id)).matchesSchema(bookingSchema);
    });

    await test.step('PATCH an id that does not exist answers 405 Method Not Allowed', async () => {
      verify(await api.bookings.partialUpdate(999_999_999, { firstname: 'Nobody' }, token)).isError(HTTP.METHOD_NOT_ALLOWED);
    });

    await test.step('PATCH without authentication answers 403 and changes nothing', async () => {
      verify(await api.bookings.partialUpdate(id, { firstname: 'Intruder' }, Auth.none())).isError(HTTP.FORBIDDEN);
      await bookings.expectBooking(id, current);
    });

    await test.step('PATCH with Accept: application/xml answers the updated booking as XML', async () => {
      const res = await api.bookings.partialUpdate(id, { totalprice: 440 }, token, { accept: MEDIA.XML });
      verify(res).hasStatus(HTTP.OK);
      expect(parseXml<{ booking: { totalprice: string } }>(res.text).booking.totalprice).toBe('440');
      current = { ...current, totalprice: 440 };
    });

    await test.step('PATCH with Accept: text/plain answers 500 (not 418 like GET and PUT)...', async () => {
      verify(await api.bookings.partialUpdate(id, { totalprice: 450 }, token, { accept: MEDIA.TEXT })).isError(HTTP.SERVER_ERROR);
    });

    await test.step('...but the change was saved: GET shows totalprice 450', async () => {
      current = { ...current, totalprice: 450 };
      await bookings.expectBooking(id, current);
      knownDefect(DEFECT.PATCH_THEN_500);
    });

    await test.step('PATCH with malformed JSON answers 400 Bad Request', async () => {
      verify(await api.bookings.partialUpdate(id, undefined, token, { raw: { body: '{"totalprice": 1', contentType: MEDIA.JSON } })).isError(HTTP.BAD_REQUEST);
    });

    await test.step('PATCH with an XML body (Content-Type text/xml, root <booking>)', async () => {
      const res = await api.bookings.partialUpdate(id, { additionalneeds: 'Airport transfer' }, token, { format: 'xml' });
      current = { ...current, additionalneeds: 'Airport transfer' };
      verify(res).hasStatus(HTTP.OK).bodyEquals(current);
    });

    await test.step('PATCH with a form body (application/x-www-form-urlencoded)', async () => {
      const res = await api.bookings.partialUpdate(id, { totalprice: 470 }, authService.basicAuth(), { format: 'form' });
      current = { ...current, totalprice: 470 };
      verify(res).hasStatus(HTTP.OK).bodyEquals(current);
    });

    await test.step('The final GET equals the state built up step by step and matches the Booking schema', async () => {
      verify(await api.bookings.get(id)).hasStatus(HTTP.OK).matchesSchema(bookingSchema).bodyEquals(current);
    });

    await test.step('Delete the booking: 201 Created; a PATCH afterwards answers 405', async () => {
      verify(await api.bookings.remove(id, token)).isError(HTTP.CREATED);
      verify(await api.bookings.partialUpdate(id, { firstname: 'Ghost' }, token)).isError(HTTP.METHOD_NOT_ALLOWED);
    });
  });
});
