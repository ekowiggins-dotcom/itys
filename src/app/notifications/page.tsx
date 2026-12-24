import Link from "next/link";
import { MarkRead } from "./MarkRead";
import { getDb } from "@/server/db";
import { pendingApprovals } from "@/server/groups";
import { inbox } from "@/server/notifications";
import { requireUser } from "@/server/session";

export default async function Notifications() {
  const user = await requireUser("/notifications");
  const db = await getDb();
  const [items, approvals] = await Promise.all([inbox(db, user), pendingApprovals(db, user)]);
  const fmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const newest = items[0]?.createdAt;

  return (
    <>
      <h1>Notifications</h1>
      {items.length === 0 && approvals.length === 0 && <p className="muted">Nothing yet. You&apos;ll hear about new calls, results and anything that needs you.</p>}
      <div className="card">
        <ul className="list notifs">
          {approvals.map((a) => (
            <li key={a.groupId} className="unread">
              <Link href={`/groups/${a.groupId}/group`}>
                <span>{a.name} · {a.total} {a.total === 1 ? "join request" : "join requests"}</span>
                <span className="muted small">Review →</span>
              </Link>
            </li>
          ))}
          {items.map((n) => (
            <li key={n.id} className={n.read ? undefined : "unread"}>
              <Link href={n.href}>
                <span>{n.text}</span>
                <span className="muted small">
                  {n.groupName} · {fmt.format(n.createdAt)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
      {newest && items.some((n) => !n.read) && <MarkRead upTo={newest.toISOString()} />}
    </>
  );
}
