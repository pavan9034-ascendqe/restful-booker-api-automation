export const MEDIA = {
  JSON: 'application/json',
  XML: 'application/xml',
  TEXT_XML: 'text/xml',
  FORM: 'application/x-www-form-urlencoded',
  ANY: '*/*',
  TEXT: 'text/plain',
  HTML: 'text/html',
} as const;

/** Content-Type header patterns of the responses. */
export const CONTENT_TYPE = {
  JSON: /^application\/json; charset=utf-8$/,
  TEXT: /^text\/plain; charset=utf-8$/,
  /** XML bodies are sent with Content-Type text/html (server quirk, see spec). */
  XML_AS_HTML: /^text\/html; charset=utf-8$/,
} as const;

export const MSG = {
  BAD_CREDENTIALS: 'Bad credentials',
} as const;
