import { test, expect } from '../../src/fixtures';
import { verify } from '../../src/assertions/ApiAssert';
import { BookingBuilder } from '../../src/builders/BookingBuilder';
import { HTTP, MEDIA, TAG } from '../../src/constants';
import { bookingIdsSchema, createdBookingSchema } from '../../src/schemas';
import { uniqueFamily } from '../../src/utils/random';

/**
 * RB-API-017 - International and unusual guest names, XML escaping, exact search and trimming.
 * Requirement: RB-REQ-VAL-04
 */
test.describe('RB-API-017 International guest names', () => {
  test(`RB-API-017 Guest names round-trip, search exactly, and clean up ${TAG.REGRESSION} ${TAG.CONTRACT}`, async ({
    api, bookings, authService,
  }) => {
    const family = uniqueFamily('Search');
    const dates = ['2033-01-10', '2033-01-12'] as const;
    const ids: Record<string, number> = {};
    const makeBooking = (firstname: string) => new BookingBuilder()
      .withFirstname(firstname)
      .forFamily(family)
      .withDates(...dates)
      .build();

    await test.step('Accented name "José" is stored and returned unchanged', async () => {
      const booking = makeBooking('José');
      const res = await bookings.createRaw(booking);
      verify(res).hasStatus(HTTP.OK).isJson().matchesSchema(createdBookingSchema);
      expect(res.body.booking).toEqual(booking);
      ids.jose = res.body.bookingid;
      await bookings.expectBooking(ids.jose, booking);
    });

    await test.step('Diaeresis "Zoë" is stored unchanged', async () => {
      const booking = makeBooking('Zoë');
      const res = await bookings.createRaw(booking);
      verify(res).hasStatus(HTTP.OK).isJson().matchesSchema(createdBookingSchema);
      expect(res.body.booking).toEqual(booking);
      ids.zoe = res.body.bookingid;
      await bookings.expectBooking(ids.zoe, booking);
    });

    await test.step('Japanese "田中" is stored unchanged', async () => {
      const booking = makeBooking('田中');
      const res = await bookings.createRaw(booking);
      verify(res).hasStatus(HTTP.OK).isJson().matchesSchema(createdBookingSchema);
      expect(res.body.booking).toEqual(booking);
      ids.tanaka = res.body.bookingid;
      await bookings.expectBooking(ids.tanaka, booking);
    });

    await test.step('A name with an emoji "Ana " is stored unchanged', async () => {
      const booking = makeBooking('Ana ');
      const res = await bookings.createRaw(booking);
      verify(res).hasStatus(HTTP.OK).isJson().matchesSchema(createdBookingSchema);
      expect(res.body.booking).toEqual(booking);
      ids.emoji = res.body.bookingid;
      await bookings.expectBooking(ids.emoji, booking);
    });

    await test.step('Apostrophe "O\'Brien" is stored unchanged', async () => {
      const booking = makeBooking("O'Brien");
      const res = await bookings.createRaw(booking);
      verify(res).hasStatus(HTTP.OK).isJson().matchesSchema(createdBookingSchema);
      expect(res.body.booking).toEqual(booking);
      ids.apostrophe = res.body.bookingid;
      await bookings.expectBooking(ids.apostrophe, booking);
    });

    await test.step('Hyphen "Mary-Jane" is stored unchanged', async () => {
      const booking = makeBooking('Mary-Jane');
      const res = await bookings.createRaw(booking);
      verify(res).hasStatus(HTTP.OK).isJson().matchesSchema(createdBookingSchema);
      expect(res.body.booking).toEqual(booking);
      ids.hyphen = res.body.bookingid;
      await bookings.expectBooking(ids.hyphen, booking);
    });

    await test.step('Inner space "Mary Ann" is kept', async () => {
      const booking = makeBooking('Mary Ann');
      const res = await bookings.createRaw(booking);
      verify(res).hasStatus(HTTP.OK).isJson().matchesSchema(createdBookingSchema);
      expect(res.body.booking).toEqual(booking);
      ids.innerSpace = res.body.bookingid;
      await bookings.expectBooking(ids.innerSpace, booking);
    });

    await test.step('Leading and trailing spaces "  Leo  " are trimmed to "Leo"', async () => {
      const expected = makeBooking('Leo');
      const res = await bookings.createRaw({ ...expected, firstname: '  Leo  ' });
      verify(res).hasStatus(HTTP.OK).isJson().matchesSchema(createdBookingSchema);
      expect(res.body.booking).toEqual(expected);
      ids.leo = res.body.bookingid;
      await bookings.expectBooking(ids.leo, expected);
    });

    await test.step('A tab and a newline around "\\tKai\\n" are trimmed to "Kai"', async () => {
      const expected = makeBooking('Kai');
      const res = await bookings.createRaw({ ...expected, firstname: '\tKai\n' });
      verify(res).hasStatus(HTTP.OK).isJson().matchesSchema(createdBookingSchema);
      expect(res.body.booking).toEqual(expected);
      ids.kai = res.body.bookingid;
      await bookings.expectBooking(ids.kai, expected);
    });

    await test.step('A 255-character name is stored in full', async () => {
      const name = 'A'.repeat(255);
      const booking = makeBooking(name);
      const res = await bookings.createRaw(booking);
      verify(res).hasStatus(HTTP.OK).isJson().matchesSchema(createdBookingSchema);
      expect(res.body.booking.firstname).toBe(name);
      ids.length255 = res.body.bookingid;
      await bookings.expectBooking(ids.length255, booking);
    });

    await test.step('An HTML-like name "<b>Bob</b>" is stored as plain text', async () => {
      const booking = makeBooking('<b>Bob</b>');
      const res = await bookings.createRaw(booking);
      verify(res).hasStatus(HTTP.OK).isJson().matchesSchema(createdBookingSchema);
      expect(res.body.booking.firstname).toBe('<b>Bob</b>');
      ids.bob = res.body.bookingid;
      await bookings.expectBooking(ids.bob, booking);
    });

    await test.step('The XML response escapes "<" in that name as "&lt;"', async () => {
      const res = await api.bookings.get(ids.bob, { accept: MEDIA.XML });
      verify(res).hasStatus(HTTP.OK);
      expect(res.text).toContain('<firstname>&lt;b>Bob&lt;/b></firstname>');
    });

    await test.step('Search firstname=José (URL-encoded) finds that booking', async () => {
      const res = await api.bookings.list({}, { rawQuery: `firstname=Jos%C3%A9&lastname=${encodeURIComponent(family)}` });
      verify(res).hasStatus(HTTP.OK).isJson().matchesSchema(bookingIdsSchema);
      expect(res.body.map((booking) => booking.bookingid)).toEqual([ids.jose]);
    });

    await test.step('Search firstname=Jose (without the accent) finds nothing', async () => {
      const res = await api.bookings.list({}, { rawQuery: `firstname=Jose&lastname=${encodeURIComponent(family)}` });
      verify(res).hasStatus(HTTP.OK).isJson().matchesSchema(bookingIdsSchema);
      expect(res.body).toEqual([]);
    });

    await test.step('Search firstname=田中 finds that booking', async () => {
      const res = await api.bookings.list({}, { rawQuery: `firstname=%E7%94%B0%E4%B8%AD&lastname=${encodeURIComponent(family)}` });
      verify(res).hasStatus(HTTP.OK).isJson().matchesSchema(bookingIdsSchema);
      expect(res.body.map((booking) => booking.bookingid)).toEqual([ids.tanaka]);
    });

    await test.step('Search firstname="Mary Ann" (encoded space) finds that booking', async () => {
      const res = await api.bookings.list({}, { rawQuery: `firstname=Mary%20Ann&lastname=${encodeURIComponent(family)}` });
      verify(res).hasStatus(HTTP.OK).isJson().matchesSchema(bookingIdsSchema);
      expect(res.body.map((booking) => booking.bookingid)).toEqual([ids.innerSpace]);
    });

    await test.step('Names that differ only in case are different: "anna" and "Anna" each find only their own booking', async () => {
      const lowercase = makeBooking('anna');
      const lowercaseRes = await bookings.createRaw(lowercase);
      verify(lowercaseRes).hasStatus(HTTP.OK).isJson().matchesSchema(createdBookingSchema);
      expect(lowercaseRes.body.booking).toEqual(lowercase);
      ids.anna = lowercaseRes.body.bookingid;
      await bookings.expectBooking(ids.anna, lowercase);

      const uppercase = makeBooking('Anna');
      const uppercaseRes = await bookings.createRaw(uppercase);
      verify(uppercaseRes).hasStatus(HTTP.OK).isJson().matchesSchema(createdBookingSchema);
      expect(uppercaseRes.body.booking).toEqual(uppercase);
      ids.Anna = uppercaseRes.body.bookingid;
      await bookings.expectBooking(ids.Anna, uppercase);

      const lowerSearch = await api.bookings.list({}, { rawQuery: `firstname=anna&lastname=${encodeURIComponent(family)}` });
      verify(lowerSearch).hasStatus(HTTP.OK).isJson().matchesSchema(bookingIdsSchema);
      expect(lowerSearch.body.map((booking) => booking.bookingid)).toEqual([ids.anna]);

      const upperSearch = await api.bookings.list({}, { rawQuery: `firstname=Anna&lastname=${encodeURIComponent(family)}` });
      verify(upperSearch).hasStatus(HTTP.OK).isJson().matchesSchema(bookingIdsSchema);
      expect(upperSearch.body.map((booking) => booking.bookingid)).toEqual([ids.Anna]);
    });

    await test.step('PATCH firstname "  Leo  " keeps the spaces (PATCH does not trim)', async () => {
      const expected = { ...(await bookings.read(ids.leo)), firstname: '  Leo  ' };
      const res = await api.bookings.partialUpdate(ids.leo, { firstname: '  Leo  ' }, authService.basicAuth());
      verify(res).hasStatus(HTTP.OK).isJson().bodyEquals(expected);
      await bookings.expectBooking(ids.leo, expected);
    });

    await test.step('PUT firstname "  Leo  " is trimmed back to "Leo" (PUT trims)', async () => {
      const expected = makeBooking('Leo');
      const payload = { ...expected, firstname: '  Leo  ' };
      const res = await api.bookings.update(ids.leo, payload, authService.basicAuth());
      verify(res).hasStatus(HTTP.OK).isJson().bodyEquals(expected);
      await bookings.expectBooking(ids.leo, expected);
    });

    await test.step('The family search returns all 13 bookings', async () => {
      const res = await api.bookings.list({}, { rawQuery: `lastname=${encodeURIComponent(family)}` });
      verify(res).hasStatus(HTTP.OK).isJson().matchesSchema(bookingIdsSchema);
      const familyIds = res.body.map((booking) => booking.bookingid).sort((a, b) => a - b);
      expect(familyIds).toHaveLength(13);
      expect(familyIds).toEqual([
        ids.jose, ids.zoe, ids.tanaka, ids.emoji, ids.apostrophe, ids.hyphen, ids.innerSpace,
        ids.leo, ids.kai, ids.length255, ids.bob, ids.anna, ids.Anna,
      ].sort((a, b) => a - b));
    });

    await test.step('Delete all 13 (201 each); the family search is then empty', async () => {
      const familyIds = [
        ids.jose, ids.zoe, ids.tanaka, ids.emoji, ids.apostrophe, ids.hyphen, ids.innerSpace,
        ids.leo, ids.kai, ids.length255, ids.bob, ids.anna, ids.Anna,
      ];
      const auth = authService.basicAuth();
      for (const id of familyIds) verify(await api.bookings.remove(id, auth)).isError(HTTP.CREATED);
      const res = await api.bookings.list({}, { rawQuery: `lastname=${encodeURIComponent(family)}` });
      verify(res).hasStatus(HTTP.OK).isJson().matchesSchema(bookingIdsSchema);
      expect(res.body).toEqual([]);
    });
  });
});
