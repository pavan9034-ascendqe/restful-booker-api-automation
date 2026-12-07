import { test, expect } from '../../src/fixtures';
import { knownDefect, verify } from '../../src/assertions/ApiAssert';
import { BookingBuilder } from '../../src/builders/BookingBuilder';
import { DEFECT, HTTP, TAG } from '../../src/constants';
import { uniqueFamily } from '../../src/utils/random';

/**
 * RB-API-016 - Search six overlapping, adjacent, and same-day stays with date/name filters,
 * including month-only checkin and changed results after moving a stay.
 * Requirement: RB-REQ-SRC-02
 */
test.describe('RB-API-016 Date-window searches', () => {
  test(`RB-API-016 date windows return exactly the matching family bookings ${TAG.REGRESSION}`, async ({ api, bookings, authService }) => {
    const family = uniqueFamily('Search');
    const b1 = new BookingBuilder().withFirstname('Amy').forFamily(family).withDates('2032-10-01', '2032-10-05').build();
    const b2 = new BookingBuilder().withFirstname('Ben').forFamily(family).withDates('2032-10-03', '2032-10-08').build();
    const b3 = new BookingBuilder().withFirstname('Cal').forFamily(family).withDates('2032-10-05', '2032-10-05').build();
    const b4 = new BookingBuilder().withFirstname('Amy').forFamily(family).withDates('2032-10-10', '2032-10-12').build();
    const b5 = new BookingBuilder().withFirstname('Dee').forFamily(family).withDates('2032-10-12', '2032-10-20').build();
    const b6 = new BookingBuilder().withFirstname('Ben').forFamily(family).withDates('2032-11-01', '2032-11-03').build();
    let id1 = 0;
    let id2 = 0;
    let id3 = 0;
    let id4 = 0;
    let id5 = 0;
    let id6 = 0;

    await test.step('Create six bookings for one family: Amy, Ben, Cal, Amy, Dee and Ben', async () => {
      id1 = await bookings.create(b1);
      id2 = await bookings.create(b2);
      id3 = await bookings.create(b3);
      id4 = await bookings.create(b4);
      id5 = await bookings.create(b5);
      id6 = await bookings.create(b6);
    });

    await test.step('Surname alone returns all six bookings', async () => {
      await bookings.expectSearch({ lastname: family }, [id1, id2, id3, id4, id5, id6]);
    });

    await test.step('checkin=2032-09-30 returns all six bookings', async () => {
      await bookings.expectSearch({ lastname: family, checkin: '2032-09-30' }, [id1, id2, id3, id4, id5, id6]);
    });

    await test.step('checkin=2032-10-01 excludes B1 because it checks in on that date', async () => {
      await bookings.expectSearch({ lastname: family, checkin: '2032-10-01' }, [id2, id3, id4, id5, id6]);
      knownDefect(DEFECT.CHECKIN_FILTER);
    });

    await test.step('checkin=2032-10-04 returns B3, B4, B5 and B6', async () => {
      await bookings.expectSearch({ lastname: family, checkin: '2032-10-04' }, [id3, id4, id5, id6]);
    });

    await test.step('checkin=2032-10-05 returns B4, B5 and B6', async () => {
      await bookings.expectSearch({ lastname: family, checkin: '2032-10-05' }, [id4, id5, id6]);
    });

    await test.step('checkin=2032-10-31 returns only B6', async () => {
      await bookings.expectSearch({ lastname: family, checkin: '2032-10-31' }, [id6]);
    });

    await test.step('checkin=2032-11-01 returns no bookings', async () => {
      await bookings.expectSearch({ lastname: family, checkin: '2032-11-01' }, []);
    });

    await test.step('checkout=2032-10-05 returns B1 and the same-day B3', async () => {
      await bookings.expectSearch({ lastname: family, checkout: '2032-10-05' }, [id1, id3]);
      knownDefect(DEFECT.CHECKOUT_FILTER);
    });

    await test.step('checkout=2032-10-04 returns no bookings', async () => {
      await bookings.expectSearch({ lastname: family, checkout: '2032-10-04' }, []);
    });

    await test.step('checkout=2032-10-12 returns B1, B2, B3 and B4', async () => {
      await bookings.expectSearch({ lastname: family, checkout: '2032-10-12' }, [id1, id2, id3, id4]);
    });

    await test.step('checkout=2032-12-31 returns all six bookings', async () => {
      await bookings.expectSearch({ lastname: family, checkout: '2032-12-31' }, [id1, id2, id3, id4, id5, id6]);
    });

    await test.step('checkin=2032-10-02 and checkout=2032-10-12 return B2, B3 and B4', async () => {
      await bookings.expectSearch({ lastname: family, checkin: '2032-10-02', checkout: '2032-10-12' }, [id2, id3, id4]);
    });

    await test.step('checkin=2032-10-09 and checkout=2032-10-20 return B4 and B5', async () => {
      await bookings.expectSearch({ lastname: family, checkin: '2032-10-09', checkout: '2032-10-20' }, [id4, id5]);
    });

    await test.step('firstname=Amy returns B1 and B4', async () => {
      await bookings.expectSearch({ firstname: 'Amy', lastname: family }, [id1, id4]);
    });

    await test.step('firstname=Amy with checkin=2032-10-05 returns B4', async () => {
      await bookings.expectSearch({ firstname: 'Amy', lastname: family, checkin: '2032-10-05' }, [id4]);
    });

    await test.step('firstname=Ben with checkout=2032-10-31 returns B2', async () => {
      await bookings.expectSearch({ firstname: 'Ben', lastname: family, checkout: '2032-10-31' }, [id2]);
    });

    await test.step('The impossible checkin=2032-10-20 and checkout=2032-10-10 window returns no bookings', async () => {
      await bookings.expectSearch({ lastname: family, checkin: '2032-10-20', checkout: '2032-10-10' }, []);
    });

    await test.step('Month-only checkin=2032-10 is interpreted as 2032-10-01 and returns B2 through B6', async () => {
      await bookings.expectSearch({ lastname: family, checkin: '2032-10' }, [id2, id3, id4, id5, id6]);
    });

    await test.step('PATCH B5 to 2032-09-01..2032-09-02 and verify the changed date-window results', async () => {
      const bookingdates = { checkin: '2032-09-01', checkout: '2032-09-02' };
      const res = await api.bookings.partialUpdate(id5, { bookingdates }, authService.basicAuth());
      verify(res).hasStatus(HTTP.OK).isJson().bodyEquals({ ...b5, bookingdates });
      await bookings.expectSearch({ lastname: family, checkin: '2032-09-30' }, [id1, id2, id3, id4, id6]);
      await bookings.expectSearch({ lastname: family, checkout: '2032-09-02' }, [id5]);
    });

    await test.step('Every booking returned by checkout=2032-12-31 belongs to this family', async () => {
      for (const id of await bookings.search({ lastname: family, checkout: '2032-12-31' })) {
        expect((await bookings.read(id)).lastname).toBe(family);
      }
    });

    await test.step('Delete all six bookings and verify the family search is empty', async () => {
      const auth = authService.basicAuth();
      for (const id of [id1, id2, id3, id4, id5, id6]) {
        verify(await api.bookings.remove(id, auth)).isError(HTTP.CREATED);
      }
      await bookings.expectSearch({ lastname: family }, []);
    });
  });
});
