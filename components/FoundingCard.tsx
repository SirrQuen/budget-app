"use client";

import { useId, useState } from "react";
import { formatDateWithWeekday } from "@/lib/format";
import { parseLocalDate } from "@/lib/date";
import { progressDays, QUALIFYING_DAYS, type FoundingCard as Card } from "@/lib/founding";

// The Founding 50 on Your Sorrel (docs/Founding-Gardeners.md, section 3;
// the board "Round 3 · Founders only"). Text only, no meter: "6 of 10" is a
// count, not a status, so nothing here wears a data or status colour. The
// golden calyx badge is brand chrome (ruled 2026-12-01). Friends are hidden
// until launch: no referral counts before then.

const sinceMonth = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" });

const row = "flex items-center justify-between gap-3 border-t border-hairline py-2.5 text-sm";

export function FoundingCard({ card, inviteCode }: { card: Card; inviteCode: string }) {
  return (
    <section aria-label="Founding 50" className="flex flex-col gap-3 rounded-xl border border-hairline bg-surface-raised px-4 py-4">
      {card?.kind === "member" ? (
        <>
          <div className="flex items-center gap-4">
            <FoundingBadge />
            <div className="flex flex-col gap-0.5">
              <h3 className="text-lg font-bold tracking-tight text-ink">Founding gardener</h3>
              <p className="text-sm text-ink-secondary">
                Founding 50 · #{card.place} · since {sinceMonth.format(parseLocalDate(card.earnedOn))}
              </p>
            </div>
          </div>
          <div>
            <div className={row}>
              <span className="text-ink-secondary">Launch perks</span>
              <span className="font-semibold text-ink">3 free months, then 50% off</span>
            </div>
            <InviteCodeRow code={inviteCode} />
          </div>
          <p className="text-xs leading-relaxed text-ink-secondary">
            A hummingbird visits your roselle one day each week. Only the Founding 50 ever see it.
          </p>
        </>
      ) : card?.kind === "progress" ? (
        <>
          <div className="flex flex-col gap-0.5">
            <h3 className="text-base font-semibold text-ink">Founding 50</h3>
            <p className="text-sm text-ink">
              {progressDays(card.daysOpened)} ·{" "}
              {card.surveyOpen
                ? "your survey is ready on the dashboard"
                : `survey on ${formatDateWithWeekday(card.surveyOpensOn)}`}
            </p>
          </div>
          {card.daysOpened < QUALIFYING_DAYS ? (
            <p className="text-xs leading-relaxed text-ink-secondary">
              Every day you open Sorrel counts toward the {QUALIFYING_DAYS}.
            </p>
          ) : null}
          <div>
            <InviteCodeRow code={inviteCode} />
          </div>
        </>
      ) : (
        <>
          <p className="text-sm text-ink-secondary">Friends can enter your code when they apply to the beta.</p>
          <div>
            <InviteCodeRow code={inviteCode} />
          </div>
        </>
      )}
    </section>
  );
}

/** The code, and a button that copies it. Nothing is stored. */
function InviteCodeRow({ code }: { code: string }) {
  const [copied, setCopied] = useState<"idle" | "copied" | "failed">("idle");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied("copied");
    } catch {
      setCopied("failed");
    }
  };
  return (
    <div className={`${row} flex-wrap`}>
      <span className="text-ink-secondary">Your invite code</span>
      <span className="flex items-center gap-2">
        <span className="font-semibold tracking-wide text-ink">{code}</span>
        <button
          type="button"
          onClick={copy}
          className="inline-flex min-h-11 items-center rounded-full border border-field-border px-3 text-sm font-medium text-ink-secondary transition-colors duration-150 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
        >
          Copy
        </button>
      </span>
      <span role="status" className="w-full text-xs text-ink-secondary empty:hidden">
        {copied === "copied" ? "Copied. Friends can enter it when they apply to the beta." : null}
        {copied === "failed" ? "Couldn't copy. Select the code to copy it yourself." : null}
      </span>
    </div>
  );
}

/** The golden roselle calyx on a dark disc, exactly as the board draws it. */
export function FoundingBadge({ size = 64 }: { size?: number }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const cx = `founding-calyx-${id}`;
  const disc = `founding-disc-${id}`;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false" className="shrink-0">
      <defs>
        <linearGradient id={cx} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0%" stopColor="#9A6A0C" />
          <stop offset="55%" stopColor="#E8B44A" />
          <stop offset="100%" stopColor="#F7DC8B" />
        </linearGradient>
        <radialGradient id={disc} cx="40%" cy="35%" r="70%">
          <stop offset="0%" stopColor="#3A2F14" />
          <stop offset="100%" stopColor="#1B160A" />
        </radialGradient>
      </defs>
      <circle cx="32" cy="32" r="30" fill={`url(#${disc})`} stroke={`url(#${cx})`} strokeWidth="2.5" />
      <circle cx="32" cy="32" r="25.5" fill="none" stroke="rgba(232,180,74,.35)" strokeWidth="1" />
      <g transform="translate(32 47)">
        <path
          d="M0 0 C-10 -1.5 -13 -11 -10 -21 L-11.5 -32 L-5.7 -24 L-2.8 -35 L0 -25 L2.8 -35 L5.7 -24 L11.5 -32 L10 -21 C13 -11 10 -1.5 0 0 Z"
          fill={`url(#${cx})`}
        />
        <path
          d="M-4.5 -7 C-6 -11 -6 -15.5 -3 -18.5"
          stroke="rgba(255,250,230,.7)"
          strokeWidth="1.6"
          fill="none"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}
