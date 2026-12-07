import { test, expect } from '../../src/fixtures';
import { knownDefect, verify } from '../../src/assertions/ApiAssert';
import { BookingBuilder } from '../../src/builders/BookingBuilder';
import { CONTENT_TYPE, DEFECT, HTTP, MEDIA, TAG } from '../../src/constants';
import { bookingSchema } from '../../src/schemas';
import { parseXml, toXml } from '../../src/utils/serializers';
import { uniqueFamily } from '../../src/utils/random';
import type { Booking } from '../../src/api';

type XmlBooking = { firstname: string; lastname: string; totalprice: string; depositpaid: string; bookingdates: { checkin: string; checkout: string }; additionalneeds?: string };

/** The same booking as the XML text values the server sends. */
const asXmlValues = (b: Booking): XmlBooking => ({
  firstname: b.firstname,
  lastname: b.lastname,
  totalprice: String(b.totalprice),
  depositpaid: String(b.depositpaid),
  bookingdates: { ...b.bookingdates },
  ...(b.additionalneeds !== undefined ? { additionalneeds: b.additionalneeds } : {}),
});

/**
 * RB-API-003 - Content negotiation: the same booking read and written as JSON, XML and form data,
 * the exact-match rule for the Accept header, and the side effects of an unsupported Accept on a write.
 * Requirement: RB-REQ-FMT-01
 */
test.describe('RB-API-003 Content negotiation', () => {
  test(`RB-API-003 Bookings are exchanged as JSON, XML and form data, and unsupported Accept headers answer 418 ${TAG.REGRESSION} ${TAG.CONTRACT}`, async ({
    api, bookings, authService,
  }) => {
    const family = uniqueFamily('Formats');
    const jsonBooking = new BookingBuilder().withFirstname('Leo').forFamily(family).withPrice(260).withDeposit(true).withNeeds('Breakfast').build();
    const xmlBooking = new BookingBuilder().withFirstname('Ivy').forFamily(family).withPrice(410).withDeposit(true).withNeeds('Late checkout').build();
    const formBooking = new BookingBuilder().withFirstname('Kai').forFamily(family).withPrice(150).withDeposit(true).withoutNeeds().build();
    const teapotBooking = new BookingBuilder().withFirstname('Zed').forFamily(family).withPrice(99).build();
    let jsonId = 0;
    let xmlId = 0;
    let formId = 0;

    await test.step('Create a booking as JSON with Accept: application/json', async () => {
      jsonId = await bookings.create(jsonBooking);
    });

    await test.step('Accept: application/json returns the booking as JSON (Content-Type application/json)', async () => {
      const res = await api.bookings.get(jsonId, { accept: MEDIA.JSON });
      verify(res).hasStatus(HTTP.OK).isJson().matchesSchema(bookingSchema).bodyEquals(jsonBooking);
    });

    await test.step('Accept: */* returns the same JSON', async () => {
      verify(await api.bookings.get(jsonId, { accept: MEDIA.ANY })).hasStatus(HTTP.OK).isJson().bodyEquals(jsonBooking);
    });

    await test.step('Accept: application/xml returns an XML document with root <booking>', async () => {
      const res = await api.bookings.get(jsonId, { accept: MEDIA.XML });
      verify(res).hasStatus(HTTP.OK);
      expect(res.text).toMatch(/^<\?xml version='1\.0'\?>\s*<booking>/);
    });

    await test.step('The XML booking holds the same values as the JSON booking (numbers and booleans as text)', async () => {
      const res = await api.bookings.get(jsonId, { accept: MEDIA.XML });
      expect(parseXml<{ booking: XmlBooking }>(res.text).booking).toEqual(asXmlValues(jsonBooking));
    });

    await test.step('The XML response is labelled Content-Type text/html (server quirk)', async () => {
      verify(await api.bookings.get(jsonId, { accept: MEDIA.XML })).hasContentType(CONTENT_TYPE.XML_AS_HTML);
      knownDefect(DEFECT.XML_CONTENT_TYPE);
    });

    await test.step('Accept: text/plain answers 418 I\'m a Teapot', async () => {
      verify(await api.bookings.get(jsonId, { accept: MEDIA.TEXT })).isError(HTTP.TEAPOT);
    });

    await test.step('Accept: text/html answers 418', async () => {
      verify(await api.bookings.get(jsonId, { accept: MEDIA.HTML })).isError(HTTP.TEAPOT);
    });

    await test.step('A list "application/json, text/plain" answers 418: the Accept header must match exactly', async () => {
      verify(await api.bookings.get(jsonId, { accept: 'application/json, text/plain' })).isError(HTTP.TEAPOT);
    });

    await test.step('"application/json; charset=utf-8" also answers 418 (parameters are not understood)', async () => {
      verify(await api.bookings.get(jsonId, { accept: 'application/json; charset=utf-8' })).isError(HTTP.TEAPOT);
    });

    await test.step('Create a booking from an XML body (Content-Type text/xml) with Accept application/xml', async () => {
      const res = await bookings.createRaw(xmlBooking, { format: 'xml', accept: MEDIA.XML });
      verify(res).hasStatus(HTTP.OK);
      expect(res.text).toContain('<created-booking>');
      xmlId = Number(parseXml<{ 'created-booking': { bookingid: string } }>(res.text)['created-booking'].bookingid);
      bookings.track(xmlId);
    });

    await test.step('The <created-booking> holds a numeric bookingid and the booking values', async () => {
      expect(Number.isInteger(xmlId) && xmlId > 0, `bookingid ${xmlId}`).toBe(true);
      const res = await api.bookings.get(xmlId, { accept: MEDIA.XML });
      expect(parseXml<{ booking: XmlBooking }>(res.text).booking).toEqual(asXmlValues(xmlBooking));
    });

    await test.step('The XML-created booking read as JSON has the same values with real number and boolean types', async () => {
      await bookings.expectBooking(xmlId, xmlBooking);
    });

    await test.step('An XML body sent as Content-Type application/xml is refused with 500 (only text/xml is read)', async () => {
      const res = await bookings.createRaw(undefined, { raw: { body: toXml('booking', xmlBooking as never), contentType: MEDIA.XML } });
      verify(res).isError(HTTP.SERVER_ERROR);
    });

    await test.step('Create a booking from a form body (application/x-www-form-urlencoded): JSON response', async () => {
      const res = await bookings.createRaw(formBooking, { format: 'form' });
      verify(res).hasStatus(HTTP.OK).isJson();
      formId = res.body.bookingid;
      expect(res.body.booking).toEqual(formBooking);
    });

    await test.step('The form-created booking reads back with totalprice as a number and depositpaid as a boolean', async () => {
      await bookings.expectBooking(formId, formBooking);
    });

    await test.step('Replace the XML booking with an XML body and Accept application/xml (PUT)', async () => {
      const update = { ...xmlBooking, totalprice: 455, additionalneeds: 'Airport transfer' };
      const res = await api.bookings.update(xmlId, update, await authService.tokenAuth(), { format: 'xml', accept: MEDIA.XML });
      verify(res).hasStatus(HTTP.OK);
      expect(parseXml<{ booking: XmlBooking }>(res.text).booking).toEqual(asXmlValues(update));
    });

    await test.step('GET as JSON shows the XML update', async () => {
      await bookings.expectBooking(xmlId, { ...xmlBooking, totalprice: 455, additionalneeds: 'Airport transfer' });
    });

    await test.step('POST with Accept: text/plain answers 418 I\'m a Teapot', async () => {
      verify(await api.bookings.create(teapotBooking, { accept: MEDIA.TEXT })).isError(HTTP.TEAPOT);
    });

    await test.step('...but the booking was saved anyway: a search by name finds exactly one new id', async () => {
      const ids = await bookings.search({ firstname: 'Zed', lastname: family });
      expect(ids).toHaveLength(1);
      bookings.track(ids[0]);
      await bookings.expectBooking(ids[0], teapotBooking);
      knownDefect(DEFECT.WRITE_THEN_418);
    });

    await test.step('All four bookings of the family are found by surname, then deleted (201 each)', async () => {
      const ids = await bookings.search({ lastname: family });
      expect(ids).toHaveLength(4);
      expect(ids).toEqual(expect.arrayContaining([jsonId, xmlId, formId]));
      const auth = authService.basicAuth();
      for (const id of ids) verify(await api.bookings.remove(id, auth)).isError(HTTP.CREATED);
      await bookings.expectSearch({ lastname: family }, []);
    });
  });
});
