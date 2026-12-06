import Link from "next/link";
import { SorrelMark } from "@/components/SorrelMark";
import { Wordmark } from "@/components/Wordmark";
import { PublicFooter } from "@/components/footer/PublicFooter";
import { logout } from "@/lib/auth/actions";
import { getTimeZone } from "@/lib/db/settings";
import { BillingTimeZone } from "@/components/BillingTimeZone";

// Choosing a plan, "You're all set" and "Your subscription has ended"
// (docs/Payments.md sections 4 and 7). Outside the app shell on purpose:
// an account without access reaches these and nothing of the app.
// Nothing here writes on render (no record_login). The browser's zone is
// reported from an effect, as in the app, before any date is shown
// (BillingTimeZone, migration 86).
export default async function BillingLayout({ children }: { children: React.ReactNode }) {
  const timeZone = await getTimeZone();
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-hairline">
        <div className="mx-auto flex w-full max-w-[68ch] items-center justify-between px-4 py-4 sm:px-6">
          <Link
            href="/dashboard"
            className="flex items-center gap-2 rounded text-lg font-semibold tracking-tight text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2 focus-visible:ring-offset-page"
          >
            <span aria-hidden="true">
              <SorrelMark size={28} className="h-7 w-7" />
            </span>
            <Wordmark />
          </Link>
          <form action={logout}>
            <button
              type="submit"
              className="rounded text-sm text-ink-secondary transition-colors duration-150 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2 focus-visible:ring-offset-page"
            >
              Log out
            </button>
          </form>
        </div>
      </header>

      <main className="flex-1 px-4 py-12 sm:px-6 sm:py-16">
        <div className="mx-auto w-full max-w-[60ch]">
          <BillingTimeZone timeZone={timeZone}>{children}</BillingTimeZone>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}
