/**
 * Known defects of the live API. Tests assert the CURRENT behaviour (so the suite stays green) and add
 * a "known-defect" annotation, so the report lists every defect still present.
 */
export const DEFECT = {
  CHECKOUT_FILTER: 'RB-DEF-01 checkout filter returns bookings that check out ON OR BEFORE the date (docs: on or after)',
  CHECKIN_FILTER: 'RB-DEF-02 checkin filter is strictly AFTER the date (docs: greater than or equal)',
  PUT_MERGES: 'RB-DEF-03 PUT merges instead of replacing: a field left out of the body keeps its old value',
  PATCH_NESTED: 'RB-DEF-04 PATCH replaces the whole bookingdates object; a date left out becomes "0NaN-aN-aN"',
  PATCH_NO_VALIDATION: 'RB-DEF-05 PATCH skips validation and trimming (empty names, non-numeric prices are stored)',
  DEPOSIT_STRING: 'RB-DEF-06 depositpaid given as the text "false" is stored as true',
  PRICE_NOT_NUMBER: 'RB-DEF-07 a non-numeric totalprice is accepted and returned as null',
  INVALID_DATE: 'RB-DEF-08 an invalid date is accepted and returned as "0NaN-aN-aN"',
  WRITE_THEN_418: 'RB-DEF-09 POST/PUT with an unsupported Accept header saves the change but answers 418',
  PATCH_THEN_500: 'RB-DEF-10 PATCH with an unsupported Accept header saves the change but answers 500',
  XML_CONTENT_TYPE: 'RB-DEF-11 XML responses are labelled Content-Type text/html',
  CREATE_500: 'RB-DEF-12 POST /booking answers 500 (not 400) for a missing required field',
  NO_DATE_ORDER: 'RB-DEF-13 a checkout date before the checkin date is accepted',
  ID_PARSEINT: 'RB-DEF-14 ids are read with parseInt: /booking/12.9 and /booking/12abc return booking 12',
  FORMURLENCODED_RESPONSE: 'RB-DEF-15 Accept: application/x-www-form-urlencoded answers 200 with "formurlencoded is not a function" instead of a urlencoded response',
} as const;
