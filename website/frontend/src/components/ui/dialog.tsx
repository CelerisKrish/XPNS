import { useEffect, useId, useRef, type ReactNode, type SyntheticEvent } from "react";

import { Button } from "@/components/ui/button";

/**
 * A modal built on the browser's own <dialog>: it traps focus, closes on Escape and returns focus
 * to whatever opened it. Render it only while it should be open.
 */
export function Dialog({
  title,
  description,
  children,
  confirm,
  tone = "primary",
  busy = false,
  onConfirm,
  onClose,
}: {
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  confirm: string;
  tone?: "primary" | "danger";
  busy?: boolean;
  onConfirm: () => void | Promise<void>;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  function submit(event: SyntheticEvent) {
    event.preventDefault();
    void onConfirm();
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
      className="pop-in m-auto w-[calc(100%-2rem)] max-w-[440px] overflow-hidden rounded-xl border border-line bg-surface p-0 text-foreground shadow-[0_24px_64px_-16px_rgb(8_22_42/0.35)] backdrop:bg-[#0b2429]/45 backdrop:backdrop-blur-[2px]"
    >
      <form onSubmit={submit}>
        <div className="px-5 pb-5 pt-5">
          <h2 id={titleId} className="text-[16px] font-semibold tracking-[-0.012em]">
            {title}
          </h2>
          {description ? <div className="mt-1.5 text-sm leading-relaxed text-muted">{description}</div> : null}
          {children ? <div className="mt-5">{children}</div> : null}
        </div>
        <div className="flex justify-end gap-2 border-t border-line bg-sunken/40 px-5 py-3.5">
          <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant={tone} busy={busy}>
            {confirm}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
