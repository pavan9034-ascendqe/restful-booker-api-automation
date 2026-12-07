import { faker } from '@faker-js/faker';

/** Run-unique suffix (letters only) so parallel runs and other testers on the shared server never collide. */
export const uniqueSuffix = (): string =>
  `${Date.now().toString(36)}${faker.string.alpha({ length: 5, casing: 'lower' })}`.replace(/[^a-z]/g, (d) => String.fromCharCode(97 + Number(d)));

/** A surname nobody else on the shared server has: e.g. "Lifecycle" + "mkx3qbfgtzw". */
export const uniqueFamily = (label: string): string => `${label}${uniqueSuffix()}`;

/** A first name that is a single plain word (safe for exact-match searches). */
export const plainFirstName = (): string => faker.person.firstName().replace(/[^A-Za-z]/g, '') || 'Alex';
