import Link from "next/link";
import { renewalMessage, renewalTitle } from "@/lib/pro-renewal";
import type { GroupView } from "@/server/groups";

/**
 * Why a group can't take new calls or people, and what to do: shown on the Calls and Group tabs.
 * The payer (who made the group) sees how to get or renew Who'll Pro; everyone else sees who can.
 */
export function PlanNotice({ plan, place }: { plan: GroupView["plan"]; place: "calls" | "group" }) {
  if (plan.frozen) {
    return (
      <div className="card banner" role="status">
        <p style={{ margin: 0 }}>
          <strong>{renewalTitle}</strong><br />
          {renewalMessage(new Date(), plan.payerIsMe ? undefined : plan.payerName ?? "The host")}
        </p>
        {plan.payerIsMe && (
          <p style={{ marginBottom: 0 }}>
            <Link href="/settings/subscription">Renew Who’ll Pro →</Link>
          </p>
        )}
      </div>
    );
  }
  if (place === "group" && !plan.canAddMember && !plan.payerHasPro) {
    return (
      <div className="card banner" role="status">
        <p style={{ margin: 0 }}>
          <strong>Free groups have up to {plan.freeMembers} people.</strong>{" "}
          {plan.payerIsMe
            ? "Who’ll Pro lets every group you made have up to 20. Everyone else stays free."
            : `${plan.payerName ?? "The admin"} can make room for more with Who’ll Pro.`}
        </p>
        {plan.payerIsMe && (
          <p style={{ marginBottom: 0 }}>
            <Link href="/settings/subscription">Get Who’ll Pro →</Link>
          </p>
        )}
      </div>
    );
  }
  return null;
}
