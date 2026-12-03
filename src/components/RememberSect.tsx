"use client";

import { useEffect } from "react";
import { LAST_SECT_COOKIE } from "@/lib/lastSect";

/** Notes the sect being viewed, so pages outside a sect (My characters, Admin) can link back to it. */
export function RememberSect({ slug }: { slug: string }) {
  useEffect(() => {
    document.cookie = `${LAST_SECT_COOKIE}=${encodeURIComponent(slug)}; path=/; max-age=31536000; samesite=lax`;
  }, [slug]);
  return null;
}
