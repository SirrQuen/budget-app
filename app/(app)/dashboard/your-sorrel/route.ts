import { getUser } from "@/lib/auth/dal";
import { getYourSorrel } from "@/lib/db/milestones";
import { getFoundingStatus } from "@/lib/db/founding";
import { getTimeZone, getToday } from "@/lib/db/settings";
import { foundingCard, foundingLive, type FoundingCard } from "@/lib/founding";
import { dateInZone } from "@/lib/milestones";

// The Your Sorrel panel's dates. Read when the panel OPENS, never on a page
// load -- the dashboard itself only asks which milestones are earned (three
// queries); the dates and "with Sorrel since" cost more and are wanted rarely.
// The Founding 50 card and the invite code come with them (migration 84).
//
// GET: nothing in the request, and it only reads. No row, no revalidation,
// nothing cached.
export type YourSorrelFounding = { card: FoundingCard; inviteCode: string };

export async function GET() {
  const user = await getUser();
  if (!user) {
    return Response.json({ error: "Sign in to see this." }, { status: 401, headers: NO_STORE });
  }
  const [result, status, today, timeZone] = await Promise.all([
    getYourSorrel(),
    getFoundingStatus(),
    getToday(),
    getTimeZone(),
  ]);
  if (result.error !== null) {
    return Response.json({ error: result.error }, { status: 503, headers: NO_STORE });
  }
  // A failed Founding 50 read loses the card and the code, never the panel.
  // Before the programme starts there's no card and no code (foundingLive).
  const s = foundingLive(today) ? status.data : null;
  const founding: YourSorrelFounding | null = s
    ? {
        card: foundingCard(s, today, s.earnedAt ? dateInZone(s.earnedAt, timeZone) : null),
        inviteCode: s.inviteCode,
      }
    : null;
  return Response.json({ ...result.data, founding }, { headers: NO_STORE });
}

const NO_STORE = { "Cache-Control": "no-store" };
