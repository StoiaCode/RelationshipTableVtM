"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import type { ActionResult } from "@/lib/result";
import { toast, UNEXPECTED } from "@/lib/toast";

/**
 * A form that runs a server action and says whether it worked: a green notice when saved, a red one
 * with the reason when not. Unlike a plain `<form action>`, nothing is reset, so on an error the
 * fields keep what was typed. `resetOnSuccess` clears "add new" forms after they worked.
 */
export function ActionForm({
  action,
  resetOnSuccess,
  className,
  style,
  children,
}: {
  action: (form: FormData) => Promise<ActionResult>;
  resetOnSuccess?: boolean;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}) {
  const [pending, start] = useTransition();
  const router = useRouter();

  return (
    <form
      className={className}
      style={style}
      aria-busy={pending}
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        const formEl = e.currentTarget;
        const data = new FormData(formEl);
        start(async () => {
          let res: ActionResult | undefined;
          try {
            res = await action(data);
          } catch (err) {
            console.error(err);
            toast.error(UNEXPECTED);
            return;
          }
          if (!res) return; // the server sent us elsewhere (e.g. the login expired)
          if (!res.ok) return toast.error(res.error);
          toast.ok(res.message);
          if (resetOnSuccess) formEl.reset();
          if (res.goto) router.push(res.goto);
        });
      }}
    >
      {children}
    </form>
  );
}
