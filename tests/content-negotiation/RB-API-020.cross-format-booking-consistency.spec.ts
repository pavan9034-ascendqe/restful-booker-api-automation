import { test, expect } from '../../src/fixtures';
import { knownDefect, verify } from '../../src/assertions/ApiAssert';
import { BookingBuilder } from '../../src/builders/BookingBuilder';
import { DEFECT, HTTP, MEDIA, TAG } from '../../src/constants';
import { Auth } from '../../src/auth/AuthStrategy';
import type { Booking } from '../../src/api';
import { parseXml } from '../../src/utils/serializers';
import { uniqueFamily } from '../../src/utils/random';

type XmlBooking = {
  firstname: string;
  lastname: string;
  totalprice: string;
  depositpaid: string;
  bookingdates: { checkin: string; checkout: string };
  additionalneeds?: string;
};

const asXmlValues = (booking: Booking): XmlBooking => ({
  firstname: booking.firstname,
  lastname: booking.lastname,
  totalprice: String(booking.totalprice),
  depositpaid: String(booking.depositpaid),
  bookingdates: { ...booking.bookingdates },
  ...(booking.additionalneeds !== undefined ? { additionalneeds: booking.additionalneeds } : {}),
});

test.describe('RB-API-020 Cross-format booking consistency', () => {
  test(`RB-API-020 One booking reads consistently across JSON, XML and form updates ${TAG.REGRESSION} ${TAG.CONTRACT}`, async ({
    api, bookings, authService,
  }) => {
    const family = uniqueFamily('Search');
    const initialBooking = new BookingBuilder()
      .withFirstname('Rhea')
      .forFamily(family)
      .withPrice(615)
      .withDeposit(true)
      .withDates('2033-04-01', '2033-04-06')
      .withNeeds('Breakfast')
      .build();
    const xmlCreatedBooking = new BookingBuilder()
      .withFirstname('Xena')
      .forFamily(family)
      .withPrice(120)
      .withDeposit(true)
      .withDates('2033-04-10', '2033-04-11')
      .withoutNeeds()
      .build();
    const formCreatedBooking = new BookingBuilder()
      .withFirstname('Fay')
      .forFamily(family)
      .withPrice(95)
      .withDeposit(true)
      .withDates('2033-04-12', '2033-04-13')
      .withNeeds('Cot')
      .build();

    let tokenAuth = Auth.none();
    let mainId = 0;
    let xmlId = 0;
    let formId = 0;

    await test.step('Authenticate and obtain a token for cookie-authenticated changes', async () => {
      tokenAuth = Auth.cookie(await authService.login());
    });

    await test.step('Create the main booking as JSON and confirm the 200 response', async () => {
      mainId = await bookings.create(initialBooking);
    });

    await test.step('Read the main booking as JSON and confirm it equals the submitted booking', async () => {
      const response = await api.bookings.get(mainId, { accept: MEDIA.JSON });
      verify(response).hasStatus(HTTP.OK).isJson().bodyEquals(initialBooking);
    });

    await test.step('Read the main booking with Accept */* and confirm it equals the JSON booking', async () => {
      const response = await api.bookings.get(mainId, { accept: MEDIA.ANY });
      verify(response).hasStatus(HTTP.OK).isJson().bodyEquals(initialBooking);
    });

    await test.step('Read the main booking as XML and compare all values as text', async () => {
      const response = await api.bookings.get(mainId, { accept: MEDIA.XML });
      verify(response).hasStatus(HTTP.OK);
      expect(parseXml<{ booking: XmlBooking }>(response.text).booking).toEqual(asXmlValues(initialBooking));
    });

    await test.step('Replace the main booking using an XML PUT and confirm the JSON response', async () => {
      const xmlUpdate: Booking = {
        ...initialBooking,
        firstname: 'Rhea-X',
        totalprice: 640,
        depositpaid: false,
        additionalneeds: 'Sea view',
      };
      const response = await api.bookings.update(mainId, xmlUpdate, tokenAuth, {
        format: 'xml',
        accept: MEDIA.JSON,
      });
      verify(response).hasStatus(HTTP.OK).isJson();
      expect(response.body).toMatchObject({ firstname: 'Rhea-X', totalprice: 640, additionalneeds: 'Sea view' });
      knownDefect(DEFECT.DEPOSIT_STRING);
    });

    const afterXmlPut: Booking = {
      ...initialBooking,
      firstname: 'Rhea-X',
      totalprice: 640,
      depositpaid: true,
      additionalneeds: 'Sea view',
    };

    await test.step('Read after XML PUT as XML and confirm the stored values', async () => {
      const response = await api.bookings.get(mainId, { accept: MEDIA.XML });
      verify(response).hasStatus(HTTP.OK);
      expect(parseXml<{ booking: XmlBooking }>(response.text).booking).toEqual(asXmlValues(afterXmlPut));
    });

    await test.step('Read after XML PUT as JSON and confirm the RB-DEF-06 deposit behavior', async () => {
      const response = await api.bookings.get(mainId, { accept: MEDIA.JSON });
      verify(response).hasStatus(HTTP.OK).isJson();
      expect(response.body).toEqual(afterXmlPut);
      knownDefect(DEFECT.DEPOSIT_STRING);
    });

    await test.step('PATCH totalprice with a form body and confirm the XML response contains text 700', async () => {
      const response = await api.bookings.partialUpdate(mainId, { totalprice: 700 }, tokenAuth, {
        format: 'form',
        accept: MEDIA.XML,
      });
      verify(response).hasStatus(HTTP.OK);
      expect(parseXml<{ booking: XmlBooking }>(response.text).booking.totalprice).toBe('700');
    });

    const afterFormPatch: Booking = { ...afterXmlPut, totalprice: 700 };

    await test.step('Read after form PATCH as JSON and confirm totalprice is numeric 700', async () => {
      const response = await api.bookings.get(mainId, { accept: MEDIA.JSON });
      verify(response).hasStatus(HTTP.OK).isJson();
      expect(response.body).toEqual(afterFormPatch);
      expect(typeof response.body.totalprice).toBe('number');
    });

    await test.step('PATCH additionalneeds with JSON and Accept */*', async () => {
      const response = await api.bookings.partialUpdate(mainId, { additionalneeds: 'Parking' }, tokenAuth, {
        format: 'json',
        accept: MEDIA.ANY,
      });
      verify(response).hasStatus(HTTP.OK).isJson();
      expect(response.body).toMatchObject({ additionalneeds: 'Parking' });
    });

    const finalMainBooking: Booking = { ...afterFormPatch, additionalneeds: 'Parking' };

    await test.step('Read after JSON PATCH as XML and confirm it equals the current JSON state as text', async () => {
      const jsonResponse = await api.bookings.get(mainId, { accept: MEDIA.JSON });
      const xmlResponse = await api.bookings.get(mainId, { accept: MEDIA.XML });
      verify(jsonResponse).hasStatus(HTTP.OK).isJson().bodyEquals(finalMainBooking);
      verify(xmlResponse).hasStatus(HTTP.OK);
      expect(parseXml<{ booking: XmlBooking }>(xmlResponse.text).booking).toEqual(asXmlValues(jsonResponse.body));
    });

    await test.step('Create Xena as XML and confirm JSON retains number and boolean types', async () => {
      const response = await bookings.createRaw(xmlCreatedBooking, { format: 'xml', accept: MEDIA.XML });
      verify(response).hasStatus(HTTP.OK);
      expect(response.text).toContain('<created-booking>');
      xmlId = Number(parseXml<{ 'created-booking': { bookingid: string } }>(response.text)['created-booking'].bookingid);
      expect(Number.isInteger(xmlId) && xmlId > 0).toBe(true);
      bookings.track(xmlId);
      await bookings.expectBooking(xmlId, xmlCreatedBooking);
    });

    await test.step('Create Fay as form data and confirm the XML read matches every value as text', async () => {
      const response = await bookings.createRaw(formCreatedBooking, { format: 'form', accept: MEDIA.JSON });
      verify(response).hasStatus(HTTP.OK).isJson();
      formId = response.body.bookingid;
      await bookings.expectBooking(formId, formCreatedBooking);
      const xmlResponse = await api.bookings.get(formId, { accept: MEDIA.XML });
      verify(xmlResponse).hasStatus(HTTP.OK);
      expect(parseXml<{ booking: XmlBooking }>(xmlResponse.text).booking).toEqual(asXmlValues(formCreatedBooking));
    });

    await test.step('Search by the unique surname and confirm exactly the three owned booking IDs', async () => {
      await bookings.expectSearch({ lastname: family }, [mainId, xmlId, formId]);
    });

    await test.step('For each booking, compare every JSON and XML field with XML values represented as text', async () => {
      const records: Array<{ id: number; expected: Booking }> = [
        { id: mainId, expected: finalMainBooking },
        { id: xmlId, expected: xmlCreatedBooking },
        { id: formId, expected: formCreatedBooking },
      ];
      for (const { id, expected } of records) {
        const jsonResponse = await api.bookings.get(id, { accept: MEDIA.JSON });
        const xmlResponse = await api.bookings.get(id, { accept: MEDIA.XML });
        verify(jsonResponse).hasStatus(HTTP.OK).isJson().bodyEquals(expected);
        verify(xmlResponse).hasStatus(HTTP.OK);
        expect(parseXml<{ booking: XmlBooking }>(xmlResponse.text).booking).toEqual(asXmlValues(jsonResponse.body));
      }
    });

    await test.step('Confirm Xena XML omits the optional additionalneeds element', async () => {
      const response = await api.bookings.get(xmlId, { accept: MEDIA.XML });
      verify(response).hasStatus(HTTP.OK);
      expect(parseXml<{ booking: XmlBooking }>(response.text).booking.additionalneeds).toBeUndefined();
      expect(response.text).not.toContain('<additionalneeds>');
    });

    await test.step('Confirm the final main-booking XML has depositpaid true and totalprice text 700', async () => {
      const response = await api.bookings.get(mainId, { accept: MEDIA.XML });
      verify(response).hasStatus(HTTP.OK);
      const xmlBooking = parseXml<{ booking: XmlBooking }>(response.text).booking;
      expect(xmlBooking.depositpaid).toBe('true');
      expect(xmlBooking.totalprice).toBe('700');
    });

    await test.step('Delete all three owned bookings using cookie, Basic, and cookie authentication', async () => {
      verify(await api.bookings.remove(mainId, tokenAuth)).isError(HTTP.CREATED);
      verify(await api.bookings.remove(xmlId, authService.basicAuth())).isError(HTTP.CREATED);
      verify(await api.bookings.remove(formId, tokenAuth)).isError(HTTP.CREATED);
    });

    await test.step('Confirm JSON and XML reads of all three deleted bookings return exact 404 Not Found responses', async () => {
      for (const id of [mainId, xmlId, formId]) {
        verify(await api.bookings.get(id, { accept: MEDIA.JSON })).isError(HTTP.NOT_FOUND);
        verify(await api.bookings.get(id, { accept: MEDIA.XML })).isError(HTTP.NOT_FOUND);
      }
    });
  });
});
