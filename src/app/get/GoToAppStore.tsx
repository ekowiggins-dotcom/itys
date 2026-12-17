"use client";

import { useEffect } from "react";

/** Sends the visitor on to the App Store as soon as the page loads (replace: Back doesn't bounce them here again). */
export function GoToAppStore({ href }: { href: string }) {
  useEffect(() => {
    location.replace(href);
  }, [href]);
  return null;
}
