import { test, expect } from '../../src/fixtures';
import { knownDefect, verify } from '../../src/assertions/ApiAssert';
import { BookingBuilder } from '../../src/builders/BookingBuilder';
import { DEFECT, HTTP, TAG } from '../../src/constants';
import { SEARCH_STAYS } from '../../src/data/testData';
import { bookingIdsSchema } from '../../src/schemas';
import { uniqueFamily } from '../../src/utils/random';

/**
 * RB-API-004 - Search filters on GET /booking: firstname and lastname (exact, case-sensitive),
 * checkin (strictly after the date) and checkout (on or before the date), alone and combined.
 * Uses two unique families so other testers' data can never match.
 * Requirement: RB-REQ-SRC-01
 */
test.describe('RB-API-004 Search', () => {
  test(`RB-API-004 Name and date filters return exactly the matching bookings ${TAG.REGRESSION}`, async ({ api, bookings, authService }) => {
    const familyA = uniqueFamily('Search');
    const familyB = uniqueFamily('Other');
    let aliceMarch = 0;
    let bobMarch = 0;
    let aliceApril = 0;
    let otherAlice = 0;

    await test.step('Create four bookings: Alice (10-15 Mar), Bob (20-25 Mar), Alice (1-5 Apr) in family A, Alice (10-15 Mar) in family B', async () => {
      const { marchEarly, marchLate, april } = SEARCH_STAYS;
      aliceMarch = await bookings.create(new BookingBuilder().withFirstname('Alice').forFamily(familyA).withDates(marchEarly.checkin, marchEarly.checkout).build());
      bobMarch = await bookings.create(new BookingBuilder().withFirstname('Bob').forFamily(familyA).withDates(marchLate.checkin, marchLate.checkout).build());
      aliceApril = await bookings.create(new BookingBuilder().withFirstname('Alice').forFamily(familyA).withDates(april.checkin, april.checkout).build());
      otherAlice = await bookings.create(new BookingBuilder().withFirstname('Alice').forFamily(familyB).withDates(marchEarly.checkin, marchEarly.checkout).build());
    });

    await test.step('Search by surname A returns exactly its three ids', async () => {
      await bookings.expectSearch({ lastname: familyA }, [aliceMarch, bobMarch, aliceApril]);
    });

    await test.step('Search by surname B returns exactly its one id', async () => {
      await bookings.expectSearch({ lastname: familyB }, [otherAlice]);
    });

    await test.step('firstname Alice + surname A returns her two bookings only', async () => {
      await bookings.expectSearch({ firstname: 'Alice', lastname: familyA }, [aliceMarch, aliceApril]);
    });

    await test.step('firstname Bob + surname A returns one booking', async () => {
      await bookings.expectSearch({ firstname: 'Bob', lastname: familyA }, [bobMarch]);
    });

    await test.step('The surname in lower case finds nothing (match is case-sensitive)', async () => {
      await bookings.expectSearch({ lastname: familyA.toLowerCase() }, []);
    });

    await test.step('The surname with a trailing space finds nothing (match is exact)', async () => {
      await bookings.expectSearch({ lastname: `${familyA} ` }, []);
    });

    await test.step('Part of the surname finds nothing (no prefix or partial match)', async () => {
      await bookings.expectSearch({ lastname: familyA.slice(0, -2) }, []);
    });

    await test.step('checkin=2031-03-09 (before every stay) returns all three bookings of family A', async () => {
      await bookings.expectSearch({ lastname: familyA, checkin: '2031-03-09' }, [aliceMarch, bobMarch, aliceApril]);
    });

    await test.step("checkin equal to a booking's checkin (2031-03-10) leaves that booking out: the filter is strictly after", async () => {
      await bookings.expectSearch({ lastname: familyA, checkin: '2031-03-10' }, [bobMarch, aliceApril]);
      knownDefect(DEFECT.CHECKIN_FILTER);
    });

    await test.step('checkin=2031-03-31 returns only the April booking', async () => {
      await bookings.expectSearch({ lastname: familyA, checkin: '2031-03-31' }, [aliceApril]);
    });

    await test.step('checkin=2031-04-01 (equal to the last checkin) returns nothing', async () => {
      await bookings.expectSearch({ lastname: familyA, checkin: '2031-04-01' }, []);
    });

    await test.step('checkout=2031-03-15 returns the booking that checks out ON that day: the filter is "on or before"', async () => {
      await bookings.expectSearch({ lastname: familyA, checkout: '2031-03-15' }, [aliceMarch]);
      knownDefect(DEFECT.CHECKOUT_FILTER);
    });

    await test.step('checkout=2031-03-14 (before every checkout) returns nothing', async () => {
      await bookings.expectSearch({ lastname: familyA, checkout: '2031-03-14' }, []);
    });

    await test.step('checkout=2031-03-25 returns the two March bookings', async () => {
      await bookings.expectSearch({ lastname: familyA, checkout: '2031-03-25' }, [aliceMarch, bobMarch]);
    });

    await test.step('checkin=2031-03-15 and checkout=2031-03-25 together return only Bob', async () => {
      await bookings.expectSearch({ lastname: familyA, checkin: '2031-03-15', checkout: '2031-03-25' }, [bobMarch]);
    });

    await test.step('All four filters together (firstname, lastname, checkin, checkout) narrow to one booking', async () => {
      await bookings.expectSearch({ firstname: 'Alice', lastname: familyA, checkin: '2031-03-09', checkout: '2031-03-15' }, [aliceMarch]);
    });

    await test.step('A search with no match answers 200 with an empty list', async () => {
      const res = await api.bookings.list({ firstname: 'Nobody', lastname: familyA });
      verify(res).hasStatus(HTTP.OK).isJson().matchesSchema(bookingIdsSchema).bodyEquals([]);
    });

    await test.step('An invalid date in the checkin filter answers 500 Internal Server Error', async () => {
      verify(await api.bookings.list({ lastname: familyA, checkin: 'not-a-date' })).isError(HTTP.SERVER_ERROR);
    });

    await test.step('Every id returned for surname A really is a family A booking (GET each)', async () => {
      for (const id of await bookings.search({ lastname: familyA })) {
        expect((await bookings.read(id)).lastname).toBe(familyA);
      }
    });

    await test.step('The result list matches the BookingIds schema: [{ "bookingid": integer }]', async () => {
      const res = await api.bookings.list({ lastname: familyA });
      verify(res).matchesSchema(bookingIdsSchema);
      expect(res.body.every((e) => Object.keys(e).length === 1)).toBe(true);
    });

    await test.step('After deleting the four bookings, both surname searches return empty lists', async () => {
      const auth = authService.basicAuth();
      for (const id of [aliceMarch, bobMarch, aliceApril, otherAlice]) verify(await api.bookings.remove(id, auth)).isError(HTTP.CREATED);
      await bookings.expectSearch({ lastname: familyA }, []);
      await bookings.expectSearch({ lastname: familyB }, []);
    });
  });
});
