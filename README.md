# Tanggal Tua — Budget Tracker

Weekend spending, made explicitly dependent on weekday discipline.

Weekdays get a flat daily allowance. Whatever is left of that allowance **becomes** the
weekend budget, and whatever is left at the end of the week rolls into the next one — and
at the end of the month, into the next month. Save on Tuesday and Saturday gets roomier;
overspend on Tuesday and Saturday tightens on its own.

Built from `PRDdatebudgettracker.md`, which is the source of truth for this codebase.
Sections 4 (business rules), 7 (data model) and 8 (API contract) are normative: on any
disagreement between the code and those sections, the PRD wins.

---

## Stack

| Layer | Choice |
|---|---|
| Backend | NestJS 11 (Express), TypeScript |
| ORM / DB | Prisma 6 · MySQL 8.0 (InnoDB, utf8mb4) |
| Frontend | React 19 · Vite 6 · TypeScript, served by Nest in production |
| State | TanStack Query v5 |
| Styling | Tailwind CSS v4, mobile-first · "Iris & Sunshine" tokens in `client/src/index.css` (the original "Periwinkle & Butter" brief is kept in `requirements/`) |
| Type | Plus Jakarta Sans everywhere, tabular figures for money |
| Charts | Recharts (lazy-loaded) |
| Auth | JWT HS256 + rotating refresh cookie + argon2id |
| Dates | date-fns / date-fns-tz, everything in Asia/Jakarta |
| Tests | Jest + supertest (server) · Vitest (client) |

---

## Quick start

### With Docker (recommended)

```bash
cp .env.example .env
# fill in JWT_SECRET (openssl rand -hex 32) and, optionally, the SEED_USER_* trio
docker compose up --build
```

The app comes up on <http://localhost:3000>. Migrations run automatically on start, and if
`SEED_USER_EMAIL` / `SEED_USER_PASSWORD` are set **and the users table is empty**, that
account is created with the seven default categories.

To let other people create their own accounts from the login screen, set
`ALLOW_REGISTRATION=true`. It is off by default, so upgrading a personal deploy never opens
sign-ups by surprise; while it is off, `/register` explains that sign-up is closed and
accounts still come from the CLI.

### Local development

```bash
cp .env.example .env          # then fill in JWT_SECRET
docker compose up -d mysql    # or point DATABASE_URL at any MySQL 8
npm install
npm --prefix client install
npx prisma migrate dev
npm run cli -- user:create --email=you@example.com --password=your-password --name=You
npm run dev                   # Nest on :3000, Vite on :5173
```

Open <http://localhost:5173>. The Vite dev server proxies `/api` to Nest.

---

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Nest watch + Vite dev server together |
| `npm run build` | Build the client, then the server |
| `npm start` | Run the production build (`dist/main.js`) |
| `npm test` | Server unit tests — no database needed |
| `npm run lint` | ESLint over `src/` and `test/`, read-only (`lint:fix` applies fixes) |
| `npm run test:e2e` | Full supertest suite — **needs a running MySQL** |
| `npm --prefix client test` | Client unit tests |
| `npm run cli -- user:create …` | Create a user + their default categories |
| `npm run cli -- user:premium --email=…` | Show, grant (`--days`, `--until`, `--lifetime`) or `--revoke` Premium |
| `npm run cli -- categories:recolour` | Move categories off the pre-revamp palette (`--dry-run` first) |
| `npm run backup` | `mysqldump` + receipt storage into one dated tarball |
| `npm run prisma:migrate` | Create/apply a migration in development |
| `npm run migrate:down` | Apply a migration's `down.sql` (see **Migrations** below) |
| `npm run snapshot:before` / `:after` / `:diff` | The migration comparison gate (see **Migrations**) |

`src/` and `test/` are Prettier-formatted, in one commit of their own so the reformat never
sits inside a feature diff. `format:check` reports without touching anything and belongs
next to `lint` in any gate. The client half has its own toolchain and is not covered by
these two scripts.

API docs are served at `/api/docs` in non-production environments only.

---

## How the calculation works

The engine is a **pure function** — no database, no clock, no side effects — in
`src/modules/reports/engine/compute-month.ts`. Everything else is CRUD and presentation.

```
weekday_count      = Mon–Fri days in the month
dailyWeekdayRate   = FLOOR(monthlyBudget / weekday_count)
roundingRemainder  = monthlyBudget − dailyWeekdayRate × weekday_count

for each week segment w (Mon–Sun, clipped to the month):
  weekBudget[w]    = dailyWeekdayRate × weekdayDays[w]
  rolloverIn[1]    = carryIn + roundingRemainder
  rolloverIn[w>1]  = weekRemaining[w−1]
  weekendBudget[w] = weekBudget[w] − weekdaySpent[w] + rolloverIn[w]
  weekRemaining[w] = weekendBudget[w] − weekendSpent[w]

carryOut = weekRemaining[last]  →  becomes carryIn of the next budgeted month
```

Rules worth knowing before changing anything:

- **Money is always an integer number of rupiah.** No floats anywhere on a money path.
  Division uses `Math.floor` and the remainder is carried, never dropped.
- **Negative is legal.** An expense is never rejected for exceeding a budget; deficits roll
  forward exactly like surpluses. The UI marks them red *and* labels them `OVER` — colour
  is never the only signal. The same rule shapes the category palette: every colour clears
  3:1 on both themes and sits at least ΔE 19 from its neighbours, and the donut still names
  every slice.
- **Carry-in never raises the daily rate.** It enters as `rolloverIn[1]` so the daily
  number stays stable and memorable month to month.
- **Nothing derived is stored.** `carry_out_cached` is a pure optimisation; `NULL` means
  "recompute". Any expense or budget change nulls it for that period *and every later one*.
- **A month without a budget is skipped in the carry-over chain**, so a gap month passes
  the carry-over through to the next budgeted month instead of swallowing it.
- **Every date is Asia/Jakarta.** `spent_on` is a bare `DATE`; "today" comes from
  `ClockService`, never from `new Date()` in domain code.

The invariant `carryOut == monthlyBudget + carryIn − totalSpent` is asserted on **every**
call and property-tested over 1000 random distributions. If it ever fails, the
implementation is wrong.

---

## Project layout

```
src/
  common/            clock, errors, filters, pipes, utils (money, merchant, dates)
  config/            zod env schema — the app refuses to boot if it is not satisfied
  modules/
    auth/            login, refresh rotation, guards, rate limit
    users/           user creation + default category seed
    categories/      CRUD, archive instead of delete
    budgets/         budget CRUD, carry-over resolution, cache invalidation
    wallets/         wallet CRUD, resolution, and the switcher's per-type summaries
    transactions/    CRUD, filters, merchant autocomplete (was `expenses/` in v1.1)
    savings/         goal, deposits, withdrawals, advances, friction preview
    transfers/       two-sided moves between wallets
      engine/        compute-savings.ts · allocate-fifo.ts · delay.ts  ← the savings half
    receipts/        view/delete existing receipts, storage abstraction
    scan/            receipt OCR (GoPay, BCA, Jago) that prefills quick add; stores nothing
    notifications/   payment notifications from the phone: device tokens, parsing, pairing
    reports/
      engine/        calendar.ts · compute-month.ts · aggregate.ts  ← the heart
  cli/               user:create
client/src/
  components/        UI primitives and the app shell
  features/
    auth/            login, session, protected routes
    wallets/         switcher, active-wallet context, transfer sheet
    savings/         savings home, setor/tarik sheets, month screen, goal sheet
    expenses/        quick add, history, detail
    reports/         home, week, month (date budget)
    budget/          monthly budget
    notifications/   Perlu dicek, history, and the device tokens in Settings
    categories/      settings, category picker
  lib/               api client, formatting, query keys, WIB date helpers
```

---

## Testing

```bash
npm test                       # 237 unit tests, no database
npm run test:e2e               # 133 HTTP tests against a real MySQL
npm --prefix client test       # 50 tests: formatting, date helpers, receipt rows, wallet choice
npm run lint                   # ESLint, read-only
```

The unit suite covers T1–T13 from PRD v1.1 12.1 and S1–S13 from PRD v2 12.1 — six golden
fixtures (A, B, C for the date budget; D, E, F for savings and transfers), the 1000-case
invariant property test in both its v1.1 and v2 forms, and 24 months of week-segment
continuity. It also boots the whole Nest application against a stubbed database to prove
every route in PRD section 8 and v2 section 10 registers and resolves — and that the v1.1
paths it replaced are gone.

The e2e suite covers E1–E30, including every rule that only exists to be refused: a
withdrawal with no reason, a savings balance driven below zero, a transfer to the same
wallet, and each of the three generic-endpoint doors that must not accept a savings row.

---

## Wallets

From v2 on, an account has many wallets and each wallet's `type` decides which engine
computes its numbers: `DATE_BUDGET` answers "how much may I still spend?", `SAVINGS`
answers "how much do I still have to put in?".

That shape runs through the API. Budgets and reports belong to a wallet:

```
GET  /api/wallets                              # each with the summary its type calls for
PUT  /api/wallets/:walletId/budgets/:period
GET  /api/wallets/:walletId/reports/month/:period
```

Transactions stay at the top level and name their wallet in the body or the query, so
recording a spend does not need one in the URL:

```
POST /api/transactions          { occurredOn, amount, ... }   # default wallet
GET  /api/transactions?walletId=2&kind=WITHDRAW
```

Leaving `walletId` out means the default wallet — the one the migration created, and the
only one that cannot be archived. `kind` must suit the wallet type (a `DEPOSIT` into a
date-budget wallet is a 422), and `direction` is always derived from `kind` by the server.

---

## Savings

A savings wallet has one goal — a target and a deadline — and the engine answers the
opposite question to the date budget: not "how much may I still spend?" but "how much do I
still have to put in?".

```
POST /api/wallets/:walletId/goal              { name, targetAmount, startDate, deadline }
GET  /api/wallets/:walletId/goal              the goal plus every derived figure
POST /api/wallets/:walletId/deposits          { amount, occurredOn, applyToAdvances? }
POST /api/wallets/:walletId/withdrawals       { amount, occurredOn, reason, categoryId }
POST /api/wallets/:walletId/withdrawals/preview   what it costs, in time — writes nothing
GET  /api/wallets/:walletId/advances          what you still owe yourself
GET  /api/wallets/:walletId/reports/savings/:period   one month, with every withdrawal
PATCH  /api/wallets/:walletId/transactions/:id        correct a deposit or withdrawal
DELETE /api/wallets/:walletId/transactions/:id        remove one, undoing what it caused
```

Three rules are worth knowing because they are deliberate, not incidental:

**A withdrawal cannot be saved without a reason.** Not a soft requirement — `reason` is
required by the request schema, trimmed before it is checked, and the savings kinds are
refused by `POST /api/transactions` precisely so there is no second door around it. The
whole feature exists because money used to leave the account with no record of where it
went.

**A deposit that repays a debt is not progress.** `POST .../deposits` answers with
`{ repaid, fresh }`. A 2.000.000 deposit that settles 600.000 of earlier withdrawals is
1.400.000 of actual progress, and it is `fresh` — never the deposit total — that any pace
figure is compared against.

**`outstandingAdvance` is a memo, not a debit.** It is reported next to the balance and
never subtracted from it: the money already left, and the balance already shows that.

**A savings row goes in and out through one door.** `POST`, `PATCH` and `DELETE` on
`/api/transactions` all answer 422 for a deposit or a withdrawal and name the endpoint
above. Each of those carries side effects nothing else performs — a reason and a balance
floor on the way in, and on the way out the release of every repayment allocation the row
made. The generic delete is a *soft* delete, so the `ON DELETE RESTRICT` that is supposed
to protect a part-repaid advance would never even fire. One door means one copy of each
rule instead of two that drift.

The month report answers for a month that saw no activity too — the balance simply carries
through — and its `outstandingAdvanceAtClose` is computed as at that month's end rather
than from today's `returned_amount`, so a repayment made in October does not reach back and
rewrite August.

It also says which categories stand out. There is no per-category budget in a savings wallet,
so each category is measured against its own average over the three months before
(`engine/category-insight.ts`): `OVER` at 20% or more above it, `NEW` when none of those
months had it. Months from before the wallet's first transaction are left out of the average.

Unlike the date budget, a savings balance may not go negative — a budget is a plan, a
balance is a fact about an account.

---

## Transfers

Moving money between wallets is one action that writes two rows — a `TRANSFER_OUT` in the
source and a `TRANSFER_IN` in the destination, sharing a `transferGroupId`:

```
POST   /api/transfers            { fromWalletId, toWalletId, amount, occurredOn }
PATCH  /api/transfers/:groupId   amount, date or note, on both sides at once
DELETE /api/transfers/:groupId   both sides, together
```

They are addressed by the group, never by row: `DELETE /api/transactions/:id` on one side
answers 409 and points here. A half-deleted transfer is money that left one wallet and
arrived nowhere, and nothing in the reports would flag it.

**A transfer lands in the week its date falls in** — not in week 1, and not through the
carry-over. Moving 320.000 to savings on the 3rd makes *that* weekend poorer, where the
tradeoff is still a decision rather than a surprise at the end of the month:

```
Budget minggu ini (5 × 100rb)      Rp 500.000
Terpakai di weekday              − Rp  93.000
Dipindah ke Tabungan             − Rp 320.000
```

Where a transfer sits cannot change `carryOut`, only which week feels it. That falls out of
the amended invariant the engine asserts on every call:

```
carryOut == monthlyBudget + carryIn − totalSpent − transferOut + transferIn
```

Transfers carry no category and appear in no category, merchant or payment-method
breakdown.

---

## Payment notifications

An Android phone can forward GoPay and Jago notifications, so a payment gets in without
being typed. A PWA cannot read other apps' notifications; MacroDroid does it instead.

```
POST /api/ingest/notifications?source=GOPAY|JAGO&at=<epoch>   device token, text/plain body
GET  /api/payment-notifications?view=review|history
POST /api/payment-notifications/:id/confirm | dismiss | split
GET | POST | DELETE /api/device-tokens
```

**Only known wording is recorded unattended.** `PAYMENT_TEMPLATES` in
`src/modules/notifications/parser/parse-notification.ts` holds the exact text of each app's
successful payment. It ships **empty**, so for now every payment waits under *Perlu dicek*.
Add a template only from a real notification, with that text (names masked) as its test.

**One payment, two notifications, one transaction.** A GoPay payment funded by Jago can
notify from both apps. Same amount, different app, at most five minutes apart
(`PAIR_WINDOW_MS`) is one payment, whichever arrives first, and GoPay's merchant wins. Two
notifications from the *same* app are two payments. Jago paying GoPay with no GoPay half
is never recorded unattended, because it may be a top up.

Text without an amount, or carrying a one-time code, is dropped and never stored.

### Setting up the phone

1. In the app: Pengaturan → Catat otomatis → **+**, and copy the token. It is shown once.
2. In MacroDroid, make one macro per app (GoPay, Jago). Trigger: *Notification Received*,
   that app only, any content.
3. Action: *HTTP Request*, `POST`, with
   - URL `https://<your-domain>/api/ingest/notifications?source=GOPAY&at={system_time_ms}`
     (`source=JAGO` in the other macro)
   - header `Authorization` = `Bearer <token>`
   - content type `text/plain`
   - body: the notification title, a line break, then the notification text
4. Insert the title, text and time from MacroDroid's magic text picker instead of typing
   them; the names differ between versions. A missing or invalid `at` just means "now".
5. Exempt MacroDroid from battery optimisation, or Android will stop it in the background.

A notification that arrives while the phone is offline is lost unless MacroDroid retries it.
Never commit a token or put it in an issue. Revoke a lost phone's token in Pengaturan.

---

## Screens

Which wallet is active decides what every screen *is*, so the switcher sits in the header
of all of them and the tab bar is a function of the wallet's type:

| | `DATE_BUDGET` | `SAVINGS` |
|---|---|---|
| 1 | Home | Home |
| 2 | Minggu | Riwayat |
| 3 | Bulan | Bulan |
| 4 | Riwayat | — |
| + | Catat pengeluaran | Setor · Tarik |

The paths do not change with the wallet — `/` and `/month` mean "this wallet's home" and
"this wallet's month" — so every deep link and the back gesture survive a switch. A savings
wallet has no week segments, so `/week` and `/budget` redirect home.

The active wallet is remembered per device in `localStorage`; it is a view preference, not
account state. Its id is part of every wallet-scoped query key, so switching refetches
rather than relabelling the previous wallet's cached figures.

Two screens are worth calling out because their shape is the feature:

**Tarik** puts the reason first, autofocused, before the amount. Asked afterwards it
becomes a formality typed once the decision is already made. Before saving it calls
`POST .../withdrawals/preview` and shows what the withdrawal costs in *time*; the numbers
in that dialog come from the server and are never computed in the browser, or the dialog
could disagree with the home screen. Cancel is on the left and not emphasised, but
"Lanjut tarik" is always one tap away — a withdrawal the app refuses is a withdrawal that
happens outside the app and is never recorded at all.

**Bulan (tabungan)** reuses the weekly receipt card, then lists every withdrawal with its
reason *before* the category breakdown. That order is the point: what you are looking for
when you open it is a sentence, not a percentage.

---

## Migrations

Money data is the whole point of this app, so schema changes carry two things a plain
`prisma migrate` does not.

**A down migration.** Prisma has no native rollback, so any migration that is not a
straightforward add-a-column ships a `down.sql` next to its `migration.sql`, applied with:

```bash
npm run backup                 # always first
npm run migrate:down           # the newest migration
npm run migrate:down 20260914120000_wallets_and_transactions
```

A `down.sql` refuses rather than destroys: if rolling back would drop rows the older schema
cannot represent, it aborts before touching anything and names what is in the way.

**A before/after comparison.** The v2 migration renames `expenses` to `transactions`, and
the gate on it is that every month's report comes back byte-identical:

```bash
npm run snapshot:before        # old code, pre-migration database
# ... apply the migration, deploy the new code ...
npm run snapshot:after
npm run snapshot:diff          # exits non-zero on any difference
```

Both snapshots must be taken on the same WIB day — the report includes `daysElapsed` and
`isCurrent`, and `snapshot:diff` refuses to compare across a date boundary rather than
blanking those fields. If the diff fails, the migration is wrong; fix the migration rather
than compensating in the application layer.

The diff reconciles exactly two documented v2 surface changes and says so on every pass:
the `spentOn` → `occurredOn` rename (v2 10.1) and the additive `transferIn`/`transferOut`
fields (v2 10.4) **while both are zero**. A non-zero transfer figure is left in the
comparison and fails it, because a migration that invented a transfer is precisely what
this gate is for. `SNAPSHOT_STRICT=1` turns both allowances off.

Both gates have been run against the final v2 code, not just written: four months of v1.1
data (one of them deliberately budget-less) came through the migration with every figure
identical and all 107 rows intact, and the rollback returned the schema to a byte-for-byte
match with pristine v1.1 across all 83 column, index and foreign-key definitions. The gate
was then confirmed to still fail on a one-rupiah change and on a fabricated transfer.

---

## Premium & kuota

Plan comes from one column, `users.premium_until`: a date in the future means Premium,
anything else means Free. There is no payment gateway yet; Premium is granted by hand, and
every change is written to the append-only `premium_grants` table.

```bash
npm run cli -- user:premium --email=rani@example.com                 # status + history
npm run cli -- user:premium --email=rani@example.com --days=30 --note="transfer BCA 3/12"
npm run cli -- user:premium --email=rani@example.com --until=2027-06-30
npm run cli -- user:premium --email=rani@example.com --lifetime
npm run cli -- user:premium --email=rani@example.com --revoke
```

`--days` extends from whichever is later, today or the current end date, so a renewal
never eats the days already paid for. Dates are read and printed in `APP_TZ`.

**Receipt scan quota.** Free accounts get 10 scans per calendar month (WIB); Premium is
unlimited. A scan that fails gives its slot back. Over the limit the server answers
`402 PREMIUM_REQUIRED` with `details` naming the feature and the reason, and the client
opens the paywall. `GET /api/account/usage` returns this month's use; every scan response
carries the same snapshot in `quota`. Scans are also rate limited to 10 a minute per user.

The paywall's "Hubungi kami" button opens `PREMIUM_CONTACT_URL` (a `wa.me` link, a form);
without it, the paywall says Premium is coming soon.

---

## Reset password

"Lupa password?" on the login screen emails a link valid for **60 minutes**. Only the
SHA-256 of the token is stored, a link works once, asking again kills the previous link, and
an account gets at most three emails an hour. The answer is the same whether or not the
address has an account. Setting a new password signs every device out.

| `MAIL_DRIVER` | Behaviour |
|---|---|
| `resend` | Sends through [Resend](https://resend.com). Needs `RESEND_API_KEY`, `MAIL_FROM` (verified domain) and `APP_PUBLIC_URL` |
| `log` | Prints the email, link included, to the server log. Development only; refused in production |
| `disabled` | No email; "Lupa password?" is hidden and the endpoints answer 403 |
| *(unset)* | `log` in development, `disabled` in production |

`APP_PUBLIC_URL` is the base of the link (`https://your-domain`). It is never taken from
the request's `Host` header, which the client controls.

---

## Data & akun

Settings → **Data & akun**:

- **Unduh semua data (JSON)** — `GET /api/account/export`, free for everyone, 5 an hour. Every
  row the user owns, soft-deleted transactions and Premium history included; no password
  hash, tokens or usage counters, and no receipt image files.
- **Hapus akun** — `DELETE /api/account` with the current password and the word `HAPUS`.
  Immediate and permanent: every row goes in one transaction, then the receipt files.
  Remaining Premium is lost. Database backups keep the data until they are rotated.

`src/modules/account/user-data.ts` lists every user table for both; a test fails when a new
model with a `userId` column is not added to it.

---

## Security notes

- Every endpoint except login, refresh, health, auth config and forgot/reset password requires a
  bearer token (the ingest one a device token), and **every
  query is scoped by `user_id`**.
- Refresh tokens are stored only as SHA-256 digests, rotated on every use, and revoked
  wholesale when the password changes. The cookie is httpOnly and scoped to `/api/auth`.
- The access token lives in memory on the client only — never in `localStorage`.
- Receipt photo uploads are **disabled**, so no one can fill the server's disk. Receipts
  uploaded before that can still be viewed and deleted from the expense detail page.
- Receipt **scanning** (`POST /api/transactions/scan`) reads a screenshot in memory with a
  local Tesseract model and returns suggested fields only. The image is never written to
  disk or the database, nothing is sent to a third party, uploads are capped by
  `SCAN_MAX_UPLOAD_MB` (default 5), and nothing is recorded until the user confirms the
  prefilled form and presses Simpan.
- Receipt images are streamed through an authenticated, ownership-checked endpoint. They are
  never exposed via static middleware.
- A device token can only post notifications; it cannot read anything. It is stored as a
  SHA-256 digest and stays valid until revoked — changing the password does not revoke it.
- Login is rate limited to 5 attempts per 15 minutes per IP. Forgot/reset password and
  account deletion share that limit.
- A wrong *re-typed* password (change password, delete account) answers
  `401 INVALID_PASSWORD`, distinct from `UNAUTHORIZED`, so the client does not mistake a
  typo for an expired session and sign the user out.

---

## Not in v1

Shared budgets between users, national holiday handling (red dates are
ordinary weekdays), bank/e-wallet integration, non-date budget categories,
multi-currency, push reminders, and PDF/Excel export. Offline **reads** work; offline
writes are deliberately out of scope — a queued expense replayed later would corrupt the
carry-over chain invisibly.

See PRD section 14 for the full v1.1 backlog.
