/** Date helpers. Bookings use YYYY-MM-DD; tests stay in the far future so they never clash with seeded data. */
export const isoDate = (d: Date): string => d.toISOString().slice(0, 10);

/** A date N days after a YYYY-MM-DD date. */
export const addDays = (date: string, days: number): string => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return isoDate(d);
};

/** Value the API returns for a date it could not parse (see DEFECT.INVALID_DATE). */
export const INVALID_DATE_OUTPUT = '0NaN-aN-aN';
