import { test, expect } from '../../src/fixtures';
import { knownDefect, verify } from '../../src/assertions/ApiAssert';
import { BookingBuilder } from '../../src/builders/BookingBuilder';
import { DEFECT, HTTP, MEDIA, TAG } from '../../src/constants';
import { REQUIRED_FIELDS } from '../../src/data/testData';
import { createdBookingSchema } from '../../src/schemas';
import { INVALID_DATE_OUTPUT } from '../../src/utils/dates';
import { uniqueFamily } from '../../src/utils/random';

/**
 * RB-API-005 - Validation and data coercion on POST /booking: which fields are required, how
 * names, prices, deposit flags and dates are normalised, and which bad values slip through.
 * Requirement: RB-REQ-VAL-01
 */
test.describe('RB-API-005 Create validation', () => {
  test(`RB-API-005 POST /booking requires six fields and normalises names, prices and flags ${TAG.REGRESSION} ${TAG.NEGATIVE}`, async ({
    api, bookings,
  }) => {
    const family = uniqueFamily('Validate');
    const base = () => new BookingBuilder().forFamily(family).withFirstname('Base').withDates('2031-08-01', '2031-08-04');

    await test.step('A complete booking is created (baseline): 200 and CreatedBooking schema', async () => {
      await bookings.create(base().build());
    });

    for (const field of REQUIRED_FIELDS) {
      await test.step(`Without ${field} the booking is refused with 500 Internal Server Error`, async () => {
        const res = await bookings.createRaw(base().without(field).buildPayload());
        verify(res).isError(HTTP.SERVER_ERROR);
        knownDefect(DEFECT.CREATE_500);
      });
    }

    await test.step('Without the whole bookingdates object the booking is refused with 500', async () => {
      verify(await bookings.createRaw(base().without('bookingdates').buildPayload())).isError(HTTP.SERVER_ERROR);
    });

    await test.step('A required field set to null is refused with 500', async () => {
      verify(await bookings.createRaw(base().set('depositpaid', null).buildPayload())).isError(HTTP.SERVER_ERROR);
    });

    await test.step('additionalneeds is optional: without it the booking is created and the field is absent', async () => {
      const booking = base().withFirstname('NoNeeds').withoutNeeds().build();
      const id = await bookings.create(booking);
      const read = await bookings.read(id);
      expect(read).not.toHaveProperty('additionalneeds');
      expect(read).toEqual(booking);
    });

    await test.step('An empty JSON object is refused with 500', async () => {
      verify(await bookings.createRaw({})).isError(HTTP.SERVER_ERROR);
    });

    await test.step('Malformed JSON is refused with 400 Bad Request', async () => {
      verify(await bookings.createRaw(undefined, { raw: { body: '{"firstname": "Broken",', contentType: MEDIA.JSON } })).isError(HTTP.BAD_REQUEST);
    });

    await test.step('A request with no body is refused with 500', async () => {
      verify(await bookings.createRaw(undefined)).isError(HTTP.SERVER_ERROR);
    });

    await test.step('Spaces around firstname and lastname are trimmed on create', async () => {
      const booking = base().withFirstname('Trim').build();
      const res = await bookings.createRaw({ ...booking, firstname: '  Trim  ', lastname: `  ${family}  ` });
      verify(res).hasStatus(HTTP.OK).matchesSchema(createdBookingSchema);
      expect(res.body.booking).toEqual(booking);
      await bookings.expectBooking(res.body.bookingid, booking);
    });

    await test.step('A decimal totalprice 149.99 is stored as 149 (cut, not rounded)', async () => {
      const res = await bookings.createRaw(base().withFirstname('Decimal').set('totalprice', 149.99).buildPayload());
      verify(res).hasStatus(HTTP.OK);
      expect(res.body.booking.totalprice).toBe(149);
      expect((await bookings.read(res.body.bookingid)).totalprice).toBe(149);
    });

    await test.step('totalprice sent as the text "250" is returned as the number 250', async () => {
      const res = await bookings.createRaw(base().withFirstname('Text').set('totalprice', '250').buildPayload());
      verify(res).hasStatus(HTTP.OK).matchesSchema(createdBookingSchema);
      expect(res.body.booking.totalprice).toBe(250);
    });

    await test.step('A non-numeric totalprice "abc" is accepted and returned as null', async () => {
      const res = await bookings.createRaw(base().withFirstname('Nan').set('totalprice', 'abc').buildPayload());
      verify(res).hasStatus(HTTP.OK);
      expect(res.body.booking.totalprice).toBeNull();
      knownDefect(DEFECT.PRICE_NOT_NUMBER);
    });

    await test.step('depositpaid sent as the text "false" is stored as true', async () => {
      const res = await bookings.createRaw(base().withFirstname('Flag').set('depositpaid', 'false').buildPayload());
      verify(res).hasStatus(HTTP.OK);
      expect(res.body.booking.depositpaid).toBe(true);
      expect((await bookings.read(res.body.bookingid)).depositpaid).toBe(true);
      knownDefect(DEFECT.DEPOSIT_STRING);
    });

    await test.step('depositpaid 0 is stored as false and 1 as true', async () => {
      const zero = await bookings.createRaw(base().withFirstname('Zero').set('depositpaid', 0).buildPayload());
      const one = await bookings.createRaw(base().withFirstname('One').set('depositpaid', 1).buildPayload());
      expect([zero.body.booking.depositpaid, one.body.booking.depositpaid]).toEqual([false, true]);
    });

    await test.step('An unknown extra field is accepted but never returned', async () => {
      const booking = base().withFirstname('Extra').build();
      const res = await bookings.createRaw({ ...booking, roomnumber: 101, vip: true });
      verify(res).hasStatus(HTTP.OK).matchesSchema(createdBookingSchema);
      expect(res.body.booking).toEqual(booking);
      expect(await bookings.read(res.body.bookingid)).toEqual(booking);
    });

    await test.step('An invalid checkout "not-a-date" is accepted and returned as "0NaN-aN-aN"', async () => {
      const res = await bookings.createRaw(base().withFirstname('BadDate').set('bookingdates.checkout', 'not-a-date').buildPayload());
      verify(res).hasStatus(HTTP.OK);
      expect(res.body.booking.bookingdates.checkout).toBe(INVALID_DATE_OUTPUT);
      knownDefect(DEFECT.INVALID_DATE);
    });

    await test.step('A checkout before the checkin is accepted unchanged (no date-order check)', async () => {
      const booking = base().withFirstname('Reverse').withDates('2031-08-10', '2031-08-05').build();
      await bookings.create(booking);
      knownDefect(DEFECT.NO_DATE_ORDER);
    });

    await test.step('An empty firstname "" passes the presence check and is stored as ""', async () => {
      const booking = base().withFirstname('').build();
      const id = await bookings.create(booking);
      expect((await bookings.read(id)).firstname).toBe('');
    });

    await test.step('A number as firstname is refused with 500 (names must be text)', async () => {
      verify(await bookings.createRaw(base().set('firstname', 12345).buildPayload())).isError(HTTP.SERVER_ERROR);
    });

    await test.step('None of the refused requests created a booking: the family holds only the accepted ones', async () => {
      const ids = await bookings.search({ lastname: family });
      // Accepted: baseline, NoNeeds, Trim, Decimal, Text, Nan, Flag, Zero, One, Extra, BadDate, Reverse, empty name = 13.
      expect(ids).toHaveLength(13);
    });

    await test.step('The first accepted booking is still readable through GET /booking/{id} as JSON', async () => {
      const [first] = await bookings.search({ firstname: 'Base', lastname: family });
      verify(await api.bookings.get(first)).hasStatus(HTTP.OK).isJson();
    });
  });
});
