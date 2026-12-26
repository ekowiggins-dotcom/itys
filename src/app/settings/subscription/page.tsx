import type { Metadata } from "next";
import Link from "next/link";
import { renewalMessage, renewalTitle } from "@/lib/pro-renewal";
import { RequestRefresh } from "../../groups/RequestRefresh";
import { ProOffer } from "./ProOffer";
import { getDb } from "@/server/db";
import { myGroups } from "@/server/groups";
import { requireUser } from "@/server/session";
import { FREE_MEMBERS, groupPlans, MAX_WITH_PRO, proProductIds, proStatus } from "@/server/subscriptions";

export const metadata: Metadata = { title: "Who’ll Pro · Who’ll" };

const day = (d: Date) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(d);

/** Settings → Who'll Pro: what it does, where your subscription stands, and buying, restoring or managing it. */
export default async function Subscription() {
  const user = await requireUser("/settings/subscription");
  const db = await getDb();
  const now = new Date();
  const [status, mine] = await Promise.all([proStatus(db, user.id, now), myGroups(db, user)]);
  const plans = await groupPlans(db, mine.map(g => g.id), now);
  const paused = mine.filter(g => plans.get(g.id)?.frozen);
  const canUnlock = [...plans.values()].some(plan => plan.enforced && !plan.hasPro && !plan.canAddMember);
  const covered = mine.filter(g => plans.get(g.id)?.hasPro);

  return (
    <>
      <p>
        <Link href="/settings">← Settings</Link>
      </p>
      {canUnlock && <RequestRefresh silent />}
      <h1>Who’ll Pro</h1>
      <p>
        Free groups have up to {FREE_MEMBERS} people. One member with Pro unlocks up to {MAX_WITH_PRO} places for everyone.
        Pro covers every group you’re in, including groups you join later. The admin stays the same.
      </p>

      <div className="card stack">
        {status.complimentary && (
          <p>
            <strong>Complimentary Pro is on.</strong>{" "}
            {status.subscriptionActive
              ? "Your App Store subscription is separate. You can manage it below."
              : "Your access is free, with no expiry date or recurring charge."}
          </p>
        )}
        {status.subscriptionActive ? (
          <p>
            <strong>{status.complimentary ? "App Store subscription" : "Pro is on."}</strong>{" "}
            {status.graceUntil
              ? `Apple couldn’t take your last payment and is trying again until ${day(status.graceUntil)}. Check your payment method in your iPhone’s Settings.`
              : status.inTrial
                ? `Your free week ends on ${day(status.expiresAt!)}${status.autoRenew ? ", then it renews" : " and it won’t renew"}.`
                : status.autoRenew
                  ? `It renews on ${day(status.expiresAt!)}.`
                  : `It ends on ${day(status.expiresAt!)} and won’t renew.`}
          </p>
        ) : status.complimentary ? null : status.expiresAt ? (
          <p>
            <strong>Your Pro {status.revoked ? "was refunded" : `ended on ${day(status.expiresAt)}`}.</strong>{" "}
            {paused.length === 0 && "You can subscribe again any time."}
          </p>
        ) : (
          <p>
            <strong>You don’t have a personal subscription.</strong>
          </p>
        )}
        {!status.active && covered.length > 0 && (
          <div>
            <strong>Already unlocked by another member</strong>
            <p className="small">{covered.map(g => g.name).join(", ")}</p>
            <p className="small muted">You don’t need a subscription for {covered.length === 1 ? "this group" : "these groups"}.</p>
          </div>
        )}
        {paused.length > 0 && (
          <div>
            <p className="small muted">{paused.map((g) => g.name).join(", ")}</p>
            <strong>{renewalTitle}</strong><br />
            {renewalMessage(now)}
          </div>
        )}
        {(!status.complimentary || status.subscriptionActive) && (
          <ProOffer userId={user.id} productIds={proProductIds()} active={status.subscriptionActive} />
        )}
      </div>
    </>
  );
}
