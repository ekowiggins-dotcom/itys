import Link from "next/link";
import { Faces } from "../../components/Avatar";
import { pendingFriends } from "../FriendQuestion";
import { MyName } from "./MyName";
import { PlanNotice } from "./PlanNotice";
import { GroupChrome } from "./GroupChrome";
import { loadCalls, loadGroup } from "./data";
import { GROUP_COLORS } from "@/lib/faces";
import { newYearSeason } from "@/lib/season";
import { countdown } from "@/lib/when";

/** Every group screen: the group header on top, the tab bar and "+ New" at the bottom. */
export default async function GroupLayout({ children, params }: LayoutProps<"/groups/[id]">) {
  const { id } = await params;
  const { group, user } = await loadGroup(id);
  const { sections, nextLock } = await loadCalls(id);
  const turn = sections.turn.length;
  const tint = GROUP_COLORS[group.color];

  const summary = [
    turn > 0 ? `${turn} ${turn === 1 ? "call needs" : "calls need"} you` : "You’re all caught up",
    nextLock ? `next deadline ${countdown(nextLock, new Date())}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="with-tabs">
      <header className="group-hero" style={{ "--tint": tint } as React.CSSProperties}>
        <div className="group-hero-main">
          <Link href="/groups" className="group-hero-back">
            ← Groups
          </Link>
          <h1 className="group-hero-name">
            <span className="swatch" style={{ background: tint }} aria-hidden="true" />
            {group.name}
          </h1>
          <Faces people={group.members.map((m) => ({ name: m.displayName, color: group.faces[m.userId] }))} size={30} max={7} />
          <p className="group-hero-summary">{summary}</p>
        </div>
        {turn > 0 && (
          <a href={`/groups/${group.id}#turn`} className="to-call">
            <strong>{turn}</strong>
            to call
          </a>
        )}
      </header>
      {group.mySelection && group.mySelection !== "locked" && (
        <MyName key={group.mySelection.ref} groupId={id} name={group.me.displayName}
          claim={group.mySelection.ref} choices={group.mySelection.choices} />
      )}
      {children}
      <GroupChrome
        groupId={group.id}
        members={[...group.members.filter((m) => m.userId !== user.id).map((m) => ({ userId: m.userId, displayName: m.displayName })), ...pendingFriends(group.pendingNames)]}
        turnCount={turn}
        season={newYearSeason(new Date())}
        renewalNotice={group.plan.frozen ? <PlanNotice plan={group.plan} place="calls" /> : null}
      />
    </div>
  );
}
