import { test, expect } from '../../src/fixtures';
import { knownDefect, verify } from '../../src/assertions/ApiAssert';
import { BookingBuilder } from '../../src/builders/BookingBuilder';
import { Auth, type AuthStrategy } from '../../src/auth/AuthStrategy';
import { DEFECT, HTTP, MEDIA, TAG } from '../../src/constants';
import { createdBookingSchema } from '../../src/schemas';
import { toForm } from '../../src/utils/serializers';
import { uniqueFamily } from '../../src/utils/random';
import type { Booking } from '../../src/api';

const URLENCODED_RESPONSE = 'formurlencoded is not a function';

/**
 * RB-API-013 - Form-encoded request bodies for auth and booking lifecycle operations,
 * including conversion, encoding edge cases, content negotiation and known server defects.
 * Requirement: RB-REQ-FMT-03
 */
test.describe('RB-API-013 Form-encoded booking bodies', () => {
  test(`RB-API-013 urlencoded login, create, replace, patch and response negotiation ${TAG.REGRESSION} ${TAG.CONTRACT}`, async ({
    api, bookings, authService,
  }) => {
    const family = uniqueFamily('Search');
    const mainBooking: Booking = new BookingBuilder()
      .withFirstname('Lena')
      .forFamily(family)
      .withPrice(300)
      .withDeposit(true)
      .withDates('2032-05-01', '2032-05-04')
      .withNeeds('Breakfast')
      .build();
    const falseBooking: Booking = new BookingBuilder()
      .withFirstname('False')
      .forFamily(family)
      .withPrice(301)
      .withDeposit(true)
      .withDates('2032-05-01', '2032-05-04')
      .withoutNeeds()
      .build();
    const emptyBooking: Booking = new BookingBuilder()
      .withFirstname('Empty')
      .forFamily(family)
      .withPrice(302)
      .withDeposit(false)
      .withDates('2032-05-01', '2032-05-04')
      .withoutNeeds()
      .build();
    const noNeedsBooking: Booking = new BookingBuilder()
      .withFirstname('NoNeeds')
      .forFamily(family)
      .withPrice(303)
      .withDeposit(true)
      .withDates('2032-05-01', '2032-05-04')
      .withoutNeeds()
      .build();
    const maryBooking: Booking = new BookingBuilder()
      .withFirstname('Mary Ann')
      .forFamily(family)
      .withPrice(304)
      .withDeposit(true)
      .withDates('2032-05-01', '2032-05-04')
      .withoutNeeds()
      .build();
    const trimBooking: Booking = new BookingBuilder()
      .withFirstname('Trim')
      .forFamily(family)
      .withPrice(305)
      .withDeposit(true)
      .withDates('2032-05-01', '2032-05-04')
      .withoutNeeds()
      .build();
    const hiddenBooking: Booking = new BookingBuilder()
      .withFirstname('Hidden')
      .forFamily(family)
      .withPrice(306)
      .withDeposit(true)
      .withDates('2032-05-01', '2032-05-04')
      .withoutNeeds()
      .build();
    let tokenAuth!: AuthStrategy;
    let mainId = 0;
    let falseId = 0;
    let emptyId = 0;
    let noNeedsId = 0;
    let maryId = 0;
    let trimId = 0;
    let hiddenId = 0;

    await test.step('POST /auth with an urlencoded body returns a 15-hex token', async () => {
      const token = await authService.login('form');
      expect(token).toMatch(/^[0-9a-f]{15}$/);
      tokenAuth = Auth.cookie(token);
    });

    await test.step('Create the main booking using form data and bracket-notation booking dates', async () => {
      const res = await bookings.createRaw(undefined, {
        raw: { body: toForm(mainBooking as never), contentType: MEDIA.FORM },
      });
      verify(res).hasStatus(HTTP.OK).isJson().matchesSchema(createdBookingSchema).respondsWithinSla();
      expect(res.body.booking).toEqual(mainBooking);
      mainId = res.body.bookingid;
    });

    await test.step('The form text values are converted to typed fields and bracket dates are stored', async () => {
      await bookings.expectBooking(mainId, mainBooking);
    });

    await test.step('Form depositpaid=false is stored as true (RB-DEF-06)', async () => {
      const body = `firstname=False&lastname=${family}&totalprice=301&depositpaid=false&bookingdates%5Bcheckin%5D=2032-05-01&bookingdates%5Bcheckout%5D=2032-05-04`;
      const res = await bookings.createRaw(undefined, { raw: { body, contentType: MEDIA.FORM } });
      verify(res).hasStatus(HTTP.OK).isJson().matchesSchema(createdBookingSchema);
      falseId = res.body.bookingid;
      await bookings.expectBooking(falseId, falseBooking);
      knownDefect(DEFECT.DEPOSIT_STRING);
    });

    await test.step('An empty form depositpaid value is stored as false', async () => {
      const body = `firstname=Empty&lastname=${family}&totalprice=302&depositpaid=&bookingdates%5Bcheckin%5D=2032-05-01&bookingdates%5Bcheckout%5D=2032-05-04`;
      const res = await bookings.createRaw(undefined, { raw: { body, contentType: MEDIA.FORM } });
      verify(res).hasStatus(HTTP.OK).isJson().matchesSchema(createdBookingSchema);
      emptyId = res.body.bookingid;
      await bookings.expectBooking(emptyId, emptyBooking);
    });

    await test.step('A form booking without additionalneeds omits that response key', async () => {
      const res = await bookings.createRaw(noNeedsBooking, { format: 'form' });
      verify(res).hasStatus(HTTP.OK).isJson().matchesSchema(createdBookingSchema);
      noNeedsId = res.body.bookingid;
      expect(res.body.booking).toEqual(noNeedsBooking);
      expect(res.body.booking).not.toHaveProperty('additionalneeds');
      await bookings.expectBooking(noNeedsId, noNeedsBooking);
    });

    await test.step('A form missing bookingdates[checkout] answers 500 Internal Server Error', async () => {
      const body = `firstname=MissingCheckout&lastname=${family}&totalprice=307&depositpaid=true&bookingdates%5Bcheckin%5D=2032-05-01`;
      verify(await bookings.createRaw(undefined, { raw: { body, contentType: MEDIA.FORM } })).isError(HTTP.SERVER_ERROR);
    });

    await test.step('Flat checkin and checkout form keys without bookingdates brackets answer 500', async () => {
      const body = `firstname=FlatDates&lastname=${family}&totalprice=308&depositpaid=true&checkin=2032-05-01&checkout=2032-05-04`;
      verify(await bookings.createRaw(undefined, { raw: { body, contentType: MEDIA.FORM } })).isError(HTTP.SERVER_ERROR);
    });

    await test.step('A plus sign in firstname decodes to a space', async () => {
      const body = `firstname=Mary+Ann&lastname=${family}&totalprice=304&depositpaid=true&bookingdates%5Bcheckin%5D=2032-05-01&bookingdates%5Bcheckout%5D=2032-05-04`;
      const res = await bookings.createRaw(undefined, { raw: { body, contentType: MEDIA.FORM } });
      verify(res).hasStatus(HTTP.OK).isJson().matchesSchema(createdBookingSchema);
      maryId = res.body.bookingid;
      await bookings.expectBooking(maryId, maryBooking);
    });

    await test.step('Percent-encoded surrounding spaces in firstname are trimmed', async () => {
      const body = `firstname=%20Trim%20&lastname=${family}&totalprice=305&depositpaid=true&bookingdates%5Bcheckin%5D=2032-05-01&bookingdates%5Bcheckout%5D=2032-05-04`;
      const res = await bookings.createRaw(undefined, { raw: { body, contentType: MEDIA.FORM } });
      verify(res).hasStatus(HTTP.OK).isJson().matchesSchema(createdBookingSchema);
      trimId = res.body.bookingid;
      await bookings.expectBooking(trimId, trimBooking);
    });

    await test.step('PUT replaces the main booking using an urlencoded body and token cookie', async () => {
      const update: Booking = { ...mainBooking, totalprice: 350, additionalneeds: 'Late checkout' };
      const res = await api.bookings.update(mainId, update, tokenAuth, {
        raw: { body: toForm(update as never), contentType: MEDIA.FORM },
      });
      verify(res).hasStatus(HTTP.OK).isJson().bodyMatches({ totalprice: 350, additionalneeds: 'Late checkout' });
      await bookings.expectBooking(mainId, update);
    });

    await test.step('PUT with an urlencoded body missing lastname answers 400 Bad Request', async () => {
      const body = `firstname=Lena&totalprice=350&depositpaid=true&bookingdates%5Bcheckin%5D=2032-05-01&bookingdates%5Bcheckout%5D=2032-05-04`;
      verify(await api.bookings.update(mainId, undefined, tokenAuth, { raw: { body, contentType: MEDIA.FORM } })).isError(HTTP.BAD_REQUEST);
    });

    await test.step('PATCH totalprice=0 using form data returns the updated price', async () => {
      const res = await api.bookings.partialUpdate(mainId, { totalprice: 0 }, tokenAuth, {
        raw: { body: toForm({ totalprice: 0 }), contentType: MEDIA.FORM },
      });
      verify(res).hasStatus(HTTP.OK).isJson().bodyMatches({ totalprice: 0 });
      await bookings.expectBooking(mainId, { ...mainBooking, totalprice: 0, additionalneeds: 'Late checkout' });
    });

    await test.step('PATCH additionalneeds with a plus-space value returns Sea view', async () => {
      const res = await api.bookings.partialUpdate(mainId, { additionalneeds: 'Sea view' }, tokenAuth, {
        raw: { body: toForm({ additionalneeds: 'Sea view' }), contentType: MEDIA.FORM },
      });
      verify(res).hasStatus(HTTP.OK).isJson().bodyMatches({ additionalneeds: 'Sea view' });
      await bookings.expectBooking(mainId, { ...mainBooking, totalprice: 0, additionalneeds: 'Sea view' });
    });

    await test.step('GET with Accept application/x-www-form-urlencoded returns the exact known defect text', async () => {
      const res = await api.bookings.get(mainId, { accept: MEDIA.FORM });
      verify(res).hasStatus(HTTP.OK).textEquals(URLENCODED_RESPONSE);
      knownDefect(DEFECT.FORMURLENCODED_RESPONSE);
    });

    await test.step('POST with the urlencoded Accept returns defect text but still creates the booking', async () => {
      const res = await bookings.createRaw(hiddenBooking, { format: 'form', accept: MEDIA.FORM });
      verify(res).hasStatus(HTTP.OK).textEquals(URLENCODED_RESPONSE);
      knownDefect(DEFECT.FORMURLENCODED_RESPONSE);
      const ids = await bookings.search({ firstname: 'Hidden', lastname: family });
      expect(ids).toHaveLength(1);
      hiddenId = ids[0];
      bookings.track(hiddenId);
      await bookings.expectBooking(hiddenId, hiddenBooking);
    });

    await test.step('The final JSON state of the main booking matches the expected update and patches', async () => {
      await bookings.expectBooking(mainId, {
        firstname: 'Lena',
        lastname: family,
        totalprice: 0,
        depositpaid: true,
        bookingdates: { checkin: '2032-05-01', checkout: '2032-05-04' },
        additionalneeds: 'Sea view',
      });
    });

    await test.step('Form text sent with Content-Type application/json answers 400 Bad Request', async () => {
      const body = `firstname=X&lastname=${family}`;
      verify(await bookings.createRaw(undefined, { raw: { body, contentType: MEDIA.JSON } })).isError(HTTP.BAD_REQUEST);
    });

    await test.step('A JSON booking body sent as application/x-www-form-urlencoded answers 500', async () => {
      const jsonBody = JSON.stringify(mainBooking);
      verify(await bookings.createRaw(undefined, { raw: { body: jsonBody, contentType: MEDIA.FORM } })).isError(HTTP.SERVER_ERROR);
    });

    await test.step('The surname search contains exactly the seven accepted bookings', async () => {
      const ids = await bookings.search({ lastname: family });
      expect(ids).toHaveLength(7);
      expect(ids).toEqual(expect.arrayContaining([mainId, falseId, emptyId, noNeedsId, maryId, trimId, hiddenId]));
      const firstnames = await Promise.all(ids.map(async (id) => (await bookings.read(id)).firstname));
      expect(firstnames.sort()).toEqual(['Empty', 'False', 'Hidden', 'Lena', 'Mary Ann', 'NoNeeds', 'Trim'].sort());
    });

    await test.step('Delete every booking for the family with Basic auth and confirm the search is empty', async () => {
      const ids = await bookings.search({ lastname: family });
      expect(ids).toHaveLength(7);
      const auth = authService.basicAuth();
      for (const id of ids) verify(await api.bookings.remove(id, auth)).isError(HTTP.CREATED);
      await bookings.expectSearch({ lastname: family }, []);
    });
  });
});
