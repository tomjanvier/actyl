"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { SlideOver } from "@/components/ui/dialog";

export function ContactSidePanel({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [open, setOpen] = useState(true);
  const closeRequested = useRef(false);
  const trigger = useRef<HTMLElement | null>(null);

  return (
    <SlideOver
      title="Fiche contact"
      open={open}
      onOpenAutoFocus={() => {
        const active = document.activeElement;
        if (active instanceof HTMLElement && active !== document.body) trigger.current = active;
      }}
      onOpenChange={(next) => {
        if (next) return;
        closeRequested.current = true;
        setOpen(false);
      }}
      onCloseAutoFocus={() => {
        const element = trigger.current;
        if (element?.isConnected) element.focus({ preventScroll: true });
        if (closeRequested.current) router.back();
      }}
    >
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
    </SlideOver>
  );
}
