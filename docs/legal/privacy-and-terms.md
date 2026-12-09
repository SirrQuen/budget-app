# Privacy Policy

**Last updated: December 6, 2026**

Sorrel is a personal budgeting app operated by **MW Cyber Architects LLC**. This policy explains what we collect, where it lives, who can see it, and what happens when you leave.

Sorrel is currently in beta testing. This policy describes what we do today, not what we might do later.

## What we collect

**Account information**

- Your email address
- Your first and last name, and a preferred name if you give one
- Your time zone, detected from your browser

**Financial information you enter**

- Accounts you set up, including their names, types and balances
- Transactions you record or import, including amounts, dates, descriptions and categories
- Budgets, savings goals, recurring schedules and investment holdings
- Any notes or labels you add

**Sorrel does not connect to your bank.** Everything financial in Sorrel is information you typed in or imported from a file yourself. If you import a file (CSV or Excel), it is read on your device and the file itself is never uploaded. Its descriptions and amounts stay on your device until you confirm; before that, Sorrel only checks the file's dates against your balance dates. We receive only the transactions you confirm in the preview, and we do not keep the file or its name. We have no access to your bank accounts, cards or credentials, and Sorrel never asks for them.

**Technical information**

- Sign-in times and session records
- Error logs when something goes wrong, which may include the page you were on and what failed

We don't use advertising trackers, analytics pixels, or third-party cookies. The only cookies Sorrel sets are the ones that keep you signed in, support the sign-in process, remember when you last saw the opening animation, carry the name that animation greets you by for up to a minute as you sign in, remember for up to a week whether the link you signed up from offered a free trial or subscribing straight away (so the plan screen starts with that option selected), and remember small choices you make in the app, such as dismissing a card, answering "not yet" to a question, or skipping a setup step. Your browser's own storage, on your device only, holds your theme, your display preferences, when you were last active (so Sorrel can sign you out after a stretch of inactivity), and what you last saw, so animations only play when something changed. While you sign up, the browser tab also holds the email address you entered, so the sign-in screen can fill it in; it's removed as soon as that screen reads it.

## If you join the waitlist

The waitlist on our home page collects **your email address** and nothing else — no name, and no record of where you came from.

We use it to send you one email when Sorrel opens. We don't use it for anything else, and we don't add it to any other list. Only we can see it; it's held in the same Supabase database described below.

Your waitlist entry is held separately from any Sorrel account, including one you create later with the same address. Deleting an account doesn't remove it. To be removed from the waitlist, email hello@mysorrel.com and we'll delete your address.

## If you apply to be a beta tester

The beta tester application at mysorrel.com/beta collects **your name, your email address and your answers** to its questions, such as your age range, how you manage money today and how much time you have to test. Every answer apart from your name, your email and an invite code is picked from a fixed list, including where you heard about Sorrel. If a friend invited you, we keep the code you enter so we know who to thank; we don't tell them you applied. The application doesn't store your IP address or your browser, and it doesn't create a Sorrel account.

We use it to choose beta testers and to email you about the beta. We don't share your answers with anyone, we don't use them for anything else, and we don't add your address to any other list. Only we can see them; they're held in the same Supabase database described below. Sending the application again with the same email address replaces your earlier answers.

If you aren't selected, your application is deleted 6 months after you send it or when Sorrel launches publicly, whichever comes first. If you are selected, it's deleted when the beta ends. It's held separately from any Sorrel account, including one you create later with the same address. To have it deleted sooner, email hello@mysorrel.com.

## If you're a beta tester: the Founding 50

While you test Sorrel, we also keep:

- **Your invite code**, shown on your Your Sorrel page. It's chosen at random and says nothing about you or your account.
- **The dates you opened Sorrel**, just the date, not what you did.
- **Your survey answers**, if you answer the short survey that appears after 21 days: a rating, what you use most, whether you'd pay for Sorrel, and anything you choose to type in reply to two short questions. Please don't type account numbers or other sensitive details.
- **Whether you qualified** for the $15 gift card, worked out from the days you opened Sorrel in your first 21 days.
- **Your Founding 50 place**, if you earn one: its number (1 to 50) and the date you earned it.

We use these only to run the beta perks and to decide what to improve. You can see your own; apart from you, only we can see them, and we don't share them. They're part of your account, so deleting your account deletes them.

**Gift cards** are sent by hand to your account's email address. Sending one doesn't add your address to any list.

If you enter the $50 draw by email, we keep your name and email address only to run the draw, and delete them 30 days after the winner is confirmed.

## Where your information is stored

Your data is held in a PostgreSQL database operated by **Supabase**, hosted in Amazon Web Services' **US West (Oregon)** region. It is encrypted in transit and at rest.

The app itself is served by **Vercel**. Emails from Sorrel — confirmations and password resets — are sent through **Resend**.

These three providers process data on our behalf. We don't share your information with anyone else, and we don't sell it. This policy will be updated before that ever changes.

## Who can see your information

**Other users cannot see your data.** Sorrel enforces this at the database level: every table is restricted so that one account's queries can only ever return that account's rows.

**We can see your data.** We want to be straightforward about this, because many apps are not. As the operator, we have administrative access to the database and can read what's in it. In practice we look at individual accounts only when:

- You ask us to, usually because something is wrong
- We're investigating an error that appears to affect a specific account
- We're legally required to

We don't browse user data out of curiosity. During the beta we may look at how the app is being used in aggregate — how many accounts exist, how often features are used — to decide what to fix.

## Backups

The database is backed up automatically once a day, and backups are kept for seven days. Backups are held by Supabase in the same region as the live database.

**This means that if something goes badly wrong, up to 24 hours of your data could be lost.** Sorrel is beta software, and we tell you this plainly rather than burying it.

Deleted data may persist in a backup until that backup expires, which is at most seven days after deletion.

## Deleting your account

You can delete your account at any time from Settings. Deletion is immediate and permanent.

**What is deleted:** every transaction, account, category and category group, budget, savings goal and goal contribution, recurring schedule, investment holding, notification and setting associated with you, the dates you opened Sorrel, your beta survey answers, your Founding 50 place and your invite code — along with your profile and your login credentials. All of it, straight away.

**What is not deleted:**

- **Security audit records.** Supabase keeps an authentication log recording events such as sign-ins and password changes. Depending on the event, an entry may contain your account's internal identifier, your email address and the IP address the request came from. It does not contain your financial data, your name, or anything you entered into Sorrel. We retain it because it is how account security incidents get investigated. Entries are kept for seven days, then removed automatically.
- **A waitlist entry**, if you joined the waitlist. It's separate from your account; email hello@mysorrel.com to have it removed.
- **A beta tester application**, if you sent one. It's separate from your account and kept as described above; email hello@mysorrel.com to have it removed sooner.
- **Backup copies**, until the backup they're in expires — at most seven days.
- **Error logs**, which may reference your account identifier, for a limited period.

We mention this because a policy claiming everything is erased when it isn't would be a false statement, and the whole point of this document is that it's accurate.

## Security

- Every table is protected by row-level security, so one account cannot read or write another account's data
- Passwords are stored as cryptographic hashes and are never readable, including by us
- All traffic uses HTTPS
- Database access requires authentication, and administrative access is limited to the operator

**No system is perfectly secure**, and Sorrel is beta software built by one person. If you'd rather not put real financial information into it, use approximate numbers. We'd rather tell you that than have you assume more than we can promise.

## Your choices

- **See your data** — it's all visible in the app
- **Correct it** — edit or delete anything, any time
- **Take it with you** — Download my data in Settings gives you a ZIP of CSV files, any time: your profile, transactions, accounts, categories, budgets, goals, recurring schedules, investments and settings. You can also download your transactions on their own. For anything else, such as your import history or the days you opened Sorrel, email us and we'll send it
- **Delete everything** — Settings, as above

## Children

Sorrel is not for anyone under 18. We don't knowingly collect information from children. If you believe a child has created an account, email us and we'll remove it.

## Changes

If this policy changes in a way that affects how your information is handled, we'll email you before it takes effect. The date at the top shows when it was last revised.

## Contact

hello@mysorrel.com

---
---

# Terms of Service

**Last updated: December 7, 2026**

These terms govern your use of Sorrel, operated by **MW Cyber Architects LLC**. By creating an account you agree to them.

## Sorrel is in beta

Sorrel is unfinished software being tested. That means:

- **It will have bugs**, including ones that produce wrong numbers
- **It may be unavailable** without warning
- **Your data could be lost.** Backups run daily, so up to 24 hours of entries could disappear in a serious failure.
- **Features will change or be removed**
- **The beta may end**, with reasonable notice

**Keep your existing system running.** If you're moving from a spreadsheet or another app, don't stop using it. Sorrel is not yet somewhere to keep your only copy of anything.

The beta is free. We'll tell you before that changes, and you'll be able to decline.

**When Sorrel launches,** your account and everything in it stay exactly as they are. Choose a plan within 30 days to keep using it. If you don't, we'll keep your data for 12 months so it's here if you come back.

## Sorrel is not financial advice

This matters more than anything else here.

Sorrel shows you figures based on information you enter — including a "safe to spend" number that forecasts your balance. **Those figures are estimates produced by software, from data you typed in.** They are not advice, and we are not financial advisors, accountants or planners.

Sorrel does not know about anything you haven't told it. It cannot know whether a payment will actually clear, whether your income will arrive on time, or whether a number you entered was right.

**Check your actual bank balance before making decisions that depend on it.** Don't rely on Sorrel to avoid an overdraft, a missed payment or a fee. If you need financial advice, speak to a qualified professional.

## Your account

- Keep your password private. You're responsible for what happens under your account.
- Give us a real email address — it's how you recover access.
- One account per person.
- You must be 18 or older.
- Tell us promptly if you think someone else has got in.

## Your data is yours

You own what you put into Sorrel. We don't claim any rights to it beyond what's needed to run the service for you — storing it, displaying it back to you, and backing it up.

You can export it or delete it whenever you like. Download my data is in Settings; email us for anything that isn't in the download and we'll send it.

## What you may not do

- Try to access anyone else's account or data
- Probe, scan or test the security of the service without asking first
- Use Sorrel for anything illegal
- Resell or redistribute it
- Automate access in a way that degrades the service for others
- Upload malicious code

If you find a security problem, please tell us at hello@mysorrel.com rather than exploiting it. We'll take it seriously and we won't be annoyed.

## Ending things

**You** can delete your account at any time from Settings. That ends these terms.

**We** can suspend or close an account that breaks these terms, or close the beta entirely. Except where someone is causing harm, we'll give reasonable notice and a chance to export your data first.

## No warranty

Sorrel is provided "as is" and "as available", without warranties of any kind, express or implied, including fitness for a particular purpose and uninterrupted or error-free operation.

We don't warrant that the figures Sorrel produces are accurate. See "Sorrel is not financial advice" above.

## Limitation of liability

To the fullest extent permitted by law, MW Cyber Architects LLC is not liable for indirect, incidental, special or consequential damages, or for lost profits, lost data, or financial losses arising from your use of Sorrel — including decisions you made based on figures it displayed.

Sorrel is free during the beta. Our total liability to you will not exceed $100.

Some jurisdictions don't allow these limitations, in which case they apply to the greatest extent permitted.

## Governing law

These terms are governed by the laws of the State of Georgia, United States, without regard to conflict-of-law rules. Any dispute will be brought in the state or federal courts located in Georgia.

## Changes

We may update these terms. If a change is material we'll email you before it takes effect. Continuing to use Sorrel after that means you accept the revised terms.

## Contact

hello@mysorrel.com