# Restful Booker API Automation – project context for Claude

> The parent `~/Downloads/CLAUDE.md` is about the **Cricbuzz** project. Its API, quota and match rules do **not** apply here.
> The only shared things are the owner, the agent-benchmark purpose and the framework style.

## Who and why
- Owner: Pavan (QA/SDET, AscendQE). Keep answers short and direct. For agent doubts, say which option to choose first.
- This project benchmarks the in-house AI SDET agents (mySDET, myGenie, myVega, myAstra, myNova, myHelm). The agents read the
  test cases (xlsx) and the API spec (RAG/KB), generate Playwright scripts and run them. They cannot call the API to explore it,
  so **the spec must match the real responses exactly**, including the defects.

## Deliverables (kept next to the project, in `~/Downloads/`, never inside the zip)
- `restful-booker-api-specification.json`: OpenAPI 3.0.3, "Restful Booker API" 1.0.0, paths `/ping`, `/auth`, `/booking`, `/booking/{id}`.
- `restful-booker-api-test-cases.xlsx`: RB-API-001..020, one sheet, columns: Test Case ID, Title, Description, Preconditions, Step,
  Test Data, Expected Result, Priority, Test Type, Assignee, Folder, Labels, Requirement.
- `restful-booker-postman-checks.json`, `restful-booker-api-automation.zip`.

## API (live, shared, public)
- Base `https://restful-booker.herokuapp.com`. No API key. Demo credentials `admin` / `password123` (public, fine to keep in code).
- Auth for PUT/PATCH/DELETE: cookie `token=<POST /auth token>` or `Authorization: Basic YWRtaW46cGFzc3dvcmQxMjM=`. Bearer not supported.
- Unusual codes: `GET /ping` → 201 "Created"; POST /booking → **200**; DELETE → **201**; unknown id on PUT/PATCH/DELETE → **405**.
- Errors are `text/plain` holding only the status text (`Not Found`). Check with `verify(res).isError(404)`.
- `Accept` must be `application/json`, `*/*` or `application/xml`; anything else → 418 (500 on PATCH), but the write is saved.
- 14 known defects RB-DEF-01..14 in `src/constants/defects.ts`. Tests assert the current behaviour and call `knownDefect(DEFECT.X)`,
  so the suite stays green and the report lists open defects. If a defect is fixed, update the test, the spec and the xlsx together.
- Heroku dyno sleeps/restarts: first call can be slow, data resets on restart, 502/503/504 are retried (`MAX_GATEWAY_RETRIES`). Nothing else is retried.

## Framework
- Playwright Test (API only, no browser: `npx playwright install` is not needed), TypeScript, ESM, AJV + ajv-formats, Faker, fast-xml-parser, dotenv. Node 20.
- Layers: `config/environments.ts` → `src/core/BaseApiClient.ts` (only place HTTP happens) → `src/api/` (AuthApi, BookingApi, HealthApi,
  `RestfulBookerApi` facade) → `src/services/` (AuthService, BookingService) → `src/fixtures/index.ts` (logger → api → services, auto cleanup) → `tests/`.
- Helpers: `BookingBuilder` (valid by default), `Auth.cookie/basic/bearer/none/raw/combine`, `verify(res).hasStatus().isJson().matchesSchema().respondsWithinSla()`,
  schemas in `src/schemas/`, data tables in `src/data/testData.ts`.
- SLA 8 s is a warning annotation unless `STRICT_SLA=true`. Each test attaches `api-log.json` (secrets masked).
- Reports: `reports/html`, `reports/junit/results.xml`, `reports/json/results.json`. A CLI `--reporter=...` replaces these
  (no report files are written), so run plain `npx playwright test` when the reports are needed. Defect annotations are in `results[].annotations`.
- Last full live run (7 Dec 2026): 10/10 passed in 1.6 min, all 14 defects still present, no SLA warnings, no cleanup leftovers.
- CI (`.github/workflows/api-tests.yml`): push to main, PRs, manual and weekdays 03:30 UTC → typecheck + full live run.

## Rules for tests (do not break)
- File: `tests/<area>/RB-API-0NN.<short-name>.spec.ts`; import `test`/`expect` from `src/fixtures`.
- Create data with `uniqueFamily('Label')` and dates in 2031+; create through `bookings.create/createRaw` or call `bookings.track(id)`, so it is deleted after the test.
- Never use or change seeded bookings (ids 1-10). No sleeps. One worker by default (`WORKERS=2` is safe).
- One `test.step` per xlsx step; step titles must equal the xlsx "Step" texts exactly. Keep them in sync when changing either.
- Tags in the test title: `@smoke @regression @e2e @security @negative @contract` (`src/constants/tags.ts`).
- No load or security probing beyond the existing cases (shared public server).

## Test cases
- RB-API-001..010 automated (21–22 steps each): 001 lifecycle (@smoke), 002 auth matrix, 003 JSON/XML/form, 004 search filters,
  005 create validation/coercion, 006 PUT, 007 PATCH, 008 DELETE + id integrity, 009 parallel bookings, 010 error responses.
- RB-API-011..020 have **no code on purpose**: agents generate and run them with this framework.

## Commands
```bash
npm ci
npm run typecheck
npx playwright test                       # all, live
npx playwright test tests/e2e/RB-API-001.booking-lifecycle.spec.ts
npm run test:smoke | test:regression | test:security | test:negative
npm run report
```
