"use client";

import { useState } from "react";
import { APP_STORE_URL } from "@/lib/app-client";
import { invitePath } from "@/lib/invite-transfer";

export function DownloadInvite({ path }: { path: string }) {
  const [manual, setManual] = useState("");
  const [copied, setCopied] = useState(false);

  async function copyAndDownload() {
    const invite = invitePath(path);
    if (!invite) return;
    const url = location.origin + invite;
    try {
      // Safari requires the write to start on the tap, before any other await.
      await navigator.clipboard.writeText(url);
    } catch {
      setManual(url);
      return;
    }
    setCopied(true);
    location.assign(APP_STORE_URL);
  }

  return (
    <div className="card get-app stack invite-transfer">
      <h2>Take your invite with you</h2>
      <p>Copy this invite and get Who’ll. Open the app, tap Paste, then sign in with Apple to choose your name.</p>
      {manual ? (
        <>
          <label htmlFor="copy-invite">Select and copy your invite before downloading.</label>
          <input type="text" id="copy-invite" readOnly value={manual} onFocus={e => e.currentTarget.select()} />
        </>
      ) : (
        <button type="button" onClick={copyAndDownload}>Copy invite &amp; download Who’ll</button>
      )}
      {copied && <p role="status">Invite copied. Open Who’ll and tap Paste.</p>}
      {(manual || copied) && <a className="btn" href={APP_STORE_URL}>Download for iPhone</a>}
      <noscript><a href={APP_STORE_URL}>Download for iPhone</a></noscript>
      <p className="muted small">On older versions, press and hold the invite field to paste. If you copy something else, you’ll need to copy the invite again.</p>
    </div>
  );
}
