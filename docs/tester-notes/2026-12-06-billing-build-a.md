Sent:      2026-12-06
Migration: 85
Merge:     4049cce (fast-forward of billing-build-a; no merge commit)
Deployed:  2026-12-06

---

**Draft. TO GO OUT BEFORE DEPLOY (docs/Payments.md ruling 11: "The tester
email goes out before either ships").** It is the privacy-policy notice
for three of CLAUDE.md's triggers at once: a new processor (Stripe), a
new use of one (Resend sends billing emails), and a change to deletion
(an account that ends and isn't renewed is deleted after 12 months;
deleting an account cancels its subscription first). The policy and
terms text (Payments.md section 9) is not in this branch -- it waits for
the lawyer's review -- so the dates and wording below are placeholders
until it lands; the email and the policy's "Last updated" go together.
It can be combined with the launch announcement (ruling 11).

No number moves: safe to spend, balances and estimates are untouched. No
new cookie or on-device key. Until billing_launch.live_at is set on
production, nothing reaches Stripe and no billing email is sent -- every
tester stays in the free beta exactly as today.

Matt sends it, first, to current testers; never Claude. Named by its
draft date until it's sent; rename to the date it goes out (README).

---

Sorrel is getting ready to leave the beta, and here's how paying for it will work, before any of it starts.

**What it costs.** $6.99 a month, or $70 a year. New accounts start with 14 free days, and you choose when to subscribe.

**You've got time.** When subscriptions open, your account keeps working exactly as it does now for 30 days. Sorrel will remind you 14 days and 3 days before that window closes. Nothing is charged unless you choose a plan.

**Who handles your card.** Payments go through Stripe. You enter your card on Stripe's own page; Sorrel never sees or stores your card number. Sorrel keeps your Stripe customer and subscription IDs, your plan, its status and key dates, and a record of the billing emails we send you. Billing emails come from Resend, the same service that already sends Sorrel's sign-in emails.

**Cancelling.** You can cancel any time from Settings → Billing. You keep full access until the end of the period you've paid for (or the end of your free trial, and then you're never charged).

**If your subscription ends.** You can still sign in to download all your data or delete your account. We keep your data for 12 months after a subscription ends, and email you 30 days and 7 days before deleting it. Subscribing again before then keeps everything.

**Deleting your account.** Deleting your account cancels any subscription first, so you're never charged again, then removes your data. Stripe keeps its own payment records, as the law requires.

The privacy policy and terms are updated to say all of this on [date]. Reply to this email with any questions.
