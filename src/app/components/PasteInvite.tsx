"use client";

import { useEffect, useRef, useState } from "react";
import { invitePath, pastedPath, pasteSuffix } from "@/lib/invite-transfer";
import { isNativeApp } from "../NativeBridge";

type Placement = { slot: string; x: number; y: number; width: number; height: number; pageWidth: number };
type PasteBridge = {
  addListener(event: "pasted", fn: (data: { slot: string; path: string }) => void): Promise<{ remove(): Promise<void> }>;
  place(rect: Placement): Promise<void>;
  remove(data: { slot: string }): Promise<void>;
};

let pastePlugin: PasteBridge | undefined;
let nextSlot = 0;
const invalid = "That isn’t a Who’ll group invite. Copy the original invite link and try again.";

export function JoinWithInvite() {
  const [open, setOpen] = useState(false);
  return (
    <div className="stack">
      <button type="button" className="secondary" aria-expanded={open} onClick={() => setOpen(!open)}>
        Join with invite
      </button>
      {open && <PasteInvite signedIn />}
    </div>
  );
}

export function PasteInvite({ signedIn = false }: { signedIn?: boolean }) {
  const slotRef = useRef<HTMLDivElement>(null);
  const [fallback, setFallback] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    const anchor = slotRef.current;
    if (!anchor || fallback) return;
    const slot = String(++nextSlot);
    let stopped = false;
    let cleanup: (() => void) | undefined;
    let subscription: { remove(): Promise<void> } | undefined;
    let plugin: PasteBridge | undefined;
    const unmount = () => {
      cleanup?.();
      void subscription?.remove();
      void plugin?.remove({ slot }).catch(() => {});
    };
    async function mount(anchor: HTMLDivElement) {
      const { Capacitor, registerPlugin } = await import("@capacitor/core");
      if (stopped) return;
      if (!isNativeApp() || !Capacitor.isPluginAvailable("InvitePaste")) {
        setFallback(true);
        return;
      }
      plugin = pastePlugin ??= registerPlugin<PasteBridge>("InvitePaste");
      subscription = await plugin.addListener("pasted", (data) => {
        if (stopped || data.slot !== slot) return;
        const path = invitePath(data.path);
        if (path) resume(path, signedIn);
        else setError(true);
      });
      if (stopped) { unmount(); return; }

      // Reserve a real slot in the document. The native control scrolls with WKWebView.
      function position() {
        const rect = anchor.getBoundingClientRect();
        if (stopped || !rect.width || !rect.height) return;
        void plugin?.place({ slot, x: rect.left + scrollX, y: rect.top + scrollY, width: rect.width,
          height: rect.height, pageWidth: document.documentElement.clientWidth })
          .catch(() => { if (!stopped) setFallback(true); });
      }
      const changes = new ResizeObserver(position);
      changes.observe(document.body);
      changes.observe(anchor);
      window.addEventListener("resize", position);
      window.addEventListener("pageshow", position);
      cleanup = () => {
        changes.disconnect();
        window.removeEventListener("resize", position);
        window.removeEventListener("pageshow", position);
      };
      position();
    }
    void mount(anchor).catch(() => { if (!stopped) setFallback(true); });
    return () => { stopped = true; unmount(); };
  }, [signedIn, fallback]);

  return (
    <section className="card stack invite-transfer" aria-label="Group invite">
      <div className="invite-paste-line">
        <div>
          <strong>Got a group invite?</strong>
          <p className="small muted">{signedIn ? "Paste your link to join." : "Paste it before signing in."}</p>
        </div>
        {!fallback && <div ref={slotRef} className="invite-paste-slot" />}
      </div>
      {fallback && (
        <input type="text" aria-label="Paste invite link" placeholder="Press and hold to paste your invite" autoComplete="off"
          spellCheck={false} autoCapitalize="none" onChange={e => {
            const path = pastedPath(e.currentTarget.value, location.origin);
            e.currentTarget.value = "";
            if (path) resume(path, signedIn);
            else setError(true);
          }} />
      )}
      {error && <p className="error small" role="alert">{invalid}</p>}
    </section>
  );
}

function resume(path: string, signedIn: boolean) {
  // The URL survives an Apple cancellation or refresh. Never persist the clipboard itself.
  const next = path + pasteSuffix;
  location.replace(signedIn ? next : "/login?next=" + encodeURIComponent(next));
}
