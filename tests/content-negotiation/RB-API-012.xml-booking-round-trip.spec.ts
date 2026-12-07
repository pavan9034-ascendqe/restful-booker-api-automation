import { test, expect } from '../../src/fixtures';
import { knownDefect, verify } from '../../src/assertions/ApiAssert';
import { Auth, type AuthStrategy } from '../../src/auth/AuthStrategy';
import { BookingBuilder } from '../../src/builders/BookingBuilder';
import { CONTENT_TYPE, DEFECT, HTTP, MEDIA, TAG } from '../../src/constants';
import type { Booking } from '../../src/api';
import { parseXml } from '../../src/utils/serializers';
import { uniqueFamily } from '../../src/utils/random';

/** XML represents every booking field as text, including values that are typed in JSON. */
const asXmlValues = (booking: Booking) => ({
  firstname: booking.firstname,
  lastname: booking.lastname,
  totalprice: String(booking.totalprice),
  depositpaid: String(booking.depositpaid),
  bookingdates: { ...booking.bookingdates },
  ...(booking.additionalneeds !== undefined ? { additionalneeds: booking.additionalneeds } : {}),
});

test.describe('RB-API-012 XML booking round trip', () => {
  test(`RB-API-012 XML booking bodies and responses round-trip with XML-specific rules ${TAG.REGRESSION} ${TAG.CONTRACT}`, async ({
    api, bookings, authService,
  }) => {
    const family = uniqueFamily('Search');
    const mainBooking = new BookingBuilder().withFirstname('Nora').forFamily(family).withPrice(275).withDeposit(true)
      .withDates('2032-04-01', '2032-04-05').withNeeds('Breakfast').build();
    const falsyBooking = new BookingBuilder().withFirstname('Falsy').forFamily(family).withPrice(275).withDeposit(false)
      .withDates('2032-04-01', '2032-04-05').withNeeds('Breakfast').build();
    const plainBooking = new BookingBuilder().withFirstname('Plain').forFamily(family).withPrice(275).withDeposit(true)
      .withDates('2032-04-01', '2032-04-05').withoutNeeds().build();
    const specialBooking = new BookingBuilder().withFirstname("O'Brien & Co").forFamily(family).withPrice(275).withDeposit(true)
      .withDates('2032-04-01', '2032-04-05').withNeeds('Breakfast').build();
    let auth!: AuthStrategy;
    let mainId = 0;
    let falsyId = 0;
    let plainId = 0;
    let specialId = 0;
    let createdXml = '';

    await test.step('Authenticate with JSON credentials and receive a token', async () => {
      const token = await authService.login('json');
      expect(token).toMatch(/^[0-9a-f]{15}$/);
      auth = Auth.cookie(token);
    });

    await test.step('Create the main booking with an XML body and request an XML response', async () => {
      const response = await bookings.createRaw(mainBooking, { format: 'xml', accept: MEDIA.XML });
      verify(response).hasStatus(HTTP.OK);
      expect(response.text).toMatch(/^<\?xml version='1\.0'\?>\s*<created-booking>/);
      createdXml = response.text;
    });

    await test.step('Parse the created-booking response and verify its positive id and text-valued booking fields', async () => {
      const created = parseXml<{ 'created-booking': { bookingid: string; booking: Record<string, unknown> } }>(createdXml)['created-booking'];
      mainId = Number(created.bookingid);
      expect(Number.isInteger(mainId) && mainId > 0).toBe(true);
      expect(created.booking).toEqual(asXmlValues(mainBooking));
      bookings.track(mainId);
    });

    await test.step('GET the created booking as XML with a declaration followed by the booking root', async () => {
      const response = await api.bookings.get(mainId, { accept: MEDIA.XML });
      verify(response).hasStatus(HTTP.OK);
      expect(response.text).toMatch(/^<\?xml version='1\.0'\?>\s*<booking>/);
      expect(parseXml<{ booking: Record<string, unknown> }>(response.text).booking).toEqual(asXmlValues(mainBooking));
    });

    await test.step('Verify the XML response Content-Type is text/html with UTF-8 charset', async () => {
      verify(await api.bookings.get(mainId, { accept: MEDIA.XML })).hasContentType(CONTENT_TYPE.XML_AS_HTML);
      knownDefect(DEFECT.XML_CONTENT_TYPE);
    });

    await test.step('GET the main booking as JSON and preserve numeric and boolean types', async () => {
      const response = await api.bookings.get(mainId, { accept: MEDIA.JSON });
      verify(response).hasStatus(HTTP.OK).isJson();
      expect(response.body.totalprice).toBe(275);
      expect(typeof response.body.totalprice).toBe('number');
      expect(response.body.depositpaid).toBe(true);
      expect(typeof response.body.depositpaid).toBe('boolean');
    });

    await test.step('Create an XML booking with depositpaid false and verify the stored value is true', async () => {
      const response = await bookings.createRaw(falsyBooking, { format: 'xml', accept: MEDIA.JSON });
      verify(response).hasStatus(HTTP.OK).isJson();
      falsyId = response.body.bookingid;
      expect(response.body.booking).toEqual({ ...falsyBooking, depositpaid: true });
      knownDefect(DEFECT.DEPOSIT_STRING);
    });

    await test.step('Create an XML booking without additionalneeds and verify JSON omits that key', async () => {
      const response = await bookings.createRaw(plainBooking, { format: 'xml', accept: MEDIA.JSON });
      verify(response).hasStatus(HTTP.OK).isJson();
      plainId = response.body.bookingid;
      expect(response.body.booking).toEqual(plainBooking);
      expect('additionalneeds' in response.body.booking).toBe(false);
    });

    await test.step('Reject an otherwise valid XML booking that omits lastname with 500', async () => {
      const { lastname: _lastname, ...withoutLastname } = mainBooking;
      verify(await bookings.createRaw(withoutLastname, { format: 'xml', accept: MEDIA.JSON })).isError(HTTP.SERVER_ERROR);
    });

    await test.step('Reject an XML request whose Content-Type is application/xml with 500', async () => {
      verify(await bookings.createRaw(undefined, {
        accept: MEDIA.JSON,
        raw: { body: '<booking><firstname>Nora</firstname></booking>', contentType: MEDIA.XML },
      })).isError(HTTP.SERVER_ERROR);
    });

    await test.step('Reject an XML request whose Content-Type includes a charset parameter with 500', async () => {
      verify(await bookings.createRaw(undefined, {
        accept: MEDIA.JSON,
        raw: { body: '<booking><firstname>Nora</firstname></booking>', contentType: 'text/xml; charset=utf-8' },
      })).isError(HTTP.SERVER_ERROR);
    });

    await test.step('Reject an otherwise valid XML document with the wrong reservation root with 500', async () => {
      verify(await bookings.createRaw(undefined, {
        accept: MEDIA.JSON,
        raw: { body: `<reservation><firstname>Nora</firstname><lastname>${family}</lastname><totalprice>275</totalprice><depositpaid>true</depositpaid><bookingdates><checkin>2032-04-01</checkin><checkout>2032-04-05</checkout></bookingdates></reservation>`, contentType: MEDIA.TEXT_XML },
      })).isError(HTTP.SERVER_ERROR);
    });

    await test.step('Reject malformed XML with 400 Bad Request and its exact text body', async () => {
      verify(await bookings.createRaw(undefined, {
        accept: MEDIA.JSON,
        raw: { body: '<booking><firstname>Nora</firstname', contentType: MEDIA.TEXT_XML },
      })).isError(HTTP.BAD_REQUEST);
    });

    await test.step('Replace the main booking with XML and verify updated XML price and additionalneeds', async () => {
      const update = { ...mainBooking, totalprice: 300, additionalneeds: 'Sea view' };
      const response = await api.bookings.update(mainId, update, auth, { format: 'xml', accept: MEDIA.XML });
      verify(response).hasStatus(HTTP.OK);
      expect(parseXml<{ booking: Record<string, unknown> }>(response.text).booking).toEqual(asXmlValues(update));
    });

    await test.step('Reject XML PUT without totalprice with 400', async () => {
      const { totalprice: _totalprice, ...withoutTotalprice } = { ...mainBooking, totalprice: 300, additionalneeds: 'Sea view' };
      verify(await api.bookings.update(mainId, withoutTotalprice, auth, { format: 'xml', accept: MEDIA.JSON })).isError(HTTP.BAD_REQUEST);
    });

    await test.step('PATCH only additionalneeds as XML and verify all other main booking fields stay unchanged', async () => {
      const expected = { ...mainBooking, totalprice: 300, additionalneeds: 'Quiet room' };
      const response = await api.bookings.partialUpdate(mainId, { additionalneeds: 'Quiet room' }, auth, { format: 'xml', accept: MEDIA.JSON });
      verify(response).hasStatus(HTTP.OK).isJson().bodyEquals(expected);
    });

    await test.step('PATCH both nested booking dates as XML and verify the changed dates', async () => {
      const bookingdates = { checkin: '2032-04-10', checkout: '2032-04-12' };
      const response = await api.bookings.partialUpdate(mainId, { bookingdates }, auth, { format: 'xml', accept: MEDIA.JSON });
      verify(response).hasStatus(HTTP.OK).isJson();
      expect(response.body).toEqual({ ...mainBooking, totalprice: 300, additionalneeds: 'Quiet room', bookingdates });
    });

    await test.step('Create an XML booking with escaped apostrophe and ampersand characters', async () => {
      const response = await bookings.createRaw(specialBooking, { format: 'xml', accept: MEDIA.JSON });
      verify(response).hasStatus(HTTP.OK).isJson();
      specialId = response.body.bookingid;
      expect(response.body.booking.firstname).toBe("O'Brien & Co");
    });

    await test.step('Verify XML escapes ampersand and JSON returns the plain firstname', async () => {
      const xmlResponse = await api.bookings.get(specialId, { accept: MEDIA.XML });
      verify(xmlResponse).hasStatus(HTTP.OK);
      expect(xmlResponse.text).toMatch(/^<\?xml version='1\.0'\?>\s*<booking>/);
      expect(xmlResponse.text).toContain('&amp;');
      expect(parseXml<{ booking: { firstname: string } }>(xmlResponse.text).booking.firstname).toBe("O'Brien & Co");
      const jsonResponse = await api.bookings.get(specialId, { accept: MEDIA.JSON });
      verify(jsonResponse).hasStatus(HTTP.OK).isJson();
      expect(jsonResponse.body.firstname).toBe("O'Brien & Co");
    });

    await test.step('Search by the run-unique lastname and find exactly the four accepted XML bookings', async () => {
      const ids = await bookings.search({ lastname: family });
      const acceptedIds = [mainId, falsyId, plainId, specialId];
      expect(ids).toHaveLength(4);
      expect([...ids].sort((a, b) => a - b)).toEqual([...acceptedIds].sort((a, b) => a - b));
    });

    await test.step('Delete all four bookings with 201 responses and verify the main XML GET is gone', async () => {
      for (const id of [mainId, falsyId, plainId, specialId]) {
        verify(await api.bookings.remove(id, authService.basicAuth())).isError(HTTP.CREATED);
      }
      const missing = await api.bookings.get(mainId, { accept: MEDIA.XML });
      verify(missing).isError(HTTP.NOT_FOUND);
      expect(missing.headers['content-type']).toBe('text/plain; charset=utf-8');
      expect(missing.text).toBe('Not Found');
    });
  });
});
