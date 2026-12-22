"use client";

import { useSyncExternalStore } from "react";

const KEY = (id: string) => `wholl.tip.${id}`;
const EVENT = "wholl-tip";

function seen(id: string) {
  try {
    return localStorage.getItem(KEY(id)) === "seen";
  } catch {
    return false;
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/**
 * A one-line hint shown in place, the first time someone meets a step ("picks are secret", "enter what happened").
 * "Got it" hides it for good on this phone. Kept on the device, not the server: reading a page never writes.
 */
export function Tip({ id, children }: { id: string; children: React.ReactNode }) {
  // The server render (and the first client render) treat it as seen, so nothing flashes or mismatches.
  const hidden = useSyncExternalStore(subscribe, () => seen(id), () => true);
  if (hidden) return null;
  return (
    <div className="tip" role="note">
      <span className="tip-text">{children}</span>
      <button
        type="button"
        className="tip-ok"
        onClick={() => {
          try {
            localStorage.setItem(KEY(id), "seen");
          } catch {
            // private mode: it just comes back next time
          }
          window.dispatchEvent(new Event(EVENT));
        }}
      >
        Got it
      </button>
    </div>
  );
}
