"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";

/**
 * On phones the tabs, sect picker and log-out sit behind a menu button, so the bar is one slim row.
 * On wider screens the button is hidden and the menu's contents lay out in the bar as before
 * (the wrapper uses display: contents there).
 */
export function TopMenu({ children, badge }: { children: ReactNode; badge?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  // a tap on a link (or the sect picker) goes to another page: close the menu
  useEffect(() => setOpen(false), [path]);
  return (
    <>
      <button
        type="button"
        className="menu-btn"
        aria-expanded={open}
        aria-controls="topbar-menu"
        aria-label={open ? "Close menu" : "Menu"}
        onClick={() => setOpen((o) => !o)}
      >
        <span aria-hidden="true">{open ? "✕" : "☰"}</span>
        {!open && badge}
      </button>
      <div id="topbar-menu" className={`topbar-menu${open ? " open" : ""}`}>
        {children}
      </div>
    </>
  );
}
