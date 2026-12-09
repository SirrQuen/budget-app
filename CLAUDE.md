# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## Stack

Multi-user personal finance / budgeting app. Next.js 16 (App Router), TypeScript,
Tailwind v4, Supabase (Postgres + Auth). The data layer lives in `lib/db/`;
the schema lives in `supabase/migrations/`. Path alias `@/*` -> project root.

## Commands

`npm run dev|build|start|lint|test`. `npm test` runs `node --test` (via `tsx`)
over `lib/**/*.test.ts`, `app/**/*.test.tsx`, `components/**/*.test.tsx` and
`postcss/**/*.test.ts`.
These tests are pure: no database connection.

### Testing in the browser

In browser checks, before clicking any Delete or Confirm, read the dialog's
visible text and confirm it names an item you created this session
(ZZ-prefixed). Select destructive buttons by their dialog's accessible name,
never by "first matching button". Never run scripted clicks against
production.

Why: on 2026-11-16 a scripted click on the first "Delete" found inside any
dialog confirmed the hidden delete dialog of a real dev goal, not the test
contribution it was meant for. Hidden dialogs are in the DOM for every row.

## Environments — read before any database or deploy command

Projects are identified by REF, not by name. Names can be changed in the
dashboard; refs cannot. Always report the ref.

| | Name | Ref | Used by |
|---|---|---|---|
| Production | `sorrel-prod` | `ybdwqyihvbokowocvlgq` | mysorrel.com. Real user data. |
| Development | `sorrel-dev` | `tztbebdzlezlhvsbylsf` | localhost (rebuilt from main 2026-10-27) |

Production was `evernestdb` until 2026-10-16. Go by the ref. The previous
sorrel-dev (`jmuqtjbntiqmjmpenywl`, created 2026-10-15) was deleted on
2026-10-27 because a held migration had been left on it (see below); a
command that names that ref is stale.

**The CLI stays linked to sorrel-dev. Never link to production.** Every
command that touches a remote database names its project by ref --
`--remote=<ref>` -- so the link never decides where anything goes. Never
relink on your own, and never add `supabase db push` to a permission
allowlist -- I run it myself, every time, for dev and production.

    npx supabase db push --remote=tztbebdzlezlhvsbylsf    # sorrel-dev
    npx supabase db push --remote=ybdwqyihvbokowocvlgq    # production

Why: the link is one global setting that persists between sessions, and
any bare `--remote` follows it. On 2026-11-03 production was linked ahead
of a push that hadn't happened yet, and two other commands then ran
against it; the confirmation prompt printed "sorrel-prod" and was answered
Yes, because the three prompts before it had said dev. The prompt can't
defend against that. Naming the ref closes the window entirely -- the
"link immediately before, relink immediately after" rule it replaces only
shortened it. Migration 59 was the first production push made this way,
with dev linked throughout. Scripts that only ever mean dev
(`npm run types:dev`, `npm run test:parity`) name sorrel-dev by ref too.

**A held branch's migration must never be pushed to the shared dev
database.** Test it on its own throwaway project, or rebuild dev from main
immediately afterwards. A held migration left on dev silently shapes every
migration written after it: linked-goals' 52 sat on sorrel-dev and
migration 53 was written around it -- against a schema production never
had.

### Before every `supabase db push`

The link and the target are separate. Since CLI 3.0 every database command
targets the LOCAL stack by default; `supabase projects list` says which
project is linked, not where a command writes. A bare `db push` with Docker
running applies migrations to a local stack and reports success while the
remote gets nothing.

Every `db push` carries `--remote=<ref>` -- never a bare `--remote`,
which follows the link -- and you READ THE `Target:` LINE the command
prints and state it in your reply before confirming: project name AND
ref. The ref in the command says where you meant to write; the Target
line says where the command is actually writing. They must match.
`--dry-run` prints the Target line and the migrations it would apply
without applying them; run it first. The same goes for `db query` and
`gen types` (through `npm run types:dev`): `--remote=<ref>`, and read the
Target line. A push to production prints "(not the linked project)" --
correct, since dev stays linked.

A remote `db query` that isn't `--read-only` asks for confirmation, and
in an agent run it refuses instead. That covers every `docs/*-test.sql`
script and `npm run test:parity` (they write, then roll back): I run
those. Never pass `--yes` or `--agent no` to get past it. Read-only
catalog and count queries go through with `--read-only`.

**A test script counts as passed only when its final summary row says
ALL PASS.** The SUMMARY row is the script's last row: total rows, number
false, ALL PASS or NOT PASSED. No summary row -- the run errored or
stopped early -- is not a pass, however many rows came back true.
Record a pass with the summary's figures ("rls-isolation-test.sql: 312
rows, 0 false, ALL PASS"), never "passes" alone. rls-isolation-test.sql,
goal-pace-test.sql and same-goal-money-repro.sql have one; any other
`docs/*-test.sql` script gets one before its next recorded pass, and a
new script gets one in the same change.

Why: on 2026-11-18 rls-isolation-test.sql was found unable to finish on
sorrel-dev since migration 62 (2026-11-09) -- a pre-anchor fixture row
and two dropped function signatures -- while passes were reported for
66 and sections were added for 69-71 that had never run.

Before any `db push` to production, also run:

    git branch --show-current

and state it with the Target line. The Target line says which database;
the branch says which migrations. A held feature branch can carry a
migration that must not ship.

The Target line can end in `· production` for sorrel-dev too -- that is
the Supabase project's own main-branch label, not our production. Go by
the ref.

### Branch changes are announced

When you create or switch branches, say so as the FIRST LINE of your
reply, naming the branch -- and, if you moved more than once, the branch
the working tree is left on. I run database commands against whatever the
working tree is on, and a silent branch change means the migration I
think I'm pushing isn't on disk. Two pushes failed on 2026-11-03 from this
cause: three branches were created that day and the tree moved each time
without a word.

### The CLI is pinned

`supabase` is an exact devDependency in package.json; run it as
`npx supabase ...`, never `npx supabase@latest`. 3.0 changed the default
write target between two runs of the same command, so it doesn't float.
Upgrade deliberately: read the changelog for target, flag and default
changes, bump the pin on its own branch, and update this file with it.

### Never run these

- `supabase db reset --remote` (or the deprecated `--linked`) — destroys
  the remote database.
- `supabase config push` — overwrites remote auth settings that are not
  represented locally.

Ask me to do it in the dashboard instead.

### Before any destructive migration against production

Take a `pg_dump` backup first. Dumps live in `..\sorrel-backups\`, outside
the repo. They contain financial records and password hashes — never commit
one, never read one into context.

### .env.local

It points at `sorrel-dev` (`tztbebdzlezlhvsbylsf`), as it must. Finding it
on production is a stop condition — tell me, don't work around it.

### Secrets

Never print, echo, or read the value of a secret key, database password, or
access token. Matt enters those himself.

### Timezone

Every calendar date means the user's day in `settings.timezone` (an IANA
name the browser reports through `TodayProvider`, updated when they travel;
null or a name Postgres doesn't know means UTC). The database applies it
per request: the `apply_user_timezone()` pre-request hook (migration 40)
sets the session TimeZone, so `current_date` and `timestamptz::date` casts
in SQL are the user's day -- inside an API request. App code never
reads the process clock for a date: the server uses `getToday()`, Client
Components `useToday()`, both derived from the same stored zone. Comparing
two `date` columns needs no zone; turning a `timestamptz` into a date, or a
date into an instant (start or end of a day), must name the user's zone
explicitly, as migration 48's backfill does, because migrations and the
service role run outside the hook, in UTC.

## Rules

- Every table holding user data must have Row Level Security enabled, with a
  policy scoping rows to `auth.uid()`. Never write a query that relies on
  client-side filtering for data isolation.
- The Supabase secret/`service_role` key is server-only. Never reference it in
  a Client Component or any file with `"use client"`. Its one use in app
  code is the Stripe webhook -- see "Billing" under Backend contract.
- All database access goes through functions in `lib/` — pages and components
  never call Supabase directly.
- Money is never a float. In the database it is exact `numeric` dollars
  (`transactions.amount` is `numeric(12,2)`; so are
  `recurring_transactions.amount` and `next_amount`, since migration 61).
  A new money column is `numeric(12,2)`, never bare `numeric`. Pure TypeScript calculations
  that must do arithmetic convert to integer cents internally and back to
  dollars only at the edges (see `lib/safeToSpendProjection.ts`).
- Foreign key columns in this schema have no underscore: `userid`, `accountid`,
  `categoryid`, `goalid`, `recurringid`. Never write `user_id`.
- `amount` is Postgres `numeric` (exact). Never do money arithmetic in
  JavaScript floats — aggregate in SQL, or use a decimal library. Display
  formatting only on the client.
- `transactions.amount` is always positive (`CHECK amount >= 0`). Direction
  comes from `transaction_type`, which is exactly `'Income'` or `'Expense'`
  (capitalized). Never sum `amount` directly.
- Use `signed_amount(amount, transaction_type)` for any signed money math —
  never hand-roll the Income/Expense `CASE`. It's `IMMUTABLE PARALLEL SAFE`,
  so it's safe in aggregates, indexes, and generated columns.
- Liability accounts (Credit Card, Loan) carry negative balances. `v_net_worth`
  depends on this. Collect a positive number from users and negate on write;
  display the absolute value with "owed". Never sum account balances as
  absolute values.

## Money rules — invariants

These have each caused a real bug. Do not relax one without asking.

**Confirmation gates transaction creation. It never gates the projection.**
Every expected income occurrence in the horizon appears in the safe-to-spend
projection whether or not it is confirmed — unconfirmed ones at the low end of
the amount estimate and the late edge of the date tolerance; confirmed ones at
their confirmed values. Obligations already project across the full horizon
without confirmation; income is symmetric with them. Once income passes its
late edge unconfirmed it leaves the projection (counting money that probably
isn't coming over-promises) -- but it never leaves the confirmation queue,
so a late paycheck that does land stays confirmable.

**Confirmation creates every recurring transaction.**
A schedule never writes a transaction -- for any type: income, expense,
transfer, card payment. Only a person's answer in the confirmation queue
does (`confirmOccurrence()` in `lib/db/recurring.ts`, the one write path).
No grace period, no auto-post, no write on app open. Applies to the ledger
only, never to forecasting: an unconfirmed outflow stays in the projection
(counted today once its date passes) until it's answered. Any code path
that writes a recurring transaction without an explicit user action is a
bug, whatever its comment says. See "Recurring transactions" below and
docs/Recurring-Confirmation.md.

**Uncertainty always pushes the forecast down.**
Income: low amount, late date. Obligations: high amount, early date.
A variable schedule has two amounts (migration 58): `amount`, the mean --
shown, and written by a one-tap confirm -- and the cautious one the
projection counts: `amount_low` for income, `amount_high` for an expense.
Never count `amount` for a variable schedule in the forecast, and never
show or write the cautious one as the bill's amount.

**One "leaves the set" classifier, three consumers.**
Spendable Cash, the projection, and the cushion suggestion must all use the
same classifier (`lib/safeToSpend.ts`). Never reimplement it — they will drift.
The projection (`lib/safeToSpendProjection.ts`) uses it directly.
SQL can't call TypeScript, so SQL has twins: `is_spendable_account_type(type)`
(migration 47), the set itself, which `spendable_cash_balance()` (Spendable
Cash) filters on; and `leaves_spendable_set(from_type, to_type)`
(migration 45), built on it, which the cushion calls. Never write the set or
the rule inline in SQL; call those functions. `npm run test:parity` checks
both agree with the TS side on every account type and pair read from
`accounts_account_type_check`. Run it after changing either side or the
account types.
The set is Checking + Cash (migration 54). Checking→cash is NOT money
leaving; checking→savings IS (savings is net worth, not spending money).
Card purchases are NOT counted here;
the card payment obligation already captures them.
Its mirror, `isSafeToSpendIncome` (same file, same set), makes a transfer
INTO the set (Investment→Checking) projection income. A crossing transfer
takes the rules of the side it acts as -- income's late edge and drop-out,
or an obligation's early edge -- never a transfer rule of its own.

**Never discourage the user about spending.**
Forecast copy states facts, names days, names causes. No alarm language.

**A transaction dated before the balance anchor asks; it never guesses.**
The anchor reflects what the bank had POSTED, not what had happened, so
a pending charge that posts later, backdated, isn't in the figure. The
app can't tell that from back-filled history (which is), so the
transaction form, quick add (via the full form), the confirm sheet and
the transfer editor ask "Was it already included in that balance?" --
Yes, it's already counted / No, add it to my balance. The answer is
REQUIRED (`trg_transactions_anchor_answer`, migration 62, refuses a save
without one): defaulting yes reproduces the bug, defaulting no
double-counts history. It's asked on INSERT and when the DATE, AMOUNT or
ACCOUNT changes -- by value, since PostgREST resends them on every save --
never on any other edit: a new description never asks whether an old
charge was in a balance. The edit forms follow the same three. A script
or fixture that writes a pre-anchor row must answer too, or anchor the
account before its history (as docs/leaves-spendable-set-parity.sql
does). The trigger has NO role exemption: it fires for service_role as
for everyone (BYPASSRLS skips policies, not triggers; service_role isn't
a superuser, so it can't switch triggers off with
session_replication_role). A one-off service-role fix that moves a
pre-anchor row's date, amount or account must pass an answer, and is
trusted to pass the right one -- a person running SQL can always write a
wrong answer, which is inherent, not a hole. The only way past the
trigger is the table owner's `alter table ... disable trigger`, which the
docs/*-test.sql fixtures do on purpose inside a rolled-back transaction;
never do it outside one. Never infer the answer from `created_at` >
`opening_set_at`.
It's stored on the row (`counts_despite_anchor`, `anchor_answer_set_at`)
and read by THE anchor rule, `anchor_includes()` -- never a second
comparison. Balances read it through `counts_in_balance()` (below).
Opening the transaction shows the answer given, and always offers "Was
this in your balance?" (or "Change your answer") to answer by choice --
an "isn't counted" line with no way to act on it is never shipped.

**A transaction counts toward a balance from its date, never before.**
The mirror of the anchor rule, in the same place: `counts_in_balance()`
(migration 65) = `anchor_includes()` AND not after `p_as_of`, the
USER'S today -- `current_date` inside a request (migration 40 makes it
their day). Two functions, composed: every balance reads
`counts_in_balance()`; the anchor trigger and `balance_anchor_preview`
read `anchor_includes()` alone, so a future date is never asked the
anchor question. `p_as_of` is required -- null raises, never the anchor
answer alone. Never restate either comparison. Until its date a
Checking/Cash transaction is an expectation in the projection
(`v_future_transactions`, classified by `lib/safeToSpend.ts`, counted on
its date, waiting beyond the horizon like a schedule's occurrence) and
in Upcoming. NO confirmation: the person created it, so it simply
starts counting; if it didn't happen they edit or delete it. In the
list it's ghosted with a dashed leading edge and a date chip ("15 Nov"
-- never "Scheduled", never "Pending"), and settles once on its date
(`lib/datedAhead.ts`). Budget progress, cash flow and category spending
still count it from entry -- deferred, see docs/phase-7-findings.md,
"Budget progress counts future-dated transactions".

**An override is valid only against the anchor it answered.** Any stored
exception to a rule keyed on an anchor (or any other re-settable
reference point) carries the identity of the anchor it answered -- here
`anchor_answer_set_at` = the account's `opening_set_at` -- and applies
only while they match. Setting a new balance supersedes every earlier
answer, because the new figure already reflects them. Nothing is
cleared; the old answer simply stops applying, and the form says so.

## Design language

Dark-first. Bold and confident (Cash App / Monzo), encouraging and
streak-driven (Duolingo). Playful in framing, precise in figures.

### Two colour systems, kept separate

**UI colour** — brand personality. Loud is fine.
**Data colour** — charts, meters, category dots. Validated, never ad hoc.

### Brand (chrome only — never in charts, meters, or status)

  brand gold        #E9B949    hover #F2C866    pressed #D4A32F
  Text on gold is ALWAYS dark ink (#0B0B0B). White on gold fails at 1.83:1.

### Surfaces (navy family, matching the logo)

  page plane        #131322
  card surface      #1B1B2F
  raised surface    #23233A
  hairline border   rgba(255,255,255,0.10)   dividers and cards only
  field border      #6d6d98 (light #8383a0)  every control edge -- inputs,
                    selects, chips. Use FIELD_EDGE / FIELD_CLASS from
                    components/ui/Input.tsx; never restate a field style.
  ink primary       #ffffff     secondary #c3c2b7     muted #8e8c86
  gridline          #2C2C42     baseline  #383850

The eight categorical data colours are re-validated against #1B1B2F and pass
all six checks unchanged. Do not re-step them.

Categorical slots, in this fixed order, never cycled:
  1 blue #3987e5   2 orange #d95926   3 aqua #199e70   4 yellow #c98500
  5 magenta #d55181   6 green #008300   7 violet #9085e9   8 red #e66767

Status (reserved — never used as a series colour):
  good #0ca30c   warning #fab219   serious #ec835a

Sequential (magnitude): one hue, blue, light to dark. Never a rainbow.

### The hard rule

Gold is brand chrome: logo, nav, primary buttons, splash. It never appears as
a data colour, a meter fill, or a status indicator — status warning #fab219 is
the same hue family, and separation depends entirely on gold staying out of
data contexts.

### Hard rules

- **Red never describes the user's money.**
  Never for negative amounts, over-budget states, low balances, shortfalls,
  spending levels, or any data value or status derived from someone's finances.

  Red is permitted in exactly three places:
    1. The Sorrel mark
    2. Destructive-action affordances — delete confirmations and irreversible
       operations
    3. Form validation errors and error banners

  Items 2 and 3 describe the INTERFACE. Item 1 is the brand. Anything that
  describes the user's money is out.
- Theme accents remain gold (dark) and navy (light).
- The mark's colour follows the surface it sits on, not the theme setting.
  Its two tokens are named for the ground: `--mark-on-dark`, `--mark-on-light`.
  A fixed-ground surface (the auth splash, the OG image) uses the matching one
  directly. Never add a per-location alias (`--splash-mark`, `--og-mark`).
- Text never wears a data colour. Values, labels and legends use ink tokens;
  a coloured dot beside the text carries identity.
- Status colour never appears alone — always icon + label too.
- No muted-ink text over the dashboard's scene (`components/SceneBanner.tsx`,
  colours in `lib/scenes.ts`). The date, greeting and "Your Sorrel" use
  secondary ink and hold 4.5:1 in every scene because the scrim behind them
  (`.dash-scene__scrim`) is sized for it: fix contrast there, never by
  changing the text colour or the drawing (docs/Scenes.md). Below 64rem the
  words sit above the scene, with only the plain sky behind them
  (docs/Backdrop.md).
- Big standalone numbers use proportional figures. `tabular-nums` only in
  columns that must align vertically (table rows).
- Exactly one hero figure per view, >= 48px, same sans as everything else.
- Meters: fill carries severity (accent -> warning, never red); the unfilled
  track is a lighter step of the same hue, so state reads across the whole bar.
- Every animation respects `prefers-reduced-motion`.
- Motion uses one signature: the curve in `--icon-anim-ease` (globals.css),
  shared by the nav icon verbs and the dashboard flower's fold. Durations
  differ by job; the curve never does. The brand mark itself is static.
  A `var()` easing inside `@keyframes` is fine to write --
  `postcss/inline-keyframe-easing.cjs` inlines it, because Chrome would
  otherwise run it linear.
- When a shape has rotational symmetry, end a rotation on a multiple of
  it, so the reset to rest is invisible (the gear turns 45deg, not 60deg).
- A nav icon whose shape can't carry its verb gets the shared fallback,
  `.nav-icon--respond`, never nothing -- a still icon among moving ones
  reads as a missed click.
- Green marks income. Expenses and transfers use the theme accent. No colour
  in the app ever marks spending as negative.

### Voice

Second person, present tense, short. Encouraging, never scolding — over
budget is "let's look at this", not a red alarm. Celebrate specifics
("$240 toward Japan") not generics ("Great job!"). Never shame a user for
spending. Never use exclamation marks in anything showing a figure.

## Charts

Pick the form from the data's job, before any colour decision.

| The data is | Use | Never |
|---|---|---|
| One current value | Stat tile (value + delta + sparkline) | A one-bar bar chart |
| The number the page leads with | Hero figure, >=48px, exactly one per view | — |
| One ratio against a limit | Meter | A two-slice pie |
| Magnitude, low to high | Bar/column, sequential one hue | Categorical colour |
| Trend over time | Line; area for a single series | — |
| "This one moved" | Emphasis: one accent hue, rest grey | Categorical |
| More than ~7 classes | A table | More colours |

### Categories in charts (Sorrel-specific)

- Category charts aggregate by **category group** (11), not by category (57).
  Drilling into a group shows its categories.
- Use a sequential single hue for magnitude. `categories.color` is drawn from
  eight shared slots, so several categories carry the same colour -- stored
  colour is unusable as chart identity. It stays an identity dot in lists only.
- Exclude `is_active = false` categories from every chart. Business categories
  are off by default and shouldn't appear in a spending breakdown unless the
  user has enabled them.
  
### Theming
Charts read colours from CSS custom properties only -- never a hex literal in
a component. Both palettes are defined in globals.css; a chart written against
tokens themes itself.

Each theme has its own SELECTED palette. Light is not an inversion of dark:
each set is validated against its own surfaces. globals.css holds the
authoritative values (`--cat-*`, `--dk-cat-*`) and the measurements behind
them. This table mirrors it, so change both together:

  Categorical -- dark      Categorical -- light
  1 blue     #3987E5       1 blue     #1F5FB0
  2 orange   #D95926       2 orange   #B8431A
  3 aqua     #199E70       3 aqua     #0B8068
  4 yellow   #C98500       4 yellow   #96610A
  5 magenta  #D55181       5 magenta  #B03763
  6 green    #008300       6 green    #0A6B0A
  7 violet   #9085E9       7 violet   #6055C4
  8 red      #E66767       8 red      #C23F3F

  Chart chrome            dark            light       token
  page                    #131322         #ECECF2     --page
  surface                 #1B1B2F         #F8F8FB     --surface
  raised                  #23233A         #FFFFFF     --surface-raised
  gridline                #2C2C42         #D8D8E2     --gridline
  baseline                #383850         #C2C2D0     --baseline
  axis/label ink          #8E8C86         #67677A     --ink-muted

The light set passes all six validator checks on all three light grounds.
Every series is at least 4.15:1 there (aqua on --page is the lowest), so no
light series needs extra relief. Re-run the validator against --page,
--surface and --surface-raised before re-stepping any value.

Status colours differ by theme. Both sets are validated:
  dark   good #0CA30C · warning #FAB219 · serious #EC835A
  light  good #097009 · warning #A46609 · serious #A84718
Warning and serious always ship with icon + label.

### Hard rules
- NEVER a dual-axis chart. Two measures of different scale = two charts.
- Categorical hues in fixed slot order, never cycled. A 9th series folds into
  "Other" -- never a generated hue.
- Sequential = one hue, light to dark. Diverging = two hues + grey midpoint.
- Status colours are reserved. Never a series.
- Text never wears a data colour. Values and labels use ink tokens; a coloured
  mark beside them carries identity.
- Bars <=24px thick, 4px rounded data-end, square at the baseline. Lines 2px.
  Markers >=8px. Area fill ~10% opacity. Gridlines hairline, solid, recessive.
- 2px surface-colour gap between touching marks; 2px surface ring on dots.
  Never a border around a mark.
- Legend for >=2 series; none for one.
- Label selectively -- endpoint or extreme, never every point.
- All money renders through the shared <Amount> component.

### Interaction (not optional)
- Line/area: vertical crosshair snapping to nearest X, one tooltip listing
  every series at that X.
- Bar/cell: the mark is the hit target, it lifts on hover, its own tooltip.
- Hit targets larger than the mark. Keyboard focus shows the same tooltip.
- Tooltips enhance, never gate: every value also reachable via direct label
  or table view.
- Insert series/category names with `textContent`, never innerHTML.
- Filters in ONE row above everything, date range first, presets before custom.
  They scope every chart on the page. On refetch, charts hold their previous
  render at reduced opacity -- no skeleton, no layout jump.

## Repo layout

Its own git repo — `supabase/migrations/` and `lib/database.types.ts` live
here directly. `git log`/`git status` reflect this repo only.

## Shipping

Work is not shipped until it is on `main` and `main` has deployed. Vercel
builds `main` to mysorrel.com. One branch per batch, merged when that
batch's verification passes. Never accumulate more than one batch on a
branch.

**Every push to `main` is a deploy.** Every commit that reaches main must
be independently shippable, or be squashed before it gets there; and
`main` is never called "ready to push" while the batch is still open.
Vercel builds the pushed head, so the state a push leaves `main` in is
what testers get, however briefly. On 2026-11-10 `7e651ed` (62 without
its answer link) was pushed as main's head at 00:09, reported ready
before the link was folded in, and was live until the next push at
00:32 -- 23 minutes of a state never meant to ship. See
docs/phase-7-findings.md, "62 without its answer link was live for 23
minutes".

**Merge gate.** Any report saying a branch is ready to merge STARTS by
listing every note in `docs/tester-notes/` marked to go out before deploy
whose Sent line is "not yet". If there are none, say "No tester notes
blocking."
Any branch that adds a cookie or a localStorage key lists it in the
report and updates the privacy policy's cookie paragraph in the same
branch. (Why: the paragraph said "the only cookies Sorrel sets" while
features since had added eleven unlisted keys; corrected 2026-11-17 --
docs/phase-7-findings.md, "Privacy policy and terms (A2)".)

A change that moves a number a tester can see (safe to spend, an
estimate, a balance) gets a dated note in `docs/tester-notes/`: sent
date, migration, merge commit, then the message as sent. One change per
note, never two on the same day, so a moved number traces to a cause.
Matt sends it; draft it with the change, and fill in the merge commit
when it merges. Format: `docs/tester-notes/README.md`.

## Findings and the queue

**Anything raised twice goes in `docs/phase-7-findings.md`, whether or not
it's acted on.** That covers a gap, a recommendation, a doubt about a
screen or a deferred idea, whether it came up in conversation, a review or
a tester's message. Give it a dated entry with a status line and each date
it was raised. A recommendation that's never written down can't build
into a case: "safe to spend doesn't say why" was raised three times and
lost each time, and only stuck the fourth time because it caught Matt
rather than a tester.

`docs/queue.md` is the one written order of work: what's next, what's
held, and what's deferred, with dates. "Do this next" or "ahead of the
queue" means an edit there. An item's detail stays in its findings entry
or spec; the queue only points to it.

## Privacy policy notice

The privacy policy (`docs/legal/privacy-and-terms.md`) promises testers an
email before any material change takes effect. Three kinds of change
trigger it:

- adding a processor (today: Supabase, Vercel, Resend)
- adding a bank connection
- changing deletion behaviour

If work would do any of these, say so before it ships. The policy text
and its "Last updated" date change with it, and testers are emailed
first. Matt sends that email; never send it yourself. The obligation
starts at the first tester account. Dates and status are in
`docs/phase-7-findings.md`, "Privacy policy and terms (A2)".

## Idle sign-out

Two halves. Server: Supabase Auth's inactivity timeout and JWT expiry (30
min, dashboard; `docs/supabase-config.md`), the backstop when JS never runs.
Client: `components/IdleTimeout.tsx`, mounted by `AppShell`, so only
authenticated routes run it -- warning modal at 10 min, sign-out at 15.

- Durations live in one place, `lib/idleTimeout.ts`; override with
  `NEXT_PUBLIC_IDLE_WARNING_SECONDS` / `NEXT_PUBLIC_IDLE_SIGN_OUT_SECONDS`
  to test (e.g. 30/60; restart `next dev`).
- Activity is a person: pointermove, pointerdown, keydown, scroll,
  touchstart, focus. Never a request, a refetch, or a timer.
- Timestamps, never ticks: `lastActivityAt` vs `Date.now()`, re-evaluated
  on an interval, on visibilitychange and window focus, and BEFORE any
  activity is recorded -- the first mouse move after waking a laptop signs
  out, it doesn't count.
- Multi-tab: the timestamp is shared through localStorage, keyed to the
  session's JWT `session_id`, so activity in any tab counts for all, and a
  stale timestamp from an earlier sign-in is ignored.
- Never write activity to the database. That's the `record_login()`
  pattern.
- Timeout lands on `/login?reason=timeout`, which says what happened.
  "Sign out now" from the warning goes to plain `/login` -- it wasn't a
  timeout.
- A save that finds the session gone lands on `/login?reason=expired`
  ("Your session ended. Sign in to carry on."), never the generic error
  and never `reason=timeout`: the server can't tell why it ended. The
  proxy answers a Server Action call with no session with an
  `x-action-redirect` header, not a redirect -- a 307 is followed as a
  POST to /login and surfaces as "Something on our end broke"
  (`lib/sessionEnded.ts`, ruled 2026-11-18).
- The sidebar's Log out writes the same shared record ("manual") before
  its action runs, so the session's other tabs leave at once
  (`announceSignOut`). Log out ends every session; the tab that pressed
  it ignores its own record so nothing cuts that request off.

## A page render never writes

Rendering a page must not create, update, or delete rows. Phase 7 found
three instances: recurring catch-up (`generateDueOccurrences()`, removed
2026-10-17 -- recurring transactions are now created only by confirmation),
`record_login()`, still called from `app/(app)/layout.tsx` and the dashboard
and to be removed, and a third the streak rebuild nearly added, caught
before it shipped. If a feature seems to need a write during render,
say so and stop — don't add it.

## Backend contract

The migrations in `supabase/migrations/` and `lib/database.types.ts` are the
authority on the schema. `~/evernest/DATABASE.md` (a separate repo, not an
ancestor directory) has useful background on schema conventions. It is older
than many migrations here (it still says transfers are unsupported), so
check anything taken from it against the migrations. The contract:

- Balances are computed, not stored — read from views (`v_account_balances`,
  `v_goal_progress`), never balance columns.
- Signup passes `first_name` (required) and, when given, `last_name` and
  `preferred_name` via `auth.signUp()`'s `options.data`. Signup collects
  nothing else -- no username, phone, or other personal data -- except,
  once billing is live (`billing_live()`), an optional friend's invite
  code (`referral_code`), which `handle_new_user()` keeps only when it is
  a Founding 50 member's (migration 90). Rules live in
  `lib/signupValidation.ts`, shared by the form and the server action.
- On signup, the `on_auth_user_created` trigger calls `handle_new_user()`
  (`AFTER INSERT ON auth.users`), which creates the `profiles` row, the
  `settings` row, and default `category_groups`/`categories`. App code must
  never insert into `profiles`/`settings`/`category_groups`/`categories`
  directly — the trigger owns them.
- **Billing (migration 85, docs/Payments.md section 11).** Stripe is the
  one source of truth; Sorrel keeps a copy. `profiles.subscription_plan`/
  `subscription_status`, `getPlan()` and `getStripeSubscription()` are
  retired. Tables: `billing_customers`, `subscriptions` (keyed by
  `stripe_subscription_id`, at most one live per user), `billing_emails`
  (queue and log, each email once), `billing_consents` -- users SELECT
  their own, nobody writes them but the functions below; `stripe_events`
  and `billing_launch` are operator-only.
  - **Access is ONE rule:** `billing_access_state(uid, now)` -- beta,
    subscribed (trialing/active/past_due), launch_window, ended,
    needs_plan. `has_access()` and `billing_status()` read it; the app
    reads `getBillingStatus()` (`lib/db/billing.ts`) and `hasAccess()` /
    `billingRedirect()` (`lib/billing.ts`). Never restate it.
  - **Without access, writes are refused in the database:** RESTRICTIVE
    insert/update/delete policies on `has_access()`, and the
    statement-level guard trigger `refuse_write_without_access()` on
    every user-data table (that's the check in every writing definer
    function). A new user-data table gets both, in the same migration.
    Reads of their own rows stay open (the export). The proxy sends the
    account to `/billing/ended`; never put the check in
    `apply_user_timezone()`. ONE write is allowed without access:
    `report_time_zone()` (migration 86), the caller's
    `settings.timezone` only, because every billing date shown or agreed
    to is the user's day. The billing pages show nothing until it's
    stored (`components/BillingTimeZone.tsx`). Never widen it.
  - **The launch switch** is `billing_launch.live_at`, per project, set
    by Matt with SQL; null = beta, everyone free, nothing reaches Stripe.
  - **The webhook is the only writer**, `app/api/stripe/webhook/route.ts`,
    with `SUPABASE_SECRET_KEY` -- the one use of the secret key in app
    code (ruling 1). That role can only EXECUTE the SECURITY DEFINER
    `billing_*` functions; it holds no privilege on any table. Never use
    the key anywhere else, and never grant it a table.
  - **The Founding 50 and referrals (migration 90, Payments.md 3 and
    13).** The founding offer is ONE rule, `billing_founding_offer()`;
    a claim (`founding_claims`) is once per user, ever, so a forfeited
    founding price never comes back. The browser never chooses a
    coupon: the webhook checks the offer again and creates the 3-phase
    schedule after a setup-mode Checkout. A founding member's schedule
    is cancelled and undone by Sorrel (`cancelFoundingSchedule()` /
    `undoFoundingCancel()`, Settings → Billing), never the portal,
    whose cancel releases the schedule; their portal has cancel off.
    Paid invoices are recorded once (`billing_invoices`); a referral is
    decided on the referred friend's third paid invoice in
    `billing_invoice_paid()`, and its free months are added in Stripe
    by `applyFreeMonths()` (a free phase on a schedule, `trial_end` on a
    plain subscription) and recorded once. Never grant months anywhere
    else.
  - **Deletion is one path:** `delete_user_data(uid)`, called by
    `delete_own_account()` and the 12-month lapsed-data job alike. Before
    it, `deleteAccountAction` cancels any Stripe subscription immediately
    and voids open invoices; if that fails, nothing is deleted.
- Username login resolves server-side only (`email_for_username()` is
  `service_role`-only). The app has no username login yet, and signup
  collects no username. This is the rule for when it's built.
- `transaction_type` is only `Income`/`Expense`, but transfers ARE supported
  (migration 07): a transfer is two rows sharing a `transfer_group_id` -- an
  Expense leg on the source account, an Income leg on the destination, no
  category on either -- inserted together by `createTransfer()` in
  `lib/db/transactions.ts`. Every income/expense/spending aggregate must
  exclude rows where `transfer_group_id is not null`, or a transfer inflates
  both sides. Recurring transfers exist too (`recurring_transactions.to_accountid`).
  One second insert path: `import_transactions()` (migration 76) inserts
  an imported transfer's two legs inline in the import's one transaction,
  both carrying `import_id`. It can also make an existing PLAIN row the
  other leg (keeping that leg's own date). It keeps the row's prior
  category in `import_pairings` so `undo_import()` can restore it. A
  third: `make_transfer()` (migration 80, "Turn into a transfer") makes
  an existing plain entry a leg, joining a plain entry on the other
  account or inserting the other leg, and keeps the categories in
  `transfer_conversions` for `undo_make_transfer()`; an added leg is
  asked import's "same bill?" question. Separating an IMPORT-joined
  transfer (`separate_import_transfer()`) never deletes the imported
  side -- it's bank data; it takes a category the person picks. Which rows can
  become a leg, or be joined, is ONE check, `transfer_leg_refusal()`,
  read by both import and conversion -- never restate it. Any other new
  transfer still goes through `createTransfer()`.
- A transfer is ONE THING WITH TWO LEGS. An existing transfer is written
  only by `update_transfer()` (migration 59) -- both legs in one call,
  SECURITY DEFINER scoped to `auth.uid()` -- through `updateTransfer()` /
  `updateTransferAction`. Opening either leg opens the transfer editor;
  a leg is never edited alone. The database enforces it:
  `trg_transactions_transfer_pair` refuses any other UPDATE of a leg, and
  `updateTransactionAction` refuses a leg id. A one-off service-role fix
  opens the gate with `set_config('sorrel.transfer_edit', 'on', true)`.
  Swapping from and to swaps direction -- the Expense leg is always the
  source. Anything that counts a schedule's occurrences counts
  `distinct coalesce(transfer_group_id, id)`, never rows: a confirmed
  transfer is two rows and one occurrence.
- Accounts/categories are soft-deleted (`is_active`), never hard-deleted.
  Goals archive the same way (`goals.is_active`, migration 53); an
  archived goal's contributions are kept. `goals.status` is not used for
  archive or completion.
- `goals.completed_at` is kept by triggers (migration 53) on every
  contribution or goal write -- the app never writes it. The completion
  panel is the RESPONSE of the server action whose write moved it from
  null to set (`lib/actions/goals.ts`); nothing stores a pending
  celebration, and no render detects completion. When linked goals land,
  detection moves to whatever action changes the linked account's balance.
- Regenerate `lib/database.types.ts` after every migration (see "After any
  migration" below).

## After any migration

1. `npx supabase db push --remote=<ref>` -- dry run first, state the
   `Target:` line (see "Before every `supabase db push`")
2. `npm run types:dev` -- regenerates `lib/database.types.ts` from
   sorrel-dev by ref and writes it as UTF-8 (`scripts/gen-types.ts`).
   Never `gen types ... > lib/database.types.ts`: Windows PowerShell 5.x's
   `>` writes UTF-16LE, git stores the file as binary, and `git diff`
   shows nothing (2026-11-03). Review the diff before committing.
3. Commit both together
4. If it created or recreated a view: run `docs/view-acl-check.sql`
   (read-only) on each project it reached, and report how many views it
   checked as well as how many failed

### Any migration that creates a view uses migration 57's grant block

That includes a view that is dropped and recreated. Revoke from all four
roles, then grant exactly what the baseline views carry:

    revoke all on table public.v_x from public, anon, authenticated, service_role;
    grant select, references, trigger, truncate, maintain on table public.v_x to authenticated;
    grant references, trigger, truncate, maintain on table public.v_x to service_role;

The one exception: an operator-only view (today `beta_applications_readable`,
migration 78) gets the revoke and NO grants, so only its owner (the
dashboard) reads it. It's listed in `docs/view-acl-check.sql`'s
operator-only set.

Never 59's two-line form (`revoke ... from public, anon; grant select ...
to authenticated`). A new object picks up the PROJECT's default
privileges, and those differ between our projects (`pg_default_acl`,
checked 2026-11-10): on sorrel-dev, the stock Supabase defaults give
anon, authenticated and service_role every privilege; production's were
reduced at some point to `Dxtm`. The two-line form is right only on a
project whose defaults match production's. A migration can't know which
project it is running on, and any new project starts with the stock
defaults. 59 and the first draft of 65 both left authenticated holding
insert, update and delete on dev.

"Writes fail anyway because the view isn't updatable" was true of both.
It depends on the view's SHAPE: joins and subqueries make a view
non-updatable. Simplify the view later and the grant goes live without
anyone touching it. Safety never rests on that incidental property; the
grant itself must be right. Every view also carries
`with (security_invoker = true)`, or it reads as its owner and returns
every user's rows to every user.

**Never run `supabase config push`.** It overwrites remote auth settings not
represented locally. Auth configuration lives in the Supabase dashboard and is
recorded in docs/supabase-config.md.

## Data layer rules

- All database access goes through `lib/db/*.ts`. Pages and components never
  call Supabase directly.
- FK columns have no underscore: userid, accountid, categoryid, goalid, recurringid.
- RLS scopes every query to the current user. Never add a userid filter as a
  security measure — it creates the illusion RLS is optional.
- But PostgREST requires an explicit filter on UPDATE and DELETE (error 21000).
  Always target the rows you mean, normally by primary key. Filter for intent,
  never for security.
- Use .maybeSingle() for any read that can legitimately return nothing. Reserve
  .single() for fetches by primary key where absence is genuinely an error.
- On INSERT, userid must be set explicitly from the server session
  (getClaims), never from client input.
- transactions.amount is always positive. Direction is transaction_type,
  exactly 'Income' or 'Expense'.
- A trigger requires transaction_type to match the category's category_type.
  Category pickers must filter by the selected type.
- Never aggregate money in JavaScript. Use the v_* views, or sum
  signed_amount(amount, transaction_type) in SQL.
- profiles: SELECT plus UPDATE on only first_name, last_name, username,
  phone, preferred_name, lastlogin, updated_at. Nothing else is writable.
- Never display a user's name or email ad hoc — resolve it through
  `lib/displayName.ts` (greeting vs sidebar identity). The full email is
  shown only in Settings.
- "Today" is the user's calendar day in `settings.timezone`, never the
  process clock's. Server code uses `getToday()` (`lib/db/settings.ts`);
  Client Components use `useToday()` (`components/TodayProvider.tsx`) --
  they also render on the server, where `new Date()` is UTC. SQL
  `current_date` is already the user's day: the `apply_user_timezone()`
  pre-request hook (migration 40) sets the session TimeZone per request.
  That hook runs on EVERY API request for every role -- anything that can
  make it raise takes the whole API down (migration 42).
- Never parse a bare `date` column with `new Date("YYYY-MM-DD")` (UTC
  midnight, renders as the previous day west of UTC) -- use
  `parseLocalDate()`; do calendar arithmetic with `addDaysISO()`.
- `bank_holidays` follows the Federal Reserve calendar: Sunday holidays
  are observed Monday, Saturday holidays are NOT observed Friday (the Fed
  is open). See migration 41.
- **A page render never writes.** Writes belong in server actions or
  scheduled work. One known violation, to be removed, not copied:
  `record_login()` (every full page load and dashboard view). Recurring
  catch-up was the other; it was removed 2026-10-17. The streak rebuild
  nearly added a third. See `docs/phase-7-findings.md`.
- `transactions.is_estimated` is TRUE when the amount was never supplied
  by a person, FALSE when it was (migration 58; it was briefly deprecated
  by migration 50). True: a one-tap "It landed" (or Confirm all) on a
  variable schedule -- it confirms the event, not the amount -- and the
  removed catch-up's pre-2026-10-17 rows. False: a fixed schedule's
  one-tap (its stated amount), a card payment at an entered statement
  amount, an amount the person changed in "It was different" (saved
  unchanged, it stays true), anything entered by hand. Changing a row's
  amount clears it, by trigger (`trg_transactions_amount_supplied`), on
  every path; editing anything else doesn't. The rule lives in
  `confirmedAmountIsEstimated()` (`lib/confirmationQueue.ts`). Every
  recurring estimate skips true rows -- an estimate is never built from an
  estimate -- so someone who only ever taps keeps the schedule's own
  amount. The transaction list marks them "Approximate".
- **A budget amount is standing, not monthly.** Each category shows its
  own row for a month, else its most recent earlier row ("carried from
  October"), per category -- derived by `budget_progress_for_month()`
  (migration 63), never written. No rollover job, no rows created by
  opening a page. Editing an amount writes ONE row, that category and
  month (`setBudgetForMonth`, an upsert on
  `budgets_one_per_category_month`); the rest keep carrying. $0 is a
  budget and carries -- never "Unbudgeted"; it's On Track until something
  is spent. Archived categories don't carry. An edit never changes a
  budget's category or month.
- **"Stop budgeting" is a tombstone, never a delete.** A row with
  `not_budgeted = true` means "deliberately not budgeted from this month
  on"; it carries like an amount, so deleting a month's row (which would
  bring an earlier amount back) is not offered at all. Setting an amount
  again replaces it for that month. Tombstones never appear as budgets.
  Anything reading budget history counts CARRIED months
  (`budget_progress_for_month`), never only explicit rows -- under
  standing amounts most months carry.
- "First login" is decided when the session starts (`lib/auth/firstSession.ts`),
  never from `lastlogin`, which `record_login()` stamps on every request.
- Billing state is read with `getBillingStatus()`; it is written only by
  the webhook's `billing_*` functions (see Backend contract, "Billing").
- Never use the service role key in application code, with ONE
  exception: `app/api/stripe/webhook/route.ts`, whose key can only
  execute `billing_*` functions (ruling 1). Nothing wider.
- Cross-user isolation is asserted by `docs/rls-isolation-test.sql` (two
  throwaway users, one transaction, rolled back). Run it after any change to
  tables, views, grants, policies or functions. There is no in-app test
  harness: `app/db-test/page.tsx` was deleted 2026-10-07 because it was
  deployed and wrote the visitor's real data. Never add a page that does.

## Recurring transactions

A schedule produces an EXPECTATION, never a transaction. The app has no bank
sync, so it cannot know a payment cleared or a paycheck landed -- so it asks.
When an occurrence's date comes it enters the confirmation queue, and only
the user's answer writes to the ledger. Four answers:

- **Landed as expected** -- one tap. Writes the predicted amount on the
  predicted date (or today, if it landed early inside its tolerance). For
  a variable schedule the row is `is_estimated` (see Data layer rules).
- **Landed differently** -- amount and date, both pre-filled, both
  editable, always. The confirmed date IS the transaction date; there is no
  second date column anywhere.
- **Hasn't landed yet** -- writes nothing. The expectation is untouched,
  stays in the projection, and the queue asks again tomorrow (a cookie, not
  a column). No revised dates in v1.
- **Not happening** -- drops this occurrence only (the schedule advances a
  cycle); the schedule stands.

Plus **Confirm all as expected** for the whole queue: exactly the items
shown, each once. Never an automatic write.

The queue is a queue, never a modal: nothing is blocked while it has items.
"4 to confirm" -- neutral ink, never "overdue", never a status colour,
never red. Housekeeping, not failure. One item per schedule (one cursor,
`next_run_date`); when more than one cycle is open the item says how many.
`lib/confirmationQueue.ts` is the single source of what's in it -- the
dashboard, its count and the recurring page all read it. Never re-derive
"needs confirming" anywhere else.

Every upcoming amount shown anywhere carries what it rests on: "$151
(average of last 3)", "$1,850 (fixed)" (`AmountBasisTag`,
`lib/amountBasis.ts`). The basis is decided in SQL beside the amount, in
`v_recurring_amounts` (migration 59) -- every schedule, paused ones
included; `v_upcoming_recurring` and the recurring page both read it.
Never compute an upcoming amount, or its label, anywhere else. What the
forecast counts is labelled by what it counts ("highest of last 3"), what
the queue shows by what it shows ("average of last 3").

The predicted amount (`v_upcoming_recurring.amount`): a fixed schedule's
stated amount; a card payment's entered statement amount, else what the
card owes; otherwise the MEAN of the last three amounts a person supplied
for it (`is_estimated` false), or the schedule's own amount with fewer than
three -- never "the last confirmed amount". The forecast counts the
cautious twin instead: `amount_high`, the max of the same three, or
`amount_low`, the min (below three, the more cautious of the schedule's
amount and anything supplied). docs/Recurring-Amounts-and-Transfer-Editing.md assumed the next
occurrence carries the last confirmed amount forward; it never did.

A confirmation dated before an account's balance date is allowed; the
confirm sheet asks the same "was it already included?" question as the
transaction form, from the same SQL rule (`balance_anchor_preview`,
migration 62). A one-tap "It landed" can't answer it, so the queue opens
the sheet instead; Confirm all leaves those items and says how many
("2 items need an answer").

**When a schedule ends is ONE rule** (migration 79, ruled 2026-11-22):
an occurrence belongs when its SCHEDULED date (the cursor, never the
business-day-adjusted `next_due_date`) is on or before `end_date`, and
fewer than `occurrence_limit` are done. Done = linked occurrences
(`recurringid`, a transfer's legs once): "Not happening" never counts,
deleting a confirmed transaction brings its occurrence back. Never
compared to today: the last occurrence on or before the end date stays
in the queue and the forecast until answered. Finished is derived,
never stored -- raising N or extending the date revives it; a finished
schedule sits in the Recurring page's "Ended" section, counted nowhere.
SQL: `recurring_is_finished()`, exposed by `v_recurring_state` and
filtered on by `v_upcoming_recurring`. TS: `lib/recurringEnds.ts`, used
by `expandOccurrences` and same-bill. Never write an end comparison
anywhere else. `npm run test:parity:ends` runs
docs/recurring-ends-test.sql and checks the twins agree.

- `transactions.recurringid` non-null means the row was confirmed from a
  schedule -- or is the row the schedule was made from (below). Nothing
  else distinguishes them.
- **"Make recurring": the source transaction IS the first occurrence.**
  Saving links it -- `link_transaction_to_schedule()` (migration 60) sets
  its recurringid, both legs of a transfer -- so it counts toward
  `occurrence_limit`, feeds the estimate, and `recurring_tx_no_double_post`
  can see it. The first date defaults to the occurrence after it (following
  Repeats until the person sets one), never today. A source on a different
  account or direction than the saved schedule isn't linked. Never create
  a schedule from a transaction without linking it: an unlinked source is
  asked for again by the queue, and "It landed" writes it twice.
- Those rows carry a small recurring icon in lists -- an icon, not a
  separate status or a different colour. They are normal transactions.
- Editing or deleting one is unremarkable: no extra confirmation, no
  warning, no special path -- except the scope question below.
- Editing the AMOUNT of one asks the scope: **Just this one** / **This and
  future occurrences** (`components/EditScopeChoice.tsx`,
  `lib/recurringEditScope.ts`). Default: this and future for a fixed
  schedule, just this one for a variable one. Shown whenever the amount
  differs, whatever the default -- never propagated silently. "This and
  future" sets the schedule's `amount` (a transfer's inside
  `update_transfer()`); the server reads the stored amount and the
  schedule itself, never the form's. Dates aren't asked about.
- Deleting a schedule must NOT delete transactions already confirmed from
  it. `recurringid` is ON DELETE SET NULL; that history is real.
- Transactions the old catch-up created before 2026-10-17 stay as they are.
  Never retroactively mark them unconfirmed.

### Counting, and the safe-to-spend boundary
- Until it's confirmed, a recurrence is a COMMITMENT: it appears in
  `v_upcoming_recurring` and is subtracted from safe-to-spend -- on its
  early edge, and from today once that has passed.
- When it's confirmed it becomes a TRANSACTION: it leaves the commitments
  list (the schedule advances a cycle) and reduces the account balance
  instead.
- The money is counted exactly once. The hero number must NOT change at that
  boundary -- if it jumps, something is double-counting. A date passing with
  no answer changes nothing either: no write, still counted. Both pinned by
  `lib/confirmationQueue.test.ts`.

### Confirmation writes
- `confirmOccurrence()` is the only write path; `skipOccurrence()` is "not
  happening". Both claim the occurrence first: the schedule advances only
  while `next_run_date` still holds the value read, so of two racing answers
  exactly one writes. A failed insert puts the schedule back, so the
  occurrence stays open and counted rather than silently skipped.
- Every answer is keyed on the occurrence's due date; a stale button acts on
  nothing rather than the next cycle.
- Before writing, `confirmOccurrence()` looks for a row already carrying
  the schedule's recurringid: on the date being written, it refuses; in
  the occurrence's window (due date give or take `date_tolerance_days`),
  it refuses a one-tap "as expected". The queue shows the same fact on the
  item first (`alreadyRecorded()`, `lib/confirmationQueue.ts`). Linked
  rows only -- never a same-amount, same-day match on unlinked rows: two
  $5 coffees on a Tuesday aren't a duplicate, and a warning that cries
  wolf gets dismissed by reflex.
- **"Is this the same bill?" is the one exception, and it asks.** A
  schedule's NEXT occurrence and an unlinked entry dated after today,
  same account (both ends for a transfer), direction and exact amount,
  dated within the schedule's tolerance, are both counted by the forecast
  (migration 65) -- one bill twice. `lib/sameBill.ts` is THE match;
  Upcoming, the after-save question and the answer's server check all
  read it. Never auto-merge. "Yes" is `confirm_same_bill()` (migration
  66): links the entry AND steps the schedule past the occurrence in one
  call -- linking alone counts it twice and asks on the day. "No" is a
  row in `same_bill_answers`, never asked again, always reversible
  ("Change your answer" on the entry). Deleting a "Yes" entry puts the
  occurrence back (`trg_transactions_restore_same_bill`) while
  `same_bill_restores()` holds; otherwise the delete confirmation says
  the bill leaves the forecast and when the schedule picks up. Checked by
  `docs/same-bill-test.sql`. The eventual shape -- "filled" derived on
  read, no cursor step -- is deferred in `docs/queue.md`.
- `recurring_tx_no_double_post`, unique on
  `(recurringid, transaction_date, transaction_type)` (migration 19), still
  stands: a schedule can't have two transactions of one type on one date.
  Confirming two cycles onto one day is refused with a message.
- Checked against the database by `docs/recurring-confirmation-test.sql`
  (one throwaway user, rolled back).

## Prompt timing

When something asks the user, and what each ask can write.

- **Confirmation queue** -- every recurring type. An occurrence enters on
  `confirmationOpensOn(dueDate, date_tolerance_days)`
  (`lib/recurringSchedule.ts`): the expected date for a fixed schedule,
  the early edge for an approximate one (it can land up to that many days
  early). It stays until answered; there is no closing date. Writes a
  transaction only on "landed".
- **Coming up** -- the same queue item, a second state, never a second
  list. From `COMING_UP_DAYS` (5) before the due date until the confirm
  window opens: "Rent · $1,850 · Friday" -- the weekday, never "in 5
  days", "due soon" or "overdue"; neutral ink and a calendar icon, no
  colour, no count badge. When the window opens early (tolerance >= 5)
  the window IS the reminder and coming-up never shows. "Got it" hides
  it until the window opens (a cookie, `lib/comingUpDismissed.ts`); it
  never touches the confirmation. Never counted, never in Confirm all.
- **Statement amount** -- variable card payments only. From the
  statement date (`statementDateForCycle`) through the payment's adjusted
  due date (`isAwaitingStatementAmount`). Revises the expectation
  (`next_amount`), which the projection and the queue's "landed as
  expected" then use. Never writes a transaction.
- **Raw vs adjusted date.** `next_run_date` is an internal cursor and
  never reaches the user -- not displayed, not deciding copy, not called a
  due date. `next_due_date` (after business-day timing) is what's shown
  and what the forecast counts. The statement walk-back reads the cursor;
  pass both through `StatementCycle` (`lib/recurringSchedule.ts`), never
  as positional strings.
- **Fixed vs approximate** is `date_tolerance_days` on the schedule (0 =
  fixed), available on every type including transfers (migration 50). One
  concept, three readers: the queue opens on the early edge; the projection
  counts income on the late edge and obligations on the early edge
  ("Uncertainty always pushes the forecast down"). Never add a second
  date-variance concept.
- Asks are quiet lines and a queue, never modals, never badges in a status
  colour.
