"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";

const CommandMenuContent = dynamic(
  () => import("./command-menu-content").then((module) => module.CommandMenuContent),
  { loading: () => <span role="status" className="sr-only">Ouverture de la recherche…</span> },
);

export function CommandMenu({
  trigger,
  presidentialEnabled = false,
  listShortcuts = [],
}: {
  trigger: React.ReactNode;
  presidentialEnabled?: boolean;
  listShortcuts?: Array<{ id: string; name: string }>;
}) {
  const [open, setOpen] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);
  const returnFocus = useRef<HTMLElement | null>(null);
  const rememberFocus = () => {
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  };
  const restoreFocus = useCallback((event: Event) => {
    event.preventDefault();
    if (returnFocus.current?.isConnected) returnFocus.current.focus();
  }, []);
  const toggle = useCallback(() => {
    setHasOpened(true);
    setOpen((current) => !current);
  }, []);

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (!open) rememberFocus();
        toggle();
      }
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, [toggle, open]);

  return (
    <>
      <span onClick={() => { rememberFocus(); setHasOpened(true); setOpen(true); }} className="contents">
        {trigger}
      </span>
      {hasOpened && (
        <CommandMenuContent
          open={open}
          onOpenChange={setOpen}
          onCloseAutoFocus={restoreFocus}
          presidentialEnabled={presidentialEnabled}
          listShortcuts={listShortcuts}
        />
      )}
    </>
  );
}
