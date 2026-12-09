# Payments: Stripe subscriptions and the Founding 50

**Sorrel takes payments through Stripe, using these Stripe products:**
- the hosted checkout page;
- Stripe's subscription billing;
- Stripe's customer portal.

**Card numbers never touch Sorrel. Stripe is the record of who has paid. Sorrel keeps a small copy of each subscription's state, updated only by messages Stripe sends to Sorrel (webhooks).**

This doc covers:
1. prices;
2. Matt's Stripe setup (step by step);
3. the Founding 50 in Stripe;
4. the enrollment screen;
5. emails;
6. how Sorrel learns about payments;
7. access rules;
8. cancelling and failed payments;
9. policy and terms changes;
10. the build, in three prompts.

**Billing stays switched off until launch day** (`BILLING_LIVE_AT`, the same pattern as `foundingLive`). It's built and tested in Stripe's test mode against `sorrel-dev`. Production gets live keys only at launch.

Nothing here is legal or tax advice. Before launch:
- a subscription lawyer should review sections 4, 5, 8 and 9;
- an accountant should advise on business setup and sales tax.

---

## 1 · Prices

| Plan | Regular | Founding 50 |
|---|---|---|
| **Monthly** | **$6.99 / month** after a 31-day free trial | 3 months free, then **50% off the first 6 paid months** (about $3.50 each; the screen shows Stripe's exact figure), then $6.99 |
| **Annual** | **$70 / year** after a 31-day free trial (save 17% vs $83.88) | 3 months free, then **$35 for the first year**, then $70 / year |

**Stripe fees** at [2.9% + 30¢ plus 0.7% for Billing](https://stripe.com/en-us/billing/pricing) (US cards):

| Payment | Stripe's fee | Sorrel keeps |
|---|---|---|
| $6.99 monthly | ≈ $0.55 | ≈ $6.44 |
| $70 annual | ≈ $2.52 | ≈ $67.48 |
| $3.50 founding monthly | ≈ $0.43 | ≈ $3.07 |
| $35 founding annual | ≈ $1.56 | ≈ $33.44 |

The fixed 30¢ is why annual plans keep more per dollar. The enrollment screen nudges gently toward annual, never pushily.

### Matt's decisions (2026-12-02)

1. **Regular users get a 31-day free trial,** with a card required up front. (14 days until 2026-12-08; see section 12, "The trial is 31 days".)
2. **Founding 50 members must claim their offer within 30 days of launch.** After that, it expires and they subscribe at regular prices. Update `docs/Founding-Gardeners.md` §2.2 from "e.g. 60 days" to **30 days**.
3. **No refunds for partial periods.** Cancelling never cuts access short: the person keeps full access until the end of what they've paid for, or the end of their free trial. **Cancelling and deleting an account are separate actions** (section 7).
4. **After a subscription ends and isn't renewed, there's no access to the app.** The one exception is the "Your subscription has ended" page (section 7), where the person can resubscribe, export their data or delete their account. They can still get to their own data.
5. **Founding 50 members stay free until launch,** as promised.

### Also decided: launch day for existing accounts

When billing goes live, every existing account gets **30 days of full access** to subscribe. That's the same window the Founding 50 have to claim their offer. Each account gets email and in-app reminders at 14 days and 3 days before its window ends. After that, the normal rules apply. Nobody wakes up locked out on launch morning.

### Also decided: data from lapsed accounts is kept for 12 months

When a subscription ends and isn't renewed, the account's data is kept for **12 months after the end date**. That way, someone who comes back finds everything as they left it.

- **Reminders:** we email them **30 days** before the data is deleted, and again **7 days** before.
- **Resubscribing** at any point before deletion restores full access.
- **Deletion** is done by a daily scheduled job (pg_cron), never during a page load. It uses the same deletion path as "Delete my account", so the data removed is exactly the same.
- **What deletion does not touch:** Stripe's payment records, and any payment records Sorrel must keep for tax purposes.
- **The emails are recorded once each,** so they can't repeat.

---

## 2 · Matt's Stripe setup (test mode first)

Do these yourself, in the Stripe dashboard. Never paste a secret key into chat or into the repo.

### Account

1. Sign up at stripe.com with your business details. Stripe asks for identity verification and a bank account for payouts. Ask your accountant whether to sign up as a sole proprietor or set up an LLC first.
2. **Turn on two-factor authentication** (Settings → Personal details → Security).
3. **Public details** (Settings → Business → Public details):
   - business name **Sorrel**;
   - support email **hello@mysorrel.com**;
   - website **mysorrel.com**;
   - your terms and privacy URLs;
   - the business description, which names the regular trial: **31 days** (changed from 14 in the sandbox 2026-12-08).
4. **Statement descriptor:** **MYSORREL.COM**. This is what appears on people's card statements. Use something recognisable, because unrecognised charges become chargebacks.
5. **Branding** (Settings → Branding): the Sorrel mark, the dark background and gold accent `#E8B44A`.

### Work in a sandbox (test mode)

6. Switch to a **sandbox** (Stripe's test environment). Do everything below there first. It uses fake cards like `4242 4242 4242 4242` and fake money.

### Products and prices

7. **Product catalog → Add product** "Sorrel" with two prices:
   - Recurring, **$6.99 per month**, lookup key `sorrel_monthly`.
   - Recurring, **$70 per year**, lookup key `sorrel_annual`.
8. **Coupon** (Product catalog → Coupons): **one** coupon, `founding_half`: 50% off, duration **Forever**.

   It's limited to the right number of payments by the founding schedule, not by the coupon itself (see the Phase 1 rulings). If you already made `founding_monthly` and `founding_annual`, archive them.

   Never create a promotion code for either. Sorrel applies them on the server, only for verified Founding 50 members.

### Billing settings (Settings → Billing)

9. **Customer portal:**
   - Allow: update payment method, view invoice history, **cancel subscription → at end of billing period**.
   - Turn off: switching plans, for now.
   - **Turn off: pausing subscriptions** ("Pause plan"). A paused subscription isn't trialing, active or past due, so Sorrel would lock a paying person out. Done in the sandbox 2026-12-08; repeat in live mode at launch (step 18). Founding members get their own configuration (cancel and pause off), made by the app on first use; nothing to set up for it.
   - Optionally ask for a cancellation reason.
   - Link your terms and privacy pages.
10. **Subscriptions and emails:**
    - **Turn on** the reminder email before a free trial ends.
    - **Turn on** the emails about failed payments and expiring cards.
    - **Turn on** upcoming renewal reminders for annual subscriptions, and set the timing to 30 days if offered.
    - **Smart Retries: on**, retrying for up to **2 weeks**. After all retries fail, **cancel the subscription**.

    The menu names may differ slightly. Tell Claude Code what you see.
11. **Card updater:** leave it on. It updates saved cards automatically when banks reissue them.
12. **Radar** (fraud screening) is on by default. Leave it on.
13. **Stripe Tax:** leave it off for now and ask your accountant when Sorrel needs to collect sales tax.
13a. **Payment methods** (Settings → Payment methods): **Cards, Apple Pay and Google Pay only.** Turn off Link, Klarna, Cash App Pay, Amazon Pay and bank debits. Checkout otherwise offers them, and the enrollment screen and the terms describe a card. (Apple Pay and Google Pay charge a card.) This Stripe API version has no card-only switch on the Checkout Session, so this setting is what enforces it. Done in the sandbox 2026-12-05; repeat in live mode at launch (step 18).

### Keys (Developers → API keys)

14. **Publishable key** (`pk_test_…`): safe in the browser, as `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`.
15. **Secret key:** create a **restricted key** instead of using the full secret key. Give it only the permissions Claude Code lists in Phase 1. Paste it yourself into `.env.local` and into Vercel's **Preview and Development** environment variables as `STRIPE_SECRET_KEY`. **It never gets the `NEXT_PUBLIC_` prefix, and it never goes in chat or the repo.**

### Webhooks (how Stripe tells Sorrel what happened)

16. **For local dev:** install the Stripe CLI. On Windows, download it from Stripe's docs or run `scoop install stripe`. Then:
    ```
    stripe login
    stripe listen --events "checkout.session.completed,customer.subscription.created,customer.subscription.updated,customer.subscription.deleted,customer.subscription.trial_will_end,invoice.paid,invoice.payment_failed,charge.dispute.created" --forward-to localhost:3000/api/stripe/webhook
    ```
    **`--events` is required** (CLI 1.55, found 2026-12-05): without it the listener forwards nothing. **Keep the quotes around the list.** Unquoted, PowerShell splits it at the commas and the CLI receives one space-joined name. It warns `which isn't a valid event`, then prints `Ready!` and forwards nothing (found 2026-12-06). A Ready line with that WARN above it is not a working listener. Run **one** listener only. Each event arrives twice per listener (once per API version), and the webhook ignores the repeat. If `stripe` reports an expired token, run `stripe login` again and restart the listener: it stops without saying so.

    An event that fired while no listener was connected never reaches the app. Resend it with `stripe events resend evt_…` once one is running. If that doesn't arrive, fire a fresh event instead, for example `stripe subscriptions update sub_… -d "metadata[zz_verify]=1"`. The webhook syncs the whole subscription from `customer.subscription.updated`, linking the customer and queueing `enrolled` the first time it sees it live (migration 87).
    It prints a `whsec_…` signing secret. Paste it into `.env.local` as `STRIPE_WEBHOOK_SECRET`.
17. **For Vercel previews:** Developers → Webhooks → **Add endpoint**, using the preview URL plus `/api/stripe/webhook` and the event list from section 6. Put its signing secret in Vercel's Preview environment.
18. **Live mode, at launch only:**
    - repeat steps 7–13a in live mode, including the payment methods (13a) and pausing off in the portal (9), and check the business description (3) says 31 days;
    - create a live restricted key;
    - add a live webhook endpoint for `https://mysorrel.com/api/stripe/webhook`;
    - put the live keys in Vercel's **Production** environment only.

---

## 3 · The Founding 50 in Stripe

### 3.1 The founding schedule

A Stripe gotcha: a "6 months" coupon starts counting **when it's applied**. If Sorrel attached it at sign-up, the 3 free months would use up half of it. So founding subscriptions use a **subscription schedule** with three phases:

| Phase | Monthly plan | Annual plan |
|---|---|---|
| 1 · Free | 3 months, trial, $0 | 3 months, trial, $0 |
| 2 · Founding discount | 6 monthly payments with `founding_half` | 1 annual payment with `founding_half` |
| 3 · Regular | $6.99 / month from then on | $70 / year from then on |

- **Phase 2 counts payments,** so the discount covers exactly the first 6 paid months (or the first paid year), as the policy says.
- **Only the server attaches the founding coupon,** after checking the user's `founding_members` row. The browser never chooses a coupon.
- **The claim window is 30 days after launch** (decision 2). Founding members who enroll after that get a regular subscription.

### 3.2 Referral months

Rules from `docs/Founding-Gardeners.md` §2.2:
- A **referred customer** is a new Sorrel user who entered a Founding 50 member's invite code at sign-up.
- **The referral qualifies** when the referred customer's subscription has **3 consecutive paid invoices**. Trial and $0 invoices don't count, and neither does a gap from cancelling.
- **Rewards:**
  - first qualifying referral: **2 free months each**;
  - second: **1 free month each**;
  - none after that.
- **Both people must have an active subscription** when it qualifies. If the referred customer cancels or misses a payment before their third paid invoice, the referral never qualifies.
- **Applying free months:**
  - The months are **added to the end of the current period**: the next payment date moves later by N months, and nothing is charged in between.
  - Free months **don't use up founding discount payments**. If the member is still in phase 2, the remaining discounted payments simply start later.
  - Applying a reward must move the next payment date without charging, crediting or prorating anything.
  - Phase 1 of the build reports which Stripe mechanism does that (extending a trial, or inserting a free phase into the schedule), and proves it with Stripe **test clocks**.
- **Each reward is recorded once,** in Sorrel's own table, so a repeated webhook can never grant months twice.
- **What the referred friend sees:** at sign-up, *"Your friend's code gives you free months after your third paid month: 2 if you're their first friend, 1 if you're their second."*

### 3.3 Cancelling and the founding discount

- Cancelling ends the subscription **at the end of the current period**. Until then the person can undo it, and nothing is lost.
- **A founding member cancels in Sorrel, not the portal** (ruled 2026-12-07, section 13). The portal's cancel releases the schedule, and its undo then charges $6.99, so the founding payments would be lost. Settings → Billing has a one-step **Cancel subscription** and **Undo cancel** that edit the schedule. Their portal has cancel turned off and keeps cards and invoices. Everyone else cancels in the portal.
- **The founding discount is forfeited when the subscription actually ends** (`customer.subscription.deleted`). Sorrel records that, and never re-applies a founding coupon to that user.
- Add this clarification to the terms (section 9): *"Canceling takes effect at the end of your current period. If you undo the cancellation before then, nothing is forfeited."*

---

## 4 · The enrollment screen (`/billing/enroll`)

Reached from **Settings → Billing** and from a calm dashboard line once billing is live. **There are no pop-ups.**

### Founding 50 member, monthly selected

> **Claim your Founding 50 subscription**
>
> ( ) **Monthly**: $6.99 / month  (•) **Annual**: $70 / year · save 17%
>
> **What you'll pay**
> - Today: **$0**
> - 3 free months, until **March 5, 2027**
> - Then **$3.50 / month** for your next 6 payments, until **September 2027**
> - Then **$6.99 / month**
>
> We'll email you at least 7 days before your first payment. Cancel any time before **March 5, 2027** in Settings → Billing and you won't be charged.
>
> [ ] I agree that Sorrel will charge my card **$3.50 on March 5, 2027** and then as shown above until I cancel. I've read the [Founding 50 terms](/beta/terms) and [Terms of Service](/terms).
>
> **[ Continue to secure payment ]**   *Card details are handled by Stripe. Sorrel never sees your card number.*

### Rules

- **Every date and amount comes from Stripe's own preview** for that exact subscription, in the user's timezone. Nothing is computed by hand.
- **The checkbox starts unticked,** and the button is disabled until it's ticked.
- **Variants:**
  - **Annual:** "Then **$35** for your first year (charged March 5, 2027), then **$70 / year**."
  - **Regular users:** the same layout with their trial (if any) and regular price.
- **Stripe's checkout page then:**
  - shows its own summary of the trial and the price after it;
  - requires the Terms of Service checkbox (Checkout's terms-consent option);
  - collects the card.
- **After checkout,** a "You're all set" page shows the same schedule and how to cancel.
- **Settings → Billing** shows:
  - the plan;
  - the next payment date and amount;
  - the founding discount payments remaining;
  - any referral months earned;
  - a "Manage billing" button that opens the Stripe customer portal;
  - for a founding member whose schedule is still running, **Cancel subscription** / **Undo cancel** (section 3.3).
- **Before launch,** Settings → Billing shows nothing (the pre-launch promise is gated with the terms, section 13 ruling 4).
- **Never discouraging, and no red for money states.** A failed payment shows in neutral ink with a clear action.

---

## 5 · Emails

| When | Sent by | What it says |
|---|---|---|
| Enrollment complete | Sorrel (Resend) | The full schedule from §4, how to cancel, links to terms |
| **14 days** before the free time ends (the regular 31-day trial, or the founding 3 months) | Sorrel | First charge amount and date, how to cancel |
| 7 days before the free months end | Stripe (trial reminder setting) | Stripe's own reminder; a backup for card network rules |
| Each payment | Stripe | Receipt |
| 14 days before the founding discount ends | Sorrel | "Your founding price ends after your payment on [date]; from [date] it's $6.99 / month." A courtesy; ask the lawyer whether it's required. |
| 30 days before an annual renewal | Stripe (renewal reminder) or Sorrel | Amount, date, how to cancel |
| A payment fails | Stripe, plus an in-app line | Update your card; access continues meanwhile |
| A referral qualifies | Sorrel | "You've both earned 2 free months. Your next payment moves to [date]." |
| Cancellation confirmed | Stripe or Sorrel | When access changes; that their data stays exportable |

The 14-day and 7-day reminders together fall inside the 7–21 day window that covers [Visa's trial rules](https://support.stripe.com/questions/2020-visa-trial-subscription-requirement-changes-faq) and [California's notice rule](https://www.cooley.com/news/insight/2025/2025-06-04-california-automatic-renewal-law-amendments-take-effect-on-july-1-2025). The lawyer should confirm. Sorrel's emails are sent by a daily scheduled job (pg_cron, as the signup alerts already are), never from a page render. Each email is recorded once so it can't repeat.

**An email is sent only while what it says is still true** (ruled 2026-12-06, migration 88). At send time each queued email is re-checked against the rows as they are, by `billing_email_still_true()`. If it no longer holds, the row is marked not sent with the reason and never retried. If it becomes owed again, a fresh row is queued.
- **Cancel email:** still cancelling, on that date.
- **Trial reminder:** still trialing, not cancelling, with the same date, amount and plan.
- **Launch-window reminder:** still in the window, which still ends then.
- **Retention emails:** access is still ended, and the deletion day is still that day.
- **Enrollment email and operator alerts:** always sent. The enrollment email acknowledges what was agreed, and the alerts report events. Ruled 2026-12-06: the enrollment email always sends.
- **Any other kind is never sent until it has a check.** Build B's discount-ending and referral emails get theirs (discount still active; reward still applied) in the same change that adds them.

---

## 6 · How Sorrel learns what happened

- **One endpoint: `/api/stripe/webhook`** (a Next.js route handler on the Node runtime).
  - It verifies Stripe's signature on the raw request body with `STRIPE_WEBHOOK_SECRET`, and rejects anything unsigned.
  - It records each event id in `stripe_events` first. An event already seen is acknowledged and skipped, so Stripe's retries are harmless.
  - It answers quickly and does the work in the same request (the volume is tiny).
  - It writes with the server-only Supabase key, **only in this route**.
- **Events to subscribe to:**
  - `checkout.session.completed`: links the Stripe customer and subscription to the user, who is identified by the checkout session's `client_reference_id`, set on the server, never by email matching.
  - `customer.subscription.created`, `.updated`, `.deleted`: copy status, plan, trial end, current period end, cancel-at-period-end and schedule phase. On `.deleted`, record the founding forfeit.
  - `customer.subscription.trial_will_end`: a cross-check for the reminder job.
  - `invoice.paid`: count consecutive paid invoices for referral qualification and apply rewards.
  - `invoice.payment_failed`: show the in-app line.
  - `invoice.upcoming`: for annual renewal reminders, if Sorrel sends them.
  - `charge.dispute.created`: email Matt, using counts and amounts only.
- **Sorrel's tables** (RLS on; the user can read their own row; only the webhook writes):
  - `billing_customers`: user to Stripe customer id.
  - `subscriptions`: Stripe ids, status, plan (`monthly` / `annual`), trial end, current period end, cancel-at-period-end, founding (yes/no), discount payments remaining, forfeited-at.
  - `referrals`: referrer, referred user, code used, qualified-at, reward months, applied-at (one row per referred user).
  - `stripe_events` and a sent-email log.
- **Never stored:** card numbers, expiry dates or CVCs. The card's brand and last 4 digits are shown by Stripe's portal, not stored by Sorrel.
- **When Stripe and Sorrel disagree,** Stripe wins. A read-only admin check compares them.

---

## 7 · Who can use what, cancelling, and deleting an account

### `hasAccess`: one function, used everywhere

| State | Access |
|---|---|
| Before `BILLING_LIVE_AT` | Full for everyone (beta) |
| Existing account, within 30 days of launch, not subscribed | Full, with a calm line: *"Choose a plan by [date] to keep using Sorrel."* |
| `trialing`, `active` | Full |
| Cancelled but still inside the paid period or trial (`cancel_at_period_end`) | **Full until the period ends**, with: *"Your subscription ends on [date]. You can undo this until then."* |
| `past_due` (retries in progress) | Full, with a calm "Update your card" line |
| Ended (`canceled`, `unpaid`), or never subscribed after the launch window | **No app access.** Every app page goes to the "Your subscription has ended" page |

**"Your subscription has ended" page** (`/billing/ended`). It's the only page an ended account can reach:

> **Your Sorrel subscription has ended.**
> Everything you added is still here, kept until [end date + 12 months]. We'll email you before then.
>
> **[ Choose a plan ]**   [ Download my data ]   [ Delete my account ]

- **Download my data** uses the existing export, so it stays reachable. People must always be able to take their own records.
- **Delete my account** uses the existing deletion.
- **Blocking happens on the server:**
  - middleware sends ended accounts to `/billing/ended`;
  - server actions and RPCs refuse writes and reads of app data for them;
  - only the export and delete paths stay open.

### Cancelling (in the Stripe portal)

- **Cancelling takes effect at the end of the current period.** That's the end of the paid month or year, or the end of the free trial if they're still in it. No refund, and **nothing is charged again.**
- **Until that date** the person has full access and can undo the cancellation. Founding discounts are only forfeited when the subscription actually ends.

### Deleting an account (Settings → Account), a separate action

**Account deletion stays.** Stripe doesn't change the reasons for it:
- the privacy policy promises it;
- it's how someone removes their financial records from Sorrel;
- app stores require it if Sorrel ever becomes a phone app;
- it's what makes "your data is yours" true.

What Stripe changes is only that **payment records live on at Stripe** (and in Sorrel only where tax law requires). The policy says so.

The flow:
1. **No subscription, or one already ended:** deletion works exactly as today.
2. **Active subscription:** the confirmation explains the choice:
   > *"You've paid through March 5. Deleting your account now ends your access immediately, with no refund. To keep using Sorrel until March 5, cancel your subscription instead and delete your account later."*
   > [ Cancel subscription instead ]  [ Delete my account now ]
3. **Deleting with an active subscription** cancels it in Stripe **immediately** first, so there are no future charges and no refund. Then the existing deletion runs. If the Stripe cancel fails, **deletion stops** and says so. A deleted person must never be charged again.
4. **Any open or failed invoices are voided** at the same time, so Stripe's retries stop. A deleted person is never chased for a payment.
5. **Data goes immediately,** through the existing deletion. The 12-month keep only applies to subscriptions that end without the person deleting their account.
6. **Founding 50 place and referrals:**
   - The place is **gone for good**, and it's never reissued.
   - Any referral rewards not yet applied are dropped.
   - If the deleted person was a referred friend who hadn't reached their third paid month, that referral never qualifies.
7. **Coming back later** means a brand-new account at regular prices, with no founding offer.
   - **Decision for Matt:** whether a returning person gets another free trial. I'd recommend **one free trial per person**. At checkout, Sorrel asks Stripe whether a customer with that email has had a trial before, using Stripe's records, so Sorrel stores nothing after deletion. If they have, they subscribe without a trial.

---

## 8 · Failed payments and cancelling

- **Retries:** Stripe's Smart Retries for 2 weeks, while access stays full and the in-app line reads:

  > *"Your card didn't go through. [Update card] and Sorrel will try again."*

  Neutral ink, no red.
- **If all retries fail,** the subscription is cancelled, and the account goes to the "Your subscription has ended" page, where export and deletion are still available. The founding discount is forfeited, as for any cancellation.
- **Cancelling** happens in the Stripe portal (a founding member: in Settings → Billing, section 3.3), in as few steps as it took to subscribe, at the end of the period. Settings → Billing then shows:

  > *"Your subscription ends on [date]. You can undo this until then."*

---

## 9 · Privacy policy and terms changes

### Privacy policy (add, adjust to your style)

- **Payments:** "Payments are handled by Stripe. When you subscribe, you enter your card details on Stripe's secure page; Sorrel never sees or stores your card number. Stripe's privacy policy applies to the details you give them."
- **What Sorrel keeps:**
  - "your Stripe customer and subscription IDs";
  - "your plan, its status and key dates";
  - "whether you're in the Founding 50 and any referral rewards";
  - "a record of billing emails we've sent you".
- **Processors:** add Stripe to the list with Resend, Vercel and Supabase.
- **Deletion and retention:** "If you delete your account, we cancel any subscription immediately (with no refund for time already paid) and delete your Sorrel data. **Payment records** (invoices and transactions) are kept by Stripe, and by us where tax or accounting law requires, for as long as that law requires. If your subscription ends and you don't renew, you can still download or delete your data; we keep it for 12 months after your subscription ends, and email you 30 days and 7 days before deleting it."
- **Notice:** this changes how information is handled, so **email every user before it takes effect,** as the policy promises. The launch announcement email can carry it.

### The launch email, and the promise to existing accounts (ruled 2026-12-07)

The launch email says, word for word:

> *"When Sorrel launches, your account and everything in it stay exactly as they are. Choose a plan within 30 days to keep using it. If you don't, we'll keep your data for 12 months so it's here if you come back."*

The terms carry the same sentence (added to docs/legal/privacy-and-terms.md, the master copy, under "Sorrel is in beta", 2026-12-07). Its 12-month line is a deletion-behaviour change. **Gated on `BILLING_LIVE_AT` (ruled 2026-12-08):** `/terms` and `/privacy` show docs/legal/privacy-and-terms-before-billing.md, main's text before Build B word for word, until `billing_launch.live_at`, and the master copy from then (`termsOfService()` / `privacyPolicy()`, lib/legalDocuments.ts). The privacy and subscription sections land in the master copy too, after the lawyer. Testers are emailed before `live_at` is set on production, with the launch notice.

### Terms of Service (new sections)

- subscriptions, prices and automatic renewal;
- free trials (31 days for regular users, 3 months for the Founding 50) and when the first charge happens;
- how to cancel and when it takes effect;
- refunds: none for partial periods; cancelling keeps access until the end of the paid period or trial;
- what happens when a subscription ends: no app access, but export and deletion stay available, and data is kept for 12 months (with emails 30 and 7 days before deletion);
- the 30-day launch window for existing accounts, with the promise above, word for word;
- failed payments and access;
- price changes (at least 30 days' notice by email);
- chargebacks;
- taxes;
- that the Founding 50 terms add to these terms for members.

A subscription lawyer should review all of section 9 together with §§4, 5 and 8.

---

## 10 · The build

Three steps, each on its own branch. Billing stays switched off on production until launch.

### Prompt 1 · Phase 1, report only (Opus)

```
Read docs/Payments.md in full, and docs/Founding-Gardeners.md. Build
nothing. We'll use Stripe Checkout (subscription mode), Stripe Billing,
subscription schedules and the customer portal, in test mode against
sorrel-dev.

Report:
  1. Auth and profiles: where user ids, emails and timezones live; the
     account-deletion flow (file and line), how to make it cancel a
     Stripe subscription immediately first and stop if that fails.
  2. Email: how Resend is called today (signup alerts via pg_cron +
     pg_net), and whether billing emails should use the same path or a
     server action / route. Recommend one.
  3. Webhook hosting: a Next.js route handler on Vercel's Node runtime,
     reading the raw body for signature checks. Confirm the version and
     anything in next.config or middleware that would interfere (auth
     redirects, body parsing).
  4. The founding_members and invite-code tables from migration 84, and
     how a post-launch signup would record "referred by code X"
     (signup form and handle_new_user).
  5. The proposed tables (billing_customers, subscriptions, referrals,
     stripe_events, billing_email_log): columns, RLS, the 57/73 grant
     blocks, migration number. Writes only by the webhook using the
     server-only key; confirm where that key is used today.
  6. The Stripe mechanics, with references to Stripe's docs: (a) the
     3-phase founding schedule (trial, 6 iterations with a repeating
     coupon or 1 with a once coupon, then regular); (b) how to add N
     free months to the END of the current period without charging,
     crediting or prorating, and without consuming phase-2 payments,
     both inside a schedule and on a plain subscription; (c) how to
     preview exact amounts and dates for the enrollment screen; (d) how
     to test all of it with test clocks.
  7. The restricted-key permissions needed, so I can create the key.
  8. Where BILLING_LIVE_AT and hasAccess() would be read; every path an
     ended account must be blocked from (middleware, server actions,
     RPCs, API routes) and how export and deletion stay reachable; the
     existing export (what it includes).
  9. The npm package (stripe) version: pinned, at least two weeks old,
     npm audit clean.
Report, then stop.
```

### Prompt 2 · Build A, core billing (Opus), after Phase 1 and Matt's setup steps 1–17

```
Build docs/Payments.md sections 4-8 for REGULAR subscriptions (no
founding schedule or referrals yet), per my Phase 1 rulings. New branch.
Test mode only; BILLING_LIVE_AT gates everything on production.
  - Migration: the billing tables, RLS, grants.
  - /api/stripe/webhook: signature check, event-id idempotency, the
    section 6 events, writes only here with the server-only key.
  - Checkout (subscription mode, client_reference_id = user id set on
    the server, terms consent required, 31-day trial for regular users, card required).
  - /billing/enroll with Stripe's preview figures, an unticked consent
    checkbox, the copy from section 4; the "You're all set" page;
    Settings -> Billing with a portal button.
  - hasAccess() per section 7: the 30-day launch window for existing
    accounts; full access through the end of a cancelled period; ended
    accounts reach ONLY /billing/ended (resubscribe, export, delete),
    enforced in middleware AND in every server action and RPC, not
    just the UI.
  - Account deletion is separate from cancelling: the section 7
    confirmation; with an active subscription, cancel in Stripe
    immediately first and void open invoices; if that fails, deletion
    stops. Founding place never reissued; pending referral rewards
    dropped.
  - Lapsed-data retention: a daily pg_cron job deletes an ended
    account's data 12 months after its subscription ended, through the
    SAME path as user-initiated deletion; emails at 30 and 7 days before
    (recorded once each); resubscribing before then cancels it.
  - Emails from section 5 that Sorrel sends, recorded once each.
VERIFY with Stripe test clocks and the CLI (stripe listen): subscribe,
trial ending, first charge, a failed card (4000 0000 0000 0341) through
retries to the ended page, cancel at period end (full access until
the date, then ended) and undo, a cancel during the trial (never
charged), the 30-day launch window for an existing account, an ended
account blocked server-side from every app path except export and
delete, deletion with an active subscription (Stripe cancel first;
failure stops deletion), a duplicate webhook (no double effect),
an unsigned webhook (rejected), and the 12-month job with a test clock
or a backdated end (emails at 30 and 7 days, deletion on the day, no
deletion after resubscribing). RLS isolation for every new table. tsc, eslint, full npm
test. No secrets in the repo; list every new env var and confirm
STRIPE_SECRET_KEY is server-only. Tester note. Commit, stop, don't push.
```

### Prompt 3 · Build B, Founding 50 and referrals (Opus), after Build A passes

```
Build docs/Payments.md section 3 on a new branch off main (Build A
merged).
  - Founding enrollment: verify founding_members on the server, then
    create the 3-phase subscription schedule (monthly: 6 payments with
    founding_half; annual: 1 payment with founding_half). The
    coupon is never chosen by the client. Claim window: 30 days after
    BILLING_LIVE_AT.
  - Forfeit on customer.subscription.deleted; never re-apply.
  - Referrals: the "referred by" code at post-launch signup; qualify on
    the 3rd consecutive paid invoice; 2 months each for the first, 1 for
    the second, none after; both must be active; applied by the Phase 1
    mechanism; recorded once.
  - Settings -> Billing shows founding payments left and referral months.
  - The referral and discount-ending emails.
VERIFY with test clocks: founding monthly end to end (3 free, 6 at
50%, then $6.99), founding annual (3 free, $35, then $70), a referral
reward landing mid-discount (discount payments not consumed, next
date moves), a referred customer cancelling after 2 paid invoices (no
reward), a third referral (no reward), a duplicate invoice.paid (no
double reward), a cancel and resubscribe (no founding price). tsc,
eslint, full npm test, RLS isolation. Tester note. Commit, stop, don't
push.
```

## 11 · Phase 1 rulings (2026-12-03)

These override earlier sections where they differ.

1. **Supabase secret key:** a narrow exception to CLAUDE.md's "never use the service role key in application code".
   - It's used **only** in `app/api/stripe/webhook/route.ts`.
   - It can only **execute** SECURITY DEFINER `billing_*` functions. It has **no table write grants.**
   - The environment variable is server-only, with no `NEXT_PUBLIC_` prefix.
   - CLAUDE.md is edited to state exactly this exception and nothing wider.
2. **The old `subscriptions` table is dropped and recreated** as Phase 1 proposed.
   - First run a read-only row count on dev and production. If either has rows, STOP.
   - `profiles.subscription_plan` and `profiles.subscription_status` are retired, along with `getPlan()` and `getStripeSubscription()`.
   - CLAUDE.md's backend contract is updated. Stripe is the one source of truth.
3. **Ended accounts:**
   - **Writes are blocked in the database:** `has_access()` is added to insert, update and delete RLS policies, and a check is added in every writing definer RPC.
   - **Reads of their own rows stay allowed** at the database level, because they're the same data the export gives them.
   - The app itself is blocked by the proxy, which sends ended accounts to `/billing/ended`.
   - The check never goes in the `apply_user_timezone` hook.
4. **Founding enrollment uses setup-mode Checkout.** It collects the card, then the server creates the 3-phase schedule. There's **one forever 50% coupon** (`founding_half`), applied to phase 2 only: `iterations` 6 for monthly, 1 for annual.
   - Regular users go through subscription-mode Checkout with a 31-day trial.
   - **Sorrel records the consent on its side:** the time, the version of the wording, and the amounts and dates shown. That record is evidence if a charge is ever disputed.
   - If setup-mode Checkout doesn't support the terms checkbox, Sorrel's own unticked checkbox is the consent.
5. **Later dates on the enrollment screen may be calculated** from the first-charge date in Stripe's preview (e.g. "until September 2027").
   - The "You're all set" page and the confirmation email use the **actual** phase dates from the created schedule.
   - A test-clock test checks that the calculated dates match the real ones, including a first charge on the 29th, 30th or 31st.
6. **The referrer must be a Founding 50 member at signup.** Any other code is ignored without comment. Both people must still have an active subscription when the referral qualifies.
7. **The export becomes complete:** a ZIP with one CSV per table. That covers transactions, accounts and balance anchors, categories, budgets, goals and contributions, recurring schedules, and settings. Use `fflate`, pinned exactly. This goes on its own branch before Build A.
8. **One free trial per person** (my recommendation; Matt can overrule it).
   - At checkout, search Stripe customers by email. If any of them ever had a trial, there's no trial this time.
   - Stripe customers are never deleted, so this works after an account is deleted, with Sorrel storing nothing.
9. **Approved as proposed:**
   - the billing email queue through pg_cron and Resend, with one sender and each email recorded once;
   - the webhook excluded from the proxy matcher;
   - `delete_user_data(p_uid)` as an internal function, with `delete_own_account()` as a wrapper and the 12-month job calling it directly;
   - the deletion step order (Stripe cancel, then void open invoices, then the database deletion), including the two edge cases;
   - webhooks for missing users answered with 200;
   - out-of-order protection via `last_event_created`;
   - one live subscription per user;
   - `stripe` installed at **23.2.0, exact**.
10. **First, a security branch:** update `next` (critical advisory GHSA-h694-7cp9-m8p3), `sharp` and `source-map-js` until `npm audit` is clean. It ships to production on its own, ahead of everything else.
11. **Privacy:** Stripe becomes a processor, and Resend now sends billing emails. The tester email goes out before either ships, and it can be combined with the launch notice.

### Branch order

1. Security updates. These are live-site fixes, so do them now.
2. The full export.
3. Build A.
4. Build B.

### At launch (Matt)

1. Lawyer review done, and the terms and privacy changes merged.
2. Email to all users about the policy change, sent before `BILLING_LIVE_AT`.
3. Stripe live mode set up (section 2, step 18), with live keys in Vercel Production.
4. Run one real $6.99 subscription on your own card, then refund it from the Stripe dashboard.
5. `BILLING_LIVE_AT` reached. Watch the Stripe dashboard and your email for the first week.

## 12 · Trial or pay now (2026-12-06)

Regular users choose how to start. Founding 50 members are unaffected: their 3 free months are part of the offer.

**Account first, then the choice.** Creating a Sorrel account stays a separate step, because Stripe needs an account to attach the subscription to. Straight after signing up, or whenever they open `/billing/enroll`, the person sees two clear options:

> **How would you like to start?**
>
> (•) **Try it free for 31 days**: $0 today. Then $6.99/month (or $70/year) from [date]. Card needed; cancel any time before [date] and you won't be charged.
>
> ( ) **Subscribe now**: $6.99 today (or $70 today), then monthly (or yearly). No free trial.

- **The free trial is selected by default.** Both options use the same plan picker (monthly or annual) and the same unticked consent checkbox. The consent wording, the "What you'll pay" figures (from Stripe's preview) and Checkout's own button ("Start trial" or "Subscribe") all match the option chosen.
- **Someone who has already used their free trial** (one trial per person) sees only **Subscribe now**, with a line saying why: *"You've already had a free trial, so your subscription starts today."*
- **Choosing "Subscribe now" uses up the free trial too.** It ends eligibility, so nobody can cancel and come back later for a trial.
- **The marketing site** can link straight to either choice (for example `?start=trial` or `?start=now`). After signing up, the person lands on the enrollment screen with that option preselected. They still confirm it there.
- **Before launch** (`BILLING_LIVE_AT` not reached), nobody sees the enrollment prompt. The beta works exactly as it does now. On dev, the prompt appears straight after signup only because `live_at` is set for testing.
- **Emails:** "Subscribe now" skips the trial reminders. The confirmation email and Stripe's receipt for the first payment still go out.

### As built (branch `billing-trial-or-pay-now`, 2026-12-06)

- **No migration.** The `enrolled` email already has its no-trial form (from the period end), and the trial reminders (Sorrel's own and Stripe's 7-day one) only follow a trialing subscription. The chosen start is recorded in `billing_consents.shown` (`start`), next to `trial_days`.
- **Eligibility** (`trialEligible()`, `lib/stripe.ts`): any Stripe subscription ever held under the email ends it, with a trial or without one. The only exception is `incomplete_expired`, a subscription whose first payment never went through. Before this branch only a subscription that had a trial counted.
- **Figures:** one Stripe preview per plan, charged now; the trial's figures are that preview with the first charge `TRIAL_DAYS` (31) days later (`withStart()`, `lib/billing.ts`). The server checks the start again. A trial asked for after the trial was used is refused with the "already had a free trial" line.
- **`?start=`**: the confirmation email always links to `/dashboard`, so `/signup?start=` is carried in the cookie `sorrel_billing_start` (7 days, httpOnly, `lib/billingStart.ts`). The signup action sets it only once the account exists. Checkout clears it when it opens. `/billing/enroll?start=` takes precedence over the cookie. The privacy policy's cookie paragraph lists it. If the email is opened on another device, the trial is selected, which is the default.
- **Checkout's button** says "Start trial" or "Subscribe" by itself, depending on whether the session has a trial.

### The trial is 31 days (2026-12-08)

Was 14. Same branch, after Build B merged. Founding 50 unchanged (3 free months).

- **One number:** `TRIAL_DAYS` (`lib/billing.ts`). The enrollment screen's label, "What you'll pay", consent wording and option summary, Stripe's preview date (`previewPlan()`), and Checkout's `trial_period_days` (`checkoutTrial()`) all read it. "You're all set" and the `enrolled` email show the trial end Stripe actually set, so they carry no figure of their own. The consent wording's text is unchanged apart from its date, so `CONSENT_WORDING_VERSION` stays.
- **Reminders:** Sorrel's email 14 days before the first charge, Stripe's 7 days before. **No migration:** `billing_daily_run()` (migration 90) already sends Sorrel's reminder for any free period over 15 days. The 14-day trial was too short to get it; the 31-day trial gets it on day 17. **The comments in migrations 85 and 90 predate the 31-day trial.** Both say "A regular 14-day trial is covered by the enrollment email and Stripe's 7-day reminder". That's no longer true: regular users now get Sorrel's day-17 reminder as well as Stripe's day-24 one (approved 2026-12-08). The comments are left as written, because applied migrations aren't edited; this note supersedes them. `lib/billing.test.ts` reads the threshold from the latest migration that defines the job, and checks the trial is longer than it.
- **Agreement check** (`lib/billing.test.ts`): for sign-ups on the 28th–31st, from December 2026 to August 2027 and in February 2028 (leap year), in UTC and America/Chicago, the screen's date, Checkout's days and Stripe's `trial_end` (Checkout finished 10 minutes later) are the same calendar day, 31 days on. A trial counts days, never "a month". Finishing Checkout after midnight makes the first charge one day later than the screen said, never earlier.
- **Known edge, unchanged:** a trial is 31 × 24 hours, so a sign-up in the last hour before a spring-forward night (or the first hour after a fall-back) lands its first charge on the 32nd (or 30th) calendar day. The screen names that same day, because it formats the same instant.
- **Stripe sandbox:** Matt changed the business description to "31 days" (2026-12-08). Live mode needs the same at launch (section 2, steps 3 and 18).
- **Verified on sorrel-dev (2026-12-08).** Trial path: the enrollment screen, Stripe Checkout ("31 days free"), "You're all set" and Settings → Billing all named January 8, 2027; the subscription row's trial was 31.000 days. Subscribe now path: $6.99 today on every screen and in Checkout, with no trial; status `active`, no trial end, one paid invoice of 6.99. billing-test.sql: 76 rows, 0 false, ALL PASS. billing-build-b-test.sql: 94 rows, 0 false, ALL PASS.
- **Terms:** the subscription sections aren't written yet (section 9, after the lawyer); their list now says 31 days. Testers were told "14 free days" on 2026-12-06; the correction is drafted in `docs/tester-notes/2026-12-08-trial-31-days.md`.

## 13 · Build B: the Founding 50 and referrals (2026-12-07)

Branch `billing-build-b`, migration 90 (`20261207000090_90_founding_and_referrals.sql`). These override earlier sections where they differ.

### Rulings (Matt, 2026-12-07)

1. **Founding cancel is Sorrel's own** (section 3.3). Founding members get a portal configuration with cancel turned off (`foundingPortalConfiguration()`, metadata `sorrel=founding-no-cancel`, made on first use). Settings → Billing has one-step **Cancel subscription** and **Undo cancel**, always visible while the schedule runs, never harder than signing up. Cancel ends the schedule with the current period (`end_behavior: cancel`) and keeps the phases still to come in the schedule's metadata; Undo restores them exactly, so nothing is forfeited. Both answer with Stripe's own date and figure. The portal stays for cards and invoices; everyone else keeps the portal's cancel.
2. **Referral months:** a plain subscription's `trial_end` moves to the end of the current period plus N months, proration none. A founding subscription still on its schedule gets a free phase inserted at the end of the current period, with what was still to come unchanged after it.
3. **Existing users are safe** (checks below, each proved before anything goes to production).
4. **The pre-launch promise** (`PRE_LAUNCH_PROMISE`, section 9) goes in the launch email and the master terms. Settings → Billing was to show it before launch; **gated with the terms instead (ruled 2026-12-08):** before `live_at` there is no billing section, so its 12-month line reaches testers first in the launch email. The dashboard has no beta billing line.
5. **The same 12-month rule for everyone:** from the launch window's end for an account from before launch, from access ending for anyone else (from signup for someone who never subscribed). Beta accounts carry through Go Live untouched.

### As built

- **The schedule:** phases use `duration: {interval: month, interval_count}`. The prompt's "6 payments" is 6 months on monthly and 12 on annual, with `founding_half` on phase 2. Phase 3 is one regular period, then `end_behavior: release`. Each phase carries `metadata.sorrel_phase` (`free`, `founding`, `regular`, `reward`), so Sorrel reads its own phases back.
- **Founding enrollment** (`startFoundingCheckoutAction`): the offer is checked on the server (`billing_founding_offer()`, through `billing_status()`), the consent wording is compared and recorded (`2026-12-07.founding.1`), then a setup-mode Checkout runs with Stripe's terms checkbox. The browser sends only the plan.
- **The webhook** (`checkout.session.completed`, mode setup, `metadata.purpose=founding`) checks the offer again at the moment the person agreed (`billing_founding_begin`, once per user ever). It sets the collected card as the default and creates the schedule (idempotency key `sorrel-founding-<session>`), then records it (`billing_founding_claimed`). If anything fails, the claim is given back (`billing_founding_abandon`) and Stripe retries. A refused claim creates nothing and charges nothing; the welcome page says so.
- **Every subscription event** also records the schedule, the next payment past any free months (Stripe's preview figure when it's a founding payment) and the discount's dates (`billing_subscription_details`). A founding subscription's enrollment email is queued there, with those figures. Sorrel's own cancel and undo stamp the subscription's metadata, so Stripe sends `customer.subscription.updated` and the copy follows.
- **Forfeit:** a founding subscription that ends records `forfeited_at` on itself and the claim. The claim exists for ever, so the founding offer never comes back (`claimed`).
- **invoice.paid** records each invoice once (`billing_invoices`); founding payments left are counted from it. On a referred friend's third paid invoice (amount > 0), the referral is decided under a per-referrer lock: qualified with rank 1 (2 months each), rank 2 (1 month each) or rank 3+ (none), or disqualified. The rewards are added in Stripe (`applyFreeMonths()`, idempotent through a marker on the Stripe object) and recorded once (`billing_reward_applied`), with Stripe's own next payment date.
- **The friend's code at signup:** an optional field, shown only once billing is live (`billing_live()`), with the section 3.2 hint. `handle_new_user()` keeps it only when it is a Founding 50 member's code; anything else is ignored without comment.
- **Emails:** the founding enrollment and trial-ending variants, `discount_ending` (14 days before the first regular payment) and `referral_reward`. Each is re-checked at send time (migration 88's rule).
- **Not exported:** `founding_claims`, `billing_invoices`, `referrals`, `referral_rewards` are billing records, like 85's (lib/dataExport.test.ts names them).

### Found while building

- **The portal's cancel releases a founding schedule,** and its Reactivate then charges $6.99. Proved on a test clock, 2026-12-07; the reason for ruling 1.
- **Stripe refuses `cancel_at_period_end` on a schedule-managed subscription** ("update the schedule instead"), so the cancel edits the schedule.
- **The default portal configuration offered "Pause plan".** A paused subscription isn't `trialing`/`active`/`past_due`, so pausing would lock the person out of Sorrel. Turned off in the sandbox by Matt 2026-12-08; live mode is step 18 (section 2, step 9). The founding configuration has it off.
- **`/beta/terms` doesn't exist.** The founding consent links "Founding 50 terms" to it (section 4). It waits on the brackets and legal review (queue). **Launch blocker:** no founding enrollment before it's published.
- **A cancelled founding schedule showed "$6.99 on" its end date** in the first test-clock run (the period end falls past the last phase). Fixed in `subscriptionDetails()` and re-checked on a clock.

### Verification

**Stripe, on test clocks, through `lib/stripe.ts` itself (2026-12-07). All passed:**

| Run | Result |
|---|---|
| Founding monthly, started January 31 | $0, then $3.49 on Apr 30, May 30, Jun 30, Jul 30, Aug 30, Sep 30, then $6.99 from Oct 30 (and Feb 29, 2028). Stripe's phase dates equal Sorrel's calculated ones (ruling 5's 29th-31st check). Schedule released after phase 3. |
| Founding annual | $0, then $35.00 on Mar 7 2027, then $70.00 on Mar 7 2028 and 2029. Dates match. |
| Reward mid-discount (2 months after 3 founding payments) | Next payment moved Jun 7 → Aug 7; a $0 transition invoice; then 3 more at $3.49 (6 in all), then $6.99. Applied twice with one reward id: once. |
| Plain subscription reward (1 month) | Feb 7 skipped, next $6.99 on Mar 7; a $0 transition invoice; applied twice: once. |
| Cancel, undo | While cancelled: ends May 7, no next payment. After undo: the 4 founding payments left are back, next $3.49 on May 7, and May 7 charged $3.49. |
| Cancel and let it end | Ended Jun 7; nothing charged after. |
| Cancel during the free months | Ended Mar 7; never charged. |

**Database, on sorrel-dev after Matt pushed 90 (2026-12-08):** billing-build-b-test.sql 94 rows, 0 false, ALL PASS; billing-test.sql 76 rows, 0 false, ALL PASS; rls-isolation-test.sql 996 rows, 0 false, ALL PASS; existing-users-safe-test.sql 21 rows, 0 false, ALL PASS; `npm run types:dev` regenerated the types: the generator's order plus two corrections to the hand-written ones (`referral_rewards.id` never on insert, a `stripe_schedule_id` optional), committed as generated (`1a3c104`). **`docs/billing-build-b-test.sql` covers:** the offer, the claim, founding payments and duplicate invoices, forfeit and a cancel-and-resubscribe (no founding price), the friend's code, the referral ranks (a third gets nothing), cancel after 2 paid, a failed payment, a referrer without a subscription, rewards recorded once, `billing_status()`, RLS, emails. **Matt runs it after pushing 90 to sorrel-dev**; it counts as passed only on its SUMMARY row.

**Matt, in order, on sorrel-dev:**

1. `npx supabase db push --remote=tztbebdzlezlhvsbylsf --dry-run`, then without `--dry-run`. Check the Target line says sorrel-dev and that 90 is the only migration.
2. `npm run types:dev`. The diff should match the hand-written types on this branch.
3. `docs/billing-build-b-test.sql`, `docs/billing-test.sql` (76), `docs/rls-isolation-test.sql`, `docs/existing-users-safe-test.sql` (21). Each needs ALL PASS.
4. `docs/existing-users-snapshot.sql --read-only`. Compare it with the baseline below.
5. One founding enrollment in the browser, end to end through Checkout and the webhook (`stripe listen`). **Passed on sorrel-dev 2026-12-08** (a real-time customer, not a test clock; the clock runs above cover the later phases). A ZZ account made a Founding 50 member (place 1); `/billing/enroll` showed $0 today, 3 free months until March 8, 2027, $3.49 for 6 payments until September 2027, then $6.99; Matt typed 4242 in setup-mode Checkout. The webhook (all 200): `checkout.session.completed` = linked, founding new; `customer.subscription.created` = synced. Dev: one claim (monthly, 6 discount payments, not forfeited), one consent, the subscription trialing and founding, trial ending March 8 in New York, the enrollment email queued. Stripe: schedule free (trial) Dec 8 to Mar 8, founding (`founding_half`) Mar 8 to Sep 8, regular from Sep 8, end behaviour release. The welcome page showed the same dates.

### Existing users are safe

| # | Check | How | Status |
|---|---|---|---|
| 1 | With `live_at` unset (production's state), every account has full access: no app redirect, every RLS write and definer RPC allowed | `docs/existing-users-safe-test.sql` sections 1-2. It sets `live_at` null inside its transaction, then for the 3 oldest accounts runs `has_access()`, `billing_status()`, an RLS insert, update and delete, and a definer write. `hasAccess()` (the redirect) reads `billing_status().state`, which is pinned by lib/billing.test.ts | **Passed on sorrel-dev 2026-12-08:** existing-users-safe-test.sql 21 rows, 0 false, ALL PASS. (The first run, 3 false, was a test bug: its transaction had no category) |
| 2 | Before 85 on production: rows in the old `subscriptions` table and non-default `profiles.subscription_plan` / `subscription_status` | **85 was already on production** (2026-12-06). Checked instead in the dumps on 2026-12-08, counts only: November 10 (10 profiles) and November 28, the latest before 85 (12 profiles). Both have 0 subscription rows and every profile at `Free` / `Active` | **Passed** for the 12 accounts in the dumps; the 2 created after November 28 can't be checked (findings) |
| 3 | `founding_members`, `founding_places`, invite codes and survey answers untouched by 85-90 and Build B | `docs/existing-users-snapshot.sql`: counts and md5s, before and after | **Passed 2026-12-08:** after 90, identical to the baseline below |
| 4 | The 12-month job selects nobody while `live_at` is unset; a never-subscribed pre-launch account only from the window's end plus 12 months | `docs/existing-users-safe-test.sql` sections 3-4 | **Passed** (same run as 1) |
| 5 | Beta accounts carry through Go Live: snapshot 3 accounts, run every billing migration and set `live_at`, compare; again after the window closes (ended, data all there, export complete) and after resubscribing (full access, all as before) | Snapshot before/after each step | **Passed on sorrel-dev 2026-12-08.** Dev already had 85-89 and `live_at`, so the baseline below is from before 90. After 90: all 75 rows the same. **Window closed** (`live_at` moved back 31 days): accounts 1 and 2 ended, deletion day 12 months after the window, every row and checksum the same. **Resubscribed** (account 2, through the Stripe sandbox and the real webhook via `stripe listen`, because dev's email cap blocked the sign-in reset; Checkout itself was verified in Build A and section 12): subscribed, active $6.99, and only billing rows added (customer, subscription, invoice, its enrollment email); every data row and checksum the same |

**Baseline, sorrel-dev before 90 (2026-12-07, read-only).** 8 accounts (8 profiles). `founding_members` 0 rows. `founding_places` 1 row (md5 `560a6781…`). 8 invite codes (md5 `6f1d6bf9…`). `beta_survey_responses` 0. The three oldest accounts:

- account 1: 20 transactions (md5 `9434a837…`), 3 accounts, 3 goals, 7 contributions, 3 schedules;
- account 2: 42 transactions (md5 `de1617d8…`), 7 accounts, 4 budgets, 5 goals, 5 contributions, 10 schedules;
- account 3: 0 transactions, 1 subscription.
