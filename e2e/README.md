# End-to-end tests

These run against a **running, seeded stack** rather than starting one themselves.
Booting the API from a Playwright config would mean this directory owning database
seeding, port allocation and the API's environment — and `npm run dev` and the CI
workflow already do that better.

## Running them

```bash
# Once: a known workspace to assert against
npm run seed -- --fresh

# Terminal 1 — the stack, with rate limits raised
RATE_LIMIT_MAX=10000 AI_RATE_LIMIT_MAX=10000 WIDGET_SESSION_RATE_MAX=10000 \
  SLA_SWEEP_INTERVAL=0 npm run dev

# Terminal 2
npm run test:e2e --workspace @helix/web
```

## Why those environment variables

**Rate limits are keyed by IP.** The whole suite arrives from one address, so the
production defaults (120 requests/minute overall, 30 widget sessions per 5 minutes)
throttle it part-way through and tests fail at page load with no obvious cause.

The limits are raised for the suite rather than loosened in the product, because
the defaults are right for real traffic. This is also why they became configurable
in the first place — the suite found them.

**`SLA_SWEEP_INTERVAL=0`** disables the sweeper. It escalates conversations on a
timer, and a suite asserting on fixed fixtures does not want them moving underneath
it.

## Why every test signs in, instead of sharing a saved session

Playwright's usual advice is to sign in once in a setup project, save
`storageState`, and reuse it. **That cannot work here, and the reason is worth
knowing before you try it again.**

Refresh tokens are single-use: presenting one rotates it and revokes the old
`jti` server-side. A saved `storageState` contains exactly one refresh token, so
the first test to restore it consumes it, and every test after that restores a
revoked token, gets signed out, and fails with a navigation timeout that looks
like an application bug. It is not — it is the token rotation working.

So the suite signs in per test and the credential limit is raised for the run.
Signing in each time also means the real session path is exercised on every spec
rather than bypassed, which is a fair trade.

## Browsers

CI installs its own Chromium. Locally, point at a browser you already have rather
than downloading another copy:

```bash
E2E_CHROME=/usr/bin/google-chrome npm run test:e2e --workspace @helix/web
```

`E2E_BASE_URL` overrides the target if you are not on port 3000.

## What is covered, and why only this

The suite is deliberately small. Most of the app is CRUD that a typechecker and 62
unit tests already cover; these specs exist for the behaviour where a regression
means **a customer is told something untrue**, or **someone sees something they
should not**.

| Spec | Guards against |
| --- | --- |
| Documented question answered | The assistant silently stops using the knowledge base |
| Undocumented question escalated | The assistant starts inventing answers — the single worst regression possible here |
| Request for a person honoured | The handoff keyword path breaking |
| Agent cannot reach `/admin` | A role check being lost, by URL as well as by hidden nav |
| Wrong password rejected | Auth failing open, and the error not being announced |
| Custody track renders with a reason | The interface's one distinctive reading becoming decoration |
| Queue preview is not "No messages yet" | Regression: a streamed reply used to leave the preview blank |
| Widget preview keeps the staff session | Regression: one shared token key signed admins out |
| A returning visitor keeps their transcript | Visitor identity or conversation reuse breaking |

Two of these are regression tests for bugs found while building. Those are the
ones most worth keeping.
