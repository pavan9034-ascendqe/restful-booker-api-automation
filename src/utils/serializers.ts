import { XMLParser } from 'fast-xml-parser';

type Plain = string | number | boolean | null | undefined;
type Tree = { [key: string]: Plain | Tree };

const escapeXml = (v: string) =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

/** Builds an XML document: toXml('booking', {firstname: 'Jim', bookingdates: {checkin: '2031-01-01'}}). */
export function toXml(root: string, data: Tree): string {
  const render = (obj: Tree): string =>
    Object.entries(obj)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => (v !== null && typeof v === 'object' ? `<${k}>${render(v)}</${k}>` : `<${k}>${escapeXml(String(v ?? ''))}</${k}>`))
      .join('');
  return `<${root}>${render(data)}</${root}>`;
}

/**
 * Builds an application/x-www-form-urlencoded body with bracket notation for nested objects,
 * as the API docs show: bookingdates%5Bcheckin%5D=2031-01-01
 */
export function toForm(data: Tree, prefix = ''): string {
  return Object.entries(data)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => {
      const key = prefix ? `${prefix}[${k}]` : k;
      return v !== null && typeof v === 'object' ? toForm(v, key) : `${encodeURIComponent(key)}=${encodeURIComponent(String(v ?? ''))}`;
    })
    .join('&');
}

const xml = new XMLParser({ ignoreDeclaration: true, parseTagValue: false, trimValues: true });

/** Parses XML keeping every value as text (exactly what the server sent), e.g. {booking: {totalprice: '111'}}. */
export function parseXml<T = Record<string, unknown>>(text: string): T {
  return xml.parse(text) as T;
}
