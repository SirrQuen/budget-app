Sent:      not yet
Migration: 90
Merge:     8b6dda4 (squashed from billing-build-b, 2026-12-08)
Deployed:  2026-12-08 (mysorrel.com; live_at null, so /terms still shows December 5, 2026)

---

**Draft. TO GO OUT BEFORE BILLING_LIVE_AT** (ruled 2026-12-08; not
before deploy). It is the privacy notice CLAUDE.md requires for a change
to deletion behaviour. Matt combines it with the launch notice. The
master terms (docs/legal/privacy-and-terms.md, "Sorrel is in beta",
Last updated December 7, 2026) say what launch means for an existing
account, including that its data is kept for 12 months if no plan is
chosen. `/terms` and `/privacy` show that wording only from
`billing_launch.live_at`; until then they show the text in force before
Build B (docs/legal/privacy-and-terms-before-billing.md). So Build B can
deploy without this email. Build A's note (2026-12-06) covered 12 months after a
subscription *ends*. This covers an account that never subscribes.

No number moves: safe to spend, balances and estimates are untouched.
Production stays in the beta (live_at null), so no Founding 50 offer,
friend's-code field, charge or billing email appears until launch. No
new cookie or on-device key.

Matt sends it, first, to current testers; never Claude. Named by its
draft date until it's sent; rename to the date it goes out (README).

---

One promise about launch, written into Sorrel's terms from launch day:

**When Sorrel launches, your account and everything in it stay exactly as they are. Choose a plan within 30 days to keep using it. If you don't, we'll keep your data for 12 months so it's here if you come back.**

If you're one of the Founding 50, your offer is ready for launch day too: 3 free months, then half price for your first 6 monthly payments (or your first year), then the regular price. You can claim it in the first 30 days after launch, and you cancel it in Settings → Billing whenever you like. Friends who sign up with your invite code after launch can earn free months for both of you.
