"use client";

import Link from "next/link";
import { useState } from "react";

export function RosterBanner({ joined, pending, invitePath }: { joined: number; pending: number; invitePath?: string }) {
  const [dismissed, setDismissed] = useState(false);
  if (!pending || dismissed) return null;
  const total = joined + pending;
  return <aside className="roster-banner" aria-label="Group invitations">
    <button type="button" className="link" aria-label="Dismiss invitation update" onClick={() => setDismissed(true)}>×</button>
    <strong>{joined} of {total} are in</strong>
    {total <= 16 && <div className="roster-dots" aria-hidden="true">
      {Array.from({ length: total }, (_, i) => <i key={i} className={i < joined ? "joined" : ""}/>)}
    </div>}
    <p>Results stay hidden until everyone on the list joins.</p>
    {invitePath && <Link href={invitePath}>Invite friends →</Link>}
  </aside>;
}
