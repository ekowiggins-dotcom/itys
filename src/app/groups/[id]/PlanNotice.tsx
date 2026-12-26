import Link from "next/link";
import { renewalMessage, renewalTitle } from "@/lib/pro-renewal";
import type { GroupPlan } from "@/server/subscriptions";

/** Every current member can unlock the group. Only the Group tab shows capacity notices. */
export function PlanNotice({ plan, place }: { plan: GroupPlan; place: "calls" | "group" }) {
  if (plan.hasPro && place === "group") {
    return (
      <div className="card banner" role="status">
        <strong>Who’ll Pro is active for this group.</strong> Up to {plan.limit} people can play together.
      </div>
    );
  }
  if (!plan.frozen && (place !== "group" || plan.canAddMember || !plan.enforced)) return null;
  return (
    <div className="card banner" role="status">
      <p style={{ margin: 0 }}>
        {plan.frozen ? (
          <>
            <strong>{renewalTitle}</strong><br />
            {renewalMessage(new Date())}
          </>
        ) : (
          <>
            <strong>Free groups have up to {plan.freeMembers} people.</strong>{" "}
            Anyone in this group can unlock more places with Who’ll Pro. Only one person needs to subscribe.
          </>
        )}
      </p>
      <p style={{ marginBottom: 0 }}>
        <Link href="/settings/subscription">Unlock group with Who’ll Pro →</Link>
      </p>
    </div>
  );
}
