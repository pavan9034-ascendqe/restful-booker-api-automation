# Restful Booker API Automation

API test automation for the live **Restful Booker** API (https://restful-booker.herokuapp.com),
built with **Playwright Test + TypeScript**. API only: no browser is used.

- 10 automated test cases (RB-API-001 to RB-API-010), each with 20+ steps.
- Test cases RB-API-011 to RB-API-020 have no script on purpose: they are written for SDET agents to automate with this framework.
- Every test creates its own bookings under a run-unique surname and deletes them afterwards, so it never depends on or damages other people's data on the shared server.

## Quick start

```bash
npm ci
cp .env.example .env        # optional: defaults already point at the live server
npx playwright test         # all 10 test cases
npx playwright test tests/e2e/RB-API-001.booking-lifecycle.spec.ts   # one test case
npm run report              # open the HTML report
```

Requirements: Node.js 20 or newer. No API key is needed; `admin` / `password123` are the public demo credentials.

Useful scripts:

| Command | What it runs |
| --- | --- |
| `npm test` | Everything |
| `npm run test:smoke` | `@smoke` (RB-API-001) |
| `npm run test:regression` | `@regression` |
| `npm run test:security` | `@security` (RB-API-002) |
| `npm run test:negative` | `@negative` (RB-API-005, RB-API-010) |
| `npm run typecheck` | TypeScript check |

## Project structure

```
config/environments.ts        all settings (BASE_URL, credentials, timeouts, SLA, workers, gateway retries)
src/
  core/                       BaseApiClient (single place where HTTP happens), ApiResponse, ApiLogger
  api/                        endpoint clients: AuthApi, BookingApi, HealthApi + RestfulBookerApi facade, models
  auth/AuthStrategy.ts        Auth.cookie / Auth.basic / Auth.bearer / Auth.none / Auth.raw / Auth.combine
  builders/BookingBuilder.ts  fluent, valid-by-default booking payloads (Faker)
  services/                   AuthService (login, auth strategies), BookingService (create/read/search with checks)
  assertions/                 verify(res).hasStatus().isJson().matchesSchema().isError()... + knownDefect()
  schemas/                    JSON schemas (Booking, CreatedBooking, BookingIds, Token, BadCredentials)
  constants/                  endpoints, HTTP codes, status texts, media types, tags, known defects
  data/testData.ts            reusable data tables (required fields, unsupported Accept values, search stays)
  utils/                      ResourceTracker (cleanup), serializers (XML / form), dates, random names
  fixtures/index.ts           Playwright fixtures: logger -> api -> services, auto cleanup, API log in report
tests/
  e2e/            RB-API-001  booking lifecycle
  auth/           RB-API-002  authentication and authorisation matrix
  content-negotiation/ RB-API-003  JSON, XML and form data
  search/         RB-API-004  name and date filters
  validation/     RB-API-005  create validation and coercion
  booking/        RB-API-006  PUT, RB-API-007 PATCH, RB-API-008 DELETE and ids
  concurrency/    RB-API-009  parallel bookings
  negative/       RB-API-010  error responses
```

## How the framework behaves

- **Cleanup**: every booking created through `BookingService` is tracked and deleted after the test (Basic auth), even when the test fails.
- **Reports**: HTML (`reports/html`), JUnit (`reports/junit/results.xml`), JSON (`reports/json/results.json`). Each test attaches `api-log.json` with every request and response (tokens and passwords masked).
- **Known defects**: the live API has defects (listed in `src/constants/defects.ts` and in the API spec). Tests assert the current behaviour, so the suite stays green, and add a `known-defect` annotation, so the report shows which defects are still present. If a defect is fixed, the matching step fails and tells you exactly what changed.
- **Response time**: each response is compared with `RESPONSE_TIME_SLA_MS` (8 s). A slow response adds an `sla-warning` annotation; set `STRICT_SLA=true` to make it fail.
- **Heroku gateway errors**: 502/503/504 (dyno restarting) are retried `MAX_GATEWAY_RETRIES` times. No other status is ever retried.
- **Parallelism**: one worker by default (shared public server). `WORKERS=2` is safe because every test uses its own data.

## Things to know about the live API

- POST /booking answers **200** (not 201); DELETE answers **201 Created**; unknown ids on PUT/PATCH/DELETE answer **405**.
- Errors are plain text holding only the status text, e.g. `Not Found`.
- The `Accept` header must be exactly `application/json`, `*/*` or `application/xml`; anything else answers 418 (500 on PATCH).
- Search: `checkin=D` returns stays that start strictly after D; `checkout=D` returns stays that end on or before D.
- Auth: cookie `token=<token>` or `Authorization: Basic YWRtaW46cGFzc3dvcmQxMjM=`; Bearer tokens are not supported.
- The server is shared and resets its data when the Heroku dyno restarts.

## Adding a test case (for people and agents)

1. Put the spec in the folder of its area, named `RB-API-0NN.<short-name>.spec.ts`.
2. Import `test`/`expect` from `src/fixtures`, use `bookings`, `authService`, `api`, `BookingBuilder` and `verify`.
3. Create data with a unique surname (`uniqueFamily('Label')`) and create bookings through `bookings.create(...)` or `bookings.createRaw(...)` so they are cleaned up.
4. Use one `test.step` per test-case step, with the step text as the title.
5. Never use seeded bookings (ids 1-10) and never add sleeps.
