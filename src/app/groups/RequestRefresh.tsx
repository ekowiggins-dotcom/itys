"use client";

import { useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";

/** Refresh visible waiting lists and locked groups when a friend joins or subscribes. */
export function RequestRefresh({ waiting = false, silent = false }: { waiting?: boolean; silent?: boolean }) {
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
  if (silent) return null;
  return (
    <button type="button" className="link request-refresh" disabled={pending} onClick={() => start(() => router.refresh())}>
      {pending ? "Checking…" : waiting ? "Check status" : "Refresh"}
    </button>
  );
}
