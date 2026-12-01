# Sorrel Founding 50: the beta offer

**The first 50 beta testers to finish 3 weeks of real use and the short survey become the Sorrel Founding 50.**

During the beta they get:
- a $15 gift card;
- an entry in a $50 gift card draw;
- the Founding gardener mark;
- a ruby-throated hummingbird that visits their roselle once a week, which nobody else will ever see.

At launch they get:
- 3 free months;
- 50% off their first 6 monthly payments, or off their first annual payment;
- up to 3 more free months for bringing friends who subscribe.

The design canvas board "Round 3 · Founders only" shows the visitor, the mark and the top of the beta page.

**Updated 2026-12-01** with Matt's Subscription & Payment Policy (section 2.2). That policy replaces the earlier "50% off for good" and "3 months each, up to 4 friends" offers.

**Rulings 2026-12-01** (docs/phase-7-findings.md, "Founding 50: what counts as a day, and when the window starts"), built in migration 84:
- A day counts when you **open Sorrel** that day (`user_activity_days`), not when you log something.
- The 21-day window starts at the later of the account's creation day and the **programme start** (`PROGRAMME_START` in lib/founding.ts, `founding_programme_start()` in SQL: the deploy date).
- The $15 gift card and the Founding 50 are **the same 50 people**.
- The application **never says whether an invite code is valid**.
- The signup gate's field is renamed **"Beta access code"**, so it isn't confused with a personal invite code.

Two things need review before this goes live:
- **Section 2.5** (the draw): someone who knows US giveaway law.
- **Section 2.2** (paid subscriptions, auto-renewal and free trials): someone who knows subscription law.

---

## 1 · Beta page copy (`/beta`, replacing the current header)

**Small line above the headline:** SORREL BETA · THE FOUNDING 50

**Headline:**
> **Be one of Sorrel's Founding 50.**

**Under the headline:**
> A budgeting app that never asks for your bank login. Use it free during the beta, tell us what works and what doesn't, and the first 50 testers who stick with it get founder perks no one else will.

**The perks:**

- **Free through the beta, then 3 free months at launch.**
- **50% off after that.** Half price on your first 6 monthly payments, or on your first year if you choose annual.
- **A $15 gift card.** After 3 weeks of real use and a short survey.
- **Up to 3 more free months.** Invite friends after launch: 2 months for your first friend who subscribes, 1 more for your second.
- **A $50 gift card draw.** One active tester wins at the end of the beta.
- **Something only the Founding 50 will ever see.** A hummingbird that visits your roselle, and the Founding gardener mark.

**Button:** Apply to be a tester. **Next to it:** Takes 2 minutes · no card needed to join the beta

**Small print under the button:**
> Applying doesn't guarantee a spot. Founding 50 places go to the first 50 testers who complete 3 weeks of real use and the survey. Launch perks need an active paid subscription; see the [Founding 50 terms](/beta/terms).

The rest of the application stays as it is (`docs/Beta-Application.md`), with two additions in section 4 ("Last one"):

- **"Where did you hear about Sorrel?"** Pick one: Reddit · Facebook group · A friend invited me · Instagram or TikTok · Search · Other.
- **"Invite code (optional)"**, shown only when "A friend invited me" is picked. Whatever is typed is stored (spaces removed, upper case) and the application says nothing about it: there is no "we couldn't find that code" (ruled 2026-12-01).

---

## 2 · Sorrel Founding 50 terms (`/beta/terms`)

One page, linked from the beta page and from Your Sorrel. Fill in the [brackets] first.

### 2.1 Who's in the Founding 50

- The **first 50 beta testers** to complete 3 weeks of real use (section 2.3), measured by when each finishes the survey.
- Existing testers qualify the same way.
- When place 50 is filled, the Founding 50 is closed.
- Your Sorrel page shows your place once you're in, e.g. *"Founding 50 · #12"*.

### 2.2 Subscription & Payment Policy (Matt's wording, for legal review)

**Initial Three-Month Free Subscription:**
All 50 eligible Founding 50 testers receive their first three months of Sorrel free following the official launch.
A valid payment card is required at enrollment to reserve and activate the promotional subscription. No subscription payment will be collected during the initial three-month free period.
The customer authorizes Sorrel to charge the selected subscription payment method when the initial three-month promotional period ends, according to the subscription plan selected at enrollment.

**Founding Subscription Discounts:**
- *Monthly subscription:* Founding 50 members selecting the monthly plan receive 50% off each of their first six paid monthly subscription payments following the initial three-month free period.
- *Annual subscription:* Founding 50 members selecting the annual plan receive 50% off their first annual subscription payment following the initial three-month free period.

After the applicable promotional discount period, regular subscription pricing applies.
The founding discount is available only while the original subscription remains active and in good standing. Canceling the subscription permanently forfeits any unused portion of the founding discount. The discount cannot be reinstated if the customer subscribes again.

**Referral Subscription Extensions:**
Each eligible Founding 50 member may earn up to three additional free months through two successful referrals.
- *First successful referral:* after the first referred customer completes three consecutive paid months, both the founding member and the referred customer receive two additional free months.
- *Second successful referral:* after the second referred customer completes three consecutive paid months, both the founding member and the second referred customer receive one additional free month.

The initial three-month promotional period does not count toward the required three consecutive paid months.
Referral rewards are added to the end of each eligible customer's existing subscription period. They are not issued as cash, refunds, or immediate account credits.
Each founding member may earn these referral rewards once per qualifying referral, for a maximum of two successful referrals.

**Cancellation and Eligibility:**
Customers must maintain an active subscription and complete all applicable qualifying periods to receive promotional benefits.
If a referred customer cancels or fails to complete the required three consecutive paid months, neither party qualifies for that referral reward.
Any unused founding discounts are permanently forfeited if the founding member cancels their subscription.
All promotional benefits are subject to the official Sorrel Founding 50 program terms.

**Clarifications to add to the page (proposed, for review):**
- **"Enrollment" happens at launch,** not when you join the beta. No card is asked for during the beta. At launch, Founding 50 members choose a plan and add a card to claim their 3 free months. If a member doesn't enroll by [date, e.g. 60 days after launch], the offer expires.
- **Reminder before the first charge:** we email you between 7 and 21 days before your 3 free months end, with the amount, the date and how to cancel. You can cancel online at any time before then and you won't be charged.
- **Free months don't use up discounted payments.** Referral months are added to the end of your current period. Your 6 half-price monthly payments are the first 6 payments you actually make.
- **Annual plan and referral months:** months are added after the current year ends, which moves the renewal date later.
- **A referred friend** is someone new to Sorrel who enters your invite code when they sign up. Any free period of theirs doesn't count toward their 3 consecutive paid months.

### 2.3 The $15 gift card

- **Who:** the Founding 50: the first 50 beta testers who complete 3 weeks of real use. US residents aged 18+.
- **"3 weeks of real use":** in the 21 days after you create your account (or after [programme start date], if your account is older), you open Sorrel on **at least 10 different days**, **and** you answer the short survey that appears in the app on day 21.
- **How you get it:** a $15 digital gift card, emailed to your account's email address within 14 days of finishing.
- One per person. Duplicate or fake accounts don't qualify.

### 2.4 Invite codes

- Founding 50 members and beta testers get a personal invite code on their Your Sorrel page.
- A friend can enter it on the beta application now, or at sign-up after launch. The application doesn't check the code or say whether it's valid.
- **Referral rewards are only counted after launch,** under 2.2: the friend has to complete 3 consecutive paid months. Beta use doesn't count toward that.
- Inviting yourself or making extra accounts disqualifies everyone involved.

### 2.5 The $50 gift card draw (official rules, draft for review)

- **Sponsor:** [legal business name], [city], Georgia, USA.
- **No purchase or payment is necessary to enter or win.** The beta is free.
- **Eligibility:** legal US residents aged 18 or older. Void where prohibited.
- **How to enter:**
  - **Automatic:** every beta tester who completes 3 weeks of real use (2.3) between [start date] and [end date] gets one entry.
  - **By email:** send hello@mysorrel.com an email with the subject "Founding Tester Draw" and your full name before [end date] for one entry.
  - One entry per person either way.
- **Prize:** one $50 digital gift card, worth about $50. **Odds** depend on the number of eligible entries.
- **Winner:** chosen at random within 7 days after [end date] and notified by email. If the winner doesn't reply within 7 days, another winner is drawn.
- **Privacy:** entry details are used only to run the draw, as described in Sorrel's privacy policy.

### 2.6 General

- We may end the beta or change these perks for people who haven't qualified yet. **Perks you've already earned stay yours,** on the terms above.
- Questions: hello@mysorrel.com.

---

## 3 · The founders-only visitor and mark

These are designed on the board "Round 3 · Founders only". The visitor follows the rules in `docs/Visitors.md` unless this section says otherwise.

- **Founding 50 membership is recorded once, when it's earned.**
  - **When:** the moment a qualifying tester submits the day-21 survey. That's a user action, so the render-write rule holds.
  - **What's stored:** the place number (1–50) and the date earned.
  - **The cap:** one database function takes the place and refuses a 51st, safely even if two testers submit at the same moment.
  - **No other path:** membership is never worked out while a page loads, and never changed by later edits to transactions.
- **The hummingbird:** for Founding 50 members only.
  - **When:** once a week, on the weekday their account was created (`auth.users.created_at` in their timezone). It replaces the morning or afternoon visitor, only while the roselle is open: **7:00–16:59** (ruled 2026-12-01: the morning and afternoon bands while the roselle is open, so not 17:00–18:59, which is evening). Never in the evening or at night. "Visitors on the dashboard" off hides it too.
  - **Drawing:** use the board's SVG exactly, at 72×50 on desktop and 85% of that on a phone. It hovers with its beak at the open flower.
  - **Motion:** one dart-in along a short arc (about 1.2s, opacity and transform only), then still. No flapping loop. With reduced motion it's simply there.
  - **Storage:** it reuses `visitor-seen` and `visitor-away`, with its own value `<date>:hummingbird` (one per day), so a songbird seen or sent away earlier that morning never stands in for it. No new storage.
  - **Room:** `hasRoom` applies. Where the right of the flower has no room (a phone: the plant sits 20px from the edge), it hovers on the flower's **left**, mirrored with `scaleX(-1)` (the same SVG), beak to the flower, on a steeper, shorter arc (`visitor-fly-hummingbird-near`) that stays clear of the "Your Sorrel" button (ruled 2026-12-01; checked at 390 and 360).
- **The Founding gardener mark** on Your Sorrel: a golden roselle calyx on a dark disc, "Founding gardener", and "Founding 50 · #12 · since [month year]". The card also shows:
  - "Launch perks: 3 free months, then 50% off";
  - "Friends: N of 2";
  - the invite code;
  - a link to the terms.

  Before someone qualifies, the card shows their progress instead: *"6 of 10 days so far · survey on Monday 28 December."* Keep that line encouraging, and never shame anyone for missed days: a window that ran out short shows no progress line at all. Text only, no meter. Friends are hidden until launch. Everyone sees their invite code, with a Copy button.

---

## 4 · Build now (the beta part)

1. **The `/beta` copy, the two new questions and `/beta/terms`.**
2. **Invite codes:** one per user, opaque (`ROSELLE-XXXX`), shown on Your Sorrel. The application records any code entered.
3. **The day-21 survey:** five questions, shown once in the app. Submitting it is what grants the gift card and the Founding 50 place (if one is left).
   - How useful has Sorrel been so far? (1–5)
   - What do you use most? (pick one)
   - What was confusing or annoying? (short text)
   - What's missing that would make you use it every week? (short text)
   - Would you pay for Sorrel at launch? (Yes / No / Maybe)
4. **Founding 50 membership:** a table and the capped function from section 3.
5. **A read-only admin query for Matt:** who qualified for the gift card, with their Founding 50 place. Matt emails the gift cards himself.
6. **The hummingbird and the mark.**

**Privacy check first.** Invite codes, "where did you hear", survey answers, Founding 50 membership and gift card emails are all new information Sorrel handles. Phase 1 checks what the privacy policy covers. Your policy promises an email before changes that affect how data is handled. If one is needed, send it as an email to your current testers telling them about the Founding 50, since they're the first in line.

**Done 2026-12-01 (migration 84's branch):** the policy has a new section, "If you're a beta tester: the Founding 50", the beta-application paragraph names where-you-heard and the invite code, and the deletion list names the new rows. It IS a data-handling change: the tester note is before-deploy, and Matt emails testers first.

**Not in that branch:** the new `/beta` header copy (section 1) and `/beta/terms` (section 2). Both wait for the [brackets] and the legal review of 2.2 and 2.5. Your Sorrel's card doesn't link to the terms until that page exists.

## 5 · Later: the payments build (at launch)

Nothing in section 2.2 can run until Sorrel takes payments. That's its own project, and it needs:
- a payment processor, such as Stripe;
- a privacy policy update naming that processor, plus the email notice you've promised;
- updated terms of service.

Record these requirements for it now so they aren't lost:

- **Enrollment screen:**
  - plan choice;
  - the price after the free months and the discount;
  - the date of the first charge, in plain words next to the consent checkbox;
  - a link to the terms.

  Nothing is pre-ticked.
- **Confirmation email** after enrollment with the same details and how to cancel.
- **Reminder email** between 7 and 21 days before the free months end. A window of 7–21 days covers [Visa's trial reminder rule](https://support.stripe.com/questions/2020-visa-trial-subscription-requirement-changes-faq) and [California's notice rule](https://www.cooley.com/news/insight/2025/2025-06-04-california-automatic-renewal-law-amendments-take-effect-on-july-1-2025) for longer free trials. Confirm both with a lawyer.
- **Cancel online,** in as few steps as it took to sign up.
- **Discount and referral bookkeeping:**
  - count paid payments, not months;
  - forfeit the discount on cancellation;
  - credit referral months only after the friend's third consecutive paid month;
  - add the months to the end of the period.

The FTC's subscription rule is [being rewritten in 2026](https://gibsondunn.com/ftc-restarts-negative-option-rulemaking-after-eighth-circuit-vacatur-enforcement-under-rosca-continues/), but federal enforcement against unclear free-to-paid conversions continues. A subscription lawyer should review this flow before launch.

---

## The prompt (Opus), Phase 1, report only

```
Read docs/Founding-Gardeners.md in full (updated 2026-12-01: the Founding
50 and Matt's Subscription & Payment Policy), docs/Beta-Application.md and
docs/Visitors.md. docs/design/founders-reference.html is the design
canvas board for the visitor and the mark. Build nothing. Section 5
(payments) is NOT in scope.

  1. How /beta stores an application today (table, columns, who can read
     it), and what the privacy policy says about beta applications.
  2. Privacy coverage, quoting the policy line for each: invite codes on
     an account; the code entered on an application; "where did you
     hear"; survey answers; Founding 50 membership; using the account
     email to send gift cards. For anything not covered, propose the
     exact policy wording.
  3. The "days kept current" data from Phase 6.75: where it lives and
     whether "at least 10 different days in the 21 days after first
     sign-in" can be computed from it. Is "first sign-in" recorded?
  4. Survey answers and Founding 50 membership: proposed tables, RLS,
     the migration 57 grant block, migration number. The capped grant:
     how one function assigns places 1-50 safely under concurrent
     submissions and refuses the 51st.
  5. Invite codes: generated from the user id (no storage) or a stored
     column? Recommend one; codes must not reveal the user id.
  6. The visitor system: where the band's visitor is chosen, and how the
     weekly hummingbird for Founding 50 members slots in (weekday of
     account creation in the user's timezone, open hours only), reusing
     visitor-seen/visitor-away.
  7. The Your Sorrel page component, for the Founding gardener card and
     the progress line for testers who haven't qualified yet.
Report, then stop.
```
