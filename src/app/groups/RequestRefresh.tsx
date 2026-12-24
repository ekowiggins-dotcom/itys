"use client";

import { useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";

/** Keep the host and the waiting friend up to date, including when they return from WhatsApp. */
export function RequestRefresh({ waiting = false }: { waiting?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  useEffect(() => {
    const refresh = () => { if (!document.hidden && !pending) start(() => router.refresh()); };
    const timer = window.setInterval(refresh, waiting ? 6000 : 12000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router, waiting, pending]);
  return (
    <button type="button" className="link request-refresh" disabled={pending} onClick={() => start(() => router.refresh())}>
      {pending ? "Checking…" : waiting ? "Check status" : "Refresh"}
    </button>
  );
}
