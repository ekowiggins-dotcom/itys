"use client";

import { useEffect, useState } from "react";
import { isNativeApp } from "../../NativeBridge";
import { ShareLink } from "../../ui";

/**
 * Shown to whoever started the New Year list while they're alone in the group, and right after posting it: send
 * the group's invite link. WhatsApp first (where group chats live), the phone's share sheet as the other way.
 * `auto`: how they chose to send on the last step of making the list, so it opens without another tap.
 */
export function SendList({ groupId, url, text, name, auto }: { groupId: string; url: string; text: string; name: string | null; auto: "whatsapp" | "share" | null }) {
  const [share, setShare] = useState(auto === "share" ? 1 : 0);
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`;

  useEffect(() => {
    // Straight to WhatsApp, once, and only in the app (where links to other sites open outside it).
    if (auto !== "whatsapp" || !isNativeApp()) return;
    const key = `wholl.list-sent.${groupId}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      return;
    }
    location.href = whatsapp;
  }, [auto, groupId, whatsapp]);

  return (
    <div className="card send-call">
      <p>
        <strong>{!name ? "Invite your friends" : auto ? `Your ${name} list is live 🎉` : "It’s just you so far"}</strong>
        <br />
        {name ? "Share the list with your group chat. Only the group split is shown, once everyone picks or time runs out." : "This link lets friends join your group. Your drafts stay private."}
      </p>
      <a href={whatsapp} className="btn whatsapp" target="_blank" rel="noreferrer">
        Invite on WhatsApp
      </a>
      <button type="button" className="link" onClick={() => setShare((n) => n + 1)}>
        Send another way
      </button>
      {share > 0 && <ShareLink key={share} url={url} text={text} note="Anyone with this link can join the group." />}
    </div>
  );
}
