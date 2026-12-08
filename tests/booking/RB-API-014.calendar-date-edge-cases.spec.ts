import { test, expect } from '../../src/fixtures';
import { knownDefect, verify } from '../../src/assertions/ApiAssert';
import { BookingBuilder } from '../../src/builders/BookingBuilder';
import type { Booking } from '../../src/api';
import { DEFECT, HTTP } from '../../src/constants';
import { INVALID_DATE_OUTPUT } from '../../src/utils/dates';
import { uniqueFamily } from '../../src/utils/random';

/** RB-API-014 — Calendar edge cases, date formats and date filters. */
test.describe('RB-API-014 Calendar edge cases, date formats and date filters', () => {
  test('Exercise calendar parsing, filter boundaries, update repair, read-back and cleanup', async ({ api, bookings, authService }) => {
    const family = uniqueFamily('Dates');
    const created: Array<{ id: number; booking: Booking }> = [];
    let leapId = 0;
    let sameDayId = 0;
    const auth = authService.basicAuth();

    const createBooking = async (firstname: string, checkin: string, checkout: string): Promise<{ id: number; booking: Booking }> => {
      const res = await bookings.createRaw(
        new BookingBuilder().withFirstname(firstname).forFamily(family).withDates(checkin, checkout).buildPayload(),
      );
      verify(res).hasStatus(HTTP.OK).isJson();
      const createdBooking = res.body.booking as Booking;
      const record = { id: res.body.bookingid as number, booking: createdBooking };
      created.push(record);
      return record;
    };

    const createCheckinCase = async (checkin: string, expected: string): Promise<void> => {
      const record = await createBooking('In', checkin, '2032-12-31');
      expect(record.booking.bookingdates.checkin).toBe(expected);
    };

    await test.step('Leap day 2032-02-29 is accepted unchanged', async () => {
      const record = await createBooking('Leap', '2032-02-29', '2032-03-02');
      expect(record.booking.bookingdates).toEqual({ checkin: '2032-02-29', checkout: '2032-03-02' });
      leapId = record.id;
    });

    await test.step('2031-02-29 (2031 is not a leap year) rolls over to 2031-03-01', async () => {
      await createCheckinCase('2031-02-29', '2031-03-01');
    });

    await test.step('2031-02-30 rolls over to 2031-03-02', async () => {
      await createCheckinCase('2031-02-30', '2031-03-02');
    });

    await test.step('2031-04-31 rolls over to 2031-05-01', async () => {
      await createCheckinCase('2031-04-31', '2031-05-01');
    });

    await test.step('Month 13 (2031-13-01) is accepted and returned as "0NaN-aN-aN"', async () => {
      await createCheckinCase('2031-13-01', INVALID_DATE_OUTPUT);
      knownDefect(DEFECT.INVALID_DATE);
    });

    await test.step('A date-time "2031-06-10T10:00:00Z" keeps only the date: 2031-06-10', async () => {
      await createCheckinCase('2031-06-10T10:00:00Z', '2031-06-10');
    });

    await test.step('US format "06/10/2031" is read as 10 June 2031: 2031-06-10', async () => {
      await createCheckinCase('06/10/2031', '2031-06-10');
    });

    await test.step('Slashes "2031/06/10" are read as 2031-06-10', async () => {
      await createCheckinCase('2031/06/10', '2031-06-10');
    });

    await test.step('Text "June 10, 2031" is read as 2031-06-10', async () => {
      await createCheckinCase('June 10, 2031', '2031-06-10');
    });

    await test.step('The far-future date 9999-12-31 is accepted', async () => {
      await createCheckinCase('9999-12-31', '9999-12-31');
    });

    await test.step('A past date 1999-01-01 is accepted (no "not in the past" rule)', async () => {
      await createCheckinCase('1999-01-01', '1999-01-01');
    });

    await test.step('A checkout before the checkin is accepted unchanged', async () => {
      const record = await createBooking('Reverse', '2032-07-10', '2032-07-01');
      expect(record.booking.bookingdates).toEqual({ checkin: '2032-07-10', checkout: '2032-07-01' });
      knownDefect(DEFECT.NO_DATE_ORDER);
    });

    await test.step('Checkin and checkout on the same day are accepted', async () => {
      const record = await createBooking('SameDay', '2032-08-15', '2032-08-15');
      expect(record.booking.bookingdates).toEqual({ checkin: '2032-08-15', checkout: '2032-08-15' });
      sameDayId = record.id;
    });

    await test.step('An empty checkin "" passes the presence check and is returned as "0NaN-aN-aN"', async () => {
      await createCheckinCase('', INVALID_DATE_OUTPUT);
    });

    await test.step('The word "tomorrow" is returned as "0NaN-aN-aN"', async () => {
      await createCheckinCase('tomorrow', INVALID_DATE_OUTPUT);
    });

    await test.step('Search: checkin=2032-02-28 finds the leap-day booking, checkin=2032-02-29 does not', async () => {
      await bookings.expectSearch({ firstname: 'Leap', lastname: family, checkin: '2032-02-28' }, [leapId]);
      await bookings.expectSearch({ firstname: 'Leap', lastname: family, checkin: '2032-02-29' }, []);
    });

    await test.step('Search: checkout=2032-08-15 finds the same-day booking, checkout=2032-08-14 does not', async () => {
      await bookings.expectSearch({ firstname: 'SameDay', lastname: family, checkout: '2032-08-15' }, [sameDayId]);
      await bookings.expectSearch({ firstname: 'SameDay', lastname: family, checkout: '2032-08-14' }, []);
    });

    await test.step('PUT with checkout "not-a-date" answers 200 and returns "0NaN-aN-aN" (no date validation on update)', async () => {
      const current = created.find((record) => record.id === sameDayId);
      expect(current).toBeDefined();
      const payload = {
        ...current!.booking,
        bookingdates: { checkin: '2032-08-15', checkout: 'not-a-date' },
      };
      const res = await api.bookings.update(sameDayId, payload, auth);
      verify(res).hasStatus(HTTP.OK).isJson();
      expect(res.body.bookingdates.checkout).toBe(INVALID_DATE_OUTPUT);
      current!.booking = res.body as Booking;
    });

    await test.step('PATCH both dates repairs it: 2032-08-15 to 2032-08-16', async () => {
      const dates = { checkin: '2032-08-15', checkout: '2032-08-16' };
      const res = await api.bookings.partialUpdate(sameDayId, { bookingdates: dates }, auth);
      verify(res).hasStatus(HTTP.OK).isJson();
      expect(res.body.bookingdates).toEqual(dates);
      const current = created.find((record) => record.id === sameDayId);
      expect(current).toBeDefined();
      current!.booking = res.body as Booking;
    });

    await test.step('Every booking reads back (GET) with the same dates as its create response', async () => {
      for (const record of created.filter((entry) => entry.id !== sameDayId)) {
        const res = await api.bookings.get(record.id);
        verify(res).hasStatus(HTTP.OK).isJson();
        expect(res.body).toEqual(record.booking);
      }
    });

    await test.step('Delete every booking of the family (201 each); the search is then empty', async () => {
      for (const record of created) {
        verify(await api.bookings.remove(record.id, auth)).isError(HTTP.CREATED);
      }
      await bookings.expectSearch({ lastname: family }, []);
    });
  });
});
