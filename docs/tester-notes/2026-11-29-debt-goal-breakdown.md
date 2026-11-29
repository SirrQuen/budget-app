Sent:      2026-11-29
Migration: 83
Merge:     1844f60 (feat/debt-goal-breakdown, fast-forward; no merge commit)
Deployed:  2026-11-29

---

**Draft. DEPLOY-DAY, announced by the dashboard's What's new card (the
"card-breakdown" line, lib/whatsNew.ts), not before deploy. No existing
number moves: a debt goal's meter, what it owes and whether it's paid off
read v_goal_progress, which migration 83 doesn't touch (checked on
sorrel-dev before and after the push). The goal card's words change
("Owes $2,198", "$1,200 paid since Oct 1"), and a new "Where it stands"
breakdown appears. No processor, bank connection or deletion change; no
cookie or on-device key. Existing categories are not changed: nobody's
interest shows separately until they mark a category. Named by its draft
date until it's sent; rename to the date it goes out (README). Matt sends
it; never Claude.**

A debt goal that follows a card now shows where the card stands.

The goal card says what the card owes and how much you've paid since you
started, for example "Owes $2,198 · $1,200 paid since Oct 1". The meter is
the same as before.

Open "Where it stands" on the goal to see how you got there: payments, new
charges, interest, fees and refunds since you started, adding up to what
the card owes now. Tap any line to see exactly the transactions behind it.
If you've changed an entry from before you started, or updated the card's
balance, that shows as its own line, so the numbers still add up.

To see interest on its own line, open Categories, edit the category you
use for card interest, and set "Used for" to Interest charges. Fees work
the same way.
