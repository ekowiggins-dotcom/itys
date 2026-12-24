import { useId } from "react";

export type Friend = { userId: string; displayName: string };
export function pendingFriends(names: string[]): Friend[] {
  return names.map((displayName) => ({ userId: `reserved:${displayName}`, displayName }));
}

export function friendFields(key?: string) {
  return key?.startsWith("reserved:") ? { reservedName: key.slice(9) } : { subjectId: key };
}

export type About = "no" | "yes" | "";

export function FriendSelect({ friends, value, onChange }: {
  friends: Friend[]; value: string; onChange: (id: string) => void;
}) {
  const id = useId();
  return (
    <div className="friend-select">
      <label htmlFor={id}>Who is it about?</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} required>
        <option value="">Choose a friend</option>
        {friends.map((f) => <option key={f.userId} value={f.userId}>{f.displayName}</option>)}
      </select>
    </div>
  );
}

/** The person a question is about is independent of the answer format. */
export function FriendQuestion({ friends, about, onAbout, subject, onSubject }: {
  friends: Friend[]; about: About; onAbout: (value: About) => void;
  subject: string; onSubject: (id: string) => void;
}) {
  const id = useId();
  const tagged = about === "yes";
  const { subjectId, reservedName } = friendFields(tagged ? subject : "");
  return (
    <div className="friend-question">
      <span className="call-list-title" id={id}>Is this about a friend?</span>
      <p className="small muted" id={id + "-why"}>
        Tell us who so we can hide the details. They’ll know there’s a vote about them, but can’t answer or see the question, votes or result.
      </p>
      <div className="segmented" role="group" aria-labelledby={id} aria-describedby={id + "-why"}>
        {(["no", "yes"] as const).map((option) => (
          <button key={option} type="button" aria-pressed={about === option}
            onClick={() => { onAbout(option); if (option === "no") onSubject(""); }}>
            {option === "yes" ? "Yes" : "No"}
          </button>
        ))}
      </div>
      {tagged && (friends.length
        ? <FriendSelect friends={friends} value={subject} onChange={onSubject} />
        : <p className="draft-note small" role="status">Only you can see this draft. Once your friend joins, select their name in the group to post it.</p>)}
      <input type="hidden" name="needsFriend" value={tagged && !friends.length ? "yes" : "no"} />
      <input type="hidden" name="subjectId" value={subjectId ?? ""} />
      <input type="hidden" name="reservedName" value={reservedName ?? ""} />
    </div>
  );
}
