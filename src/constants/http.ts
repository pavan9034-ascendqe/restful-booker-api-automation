/** HTTP status codes used by Restful Booker (some are unusual: DELETE answers 201, unknown ids on write answer 405). */
export const HTTP = {
  OK: 200,
  CREATED: 201,
  BAD_REQUEST: 400,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  METHOD_NOT_ALLOWED: 405,
  TEAPOT: 418,
  SERVER_ERROR: 500,
} as const;

/** Error responses are plain text holding only the standard status text. */
export const STATUS_TEXT = {
  [HTTP.CREATED]: 'Created',
  [HTTP.BAD_REQUEST]: 'Bad Request',
  [HTTP.FORBIDDEN]: 'Forbidden',
  [HTTP.NOT_FOUND]: 'Not Found',
  [HTTP.METHOD_NOT_ALLOWED]: 'Method Not Allowed',
  [HTTP.TEAPOT]: "I'm a Teapot",
  [HTTP.SERVER_ERROR]: 'Internal Server Error',
} as const;
