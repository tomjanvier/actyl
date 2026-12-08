"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useParams, useRouter } from "next/navigation";
import { SlideOver } from "@/components/ui/dialog";
import { EntityAvatar } from "@/components/ui/badge";
import { contactHref } from "@/lib/contact-links";
import { fullName } from "@/lib/utils";
import type { ContactCard } from "@/components/contacts/types";

type Selection = { id: string; contact?: ContactCard };
type LoadedPanel = { id: string };
const PanelContext = createContext<{
  openContact: (selection: Selection) => void;
  register: (panel: LoadedPanel) => () => void;
  host: HTMLDivElement | null;
} | null>(null);

export function useContactPanel() {
  const context = useContext(PanelContext);
  if (!context) throw new Error("Contact panel provider missing");
  return context;
}

// The shell belongs to the directory, so opening never waits for a route response.
// Only the already-authorized directory summary is shown before the server checks access.
export function ContactPanelProvider({ children, profile }: { children: React.ReactNode; profile: React.ReactNode }) {
  const router = useRouter();
  const [selection, setSelection] = useState<Selection | null>(null);
  const [loaded, setLoaded] = useState<LoadedPanel | null>(null);
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const [closing, setClosing] = useState(false);
  const trigger = useRef<HTMLElement | null>(null);
  const origin = useRef("/contacts");
  const cancelled = useRef<string | null>(null);
  const closeNavigation = useRef<(() => void) | null>(null);

  const register = useCallback((panel: LoadedPanel) => {
    if (cancelled.current !== panel.id) setClosing(false);
    setLoaded(panel);
    setSelection(current => current?.id === panel.id ? null : current);
    return () => setLoaded(current => current?.id === panel.id ? null : current);
  }, []);

  const openContact = useCallback((next: Selection) => {
    const active = document.activeElement;
    if (active instanceof HTMLElement) trigger.current = active;
    origin.current = window.location.pathname + window.location.search;
    closeNavigation.current = null;
    cancelled.current = null;
    performance.clearMarks("actyl-contact-open");
    performance.mark("actyl-contact-open");
    setClosing(false);
    setSelection(next);
    router.push(contactHref(next.id), { scroll: false });
  }, [router]);

  useEffect(() => {
    const onPopState = () => {
      cancelled.current = selection?.id ?? null;
      setSelection(null);
      setClosing(false);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [selection]);

  const active = selection ?? loaded;
  const contact = selection?.contact;
  const ready = loaded && (!selection || loaded.id === selection.id);

  return (
    <PanelContext.Provider value={{ openContact, register, host }}>
      {children}
      {profile}
      <SlideOver
        title="Fiche contact"
        open={!!active && !closing}
        onOpenAutoFocus={() => {
          const element = document.activeElement;
          if (element instanceof HTMLElement && element !== document.body) trigger.current = element;
        }}
        onOpenChange={next => {
          if (next) return;
          cancelled.current = active?.id ?? null;
          setClosing(true);
          if (selection && !ready) {
            // Supersede an in-flight navigation, so a late response cannot reopen the panel.
            cancelled.current = selection.id;
            router.replace(origin.current, { scroll: false });
            setSelection(null);
          } else {
            closeNavigation.current = () => router.back();
          }
        }}
        onCloseAutoFocus={event => {
          event.preventDefault();
          if (trigger.current?.isConnected) trigger.current.focus({ preventScroll: true });
          const navigate = closeNavigation.current;
          closeNavigation.current = null;
          navigate?.();
        }}
      >
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div ref={setHost} hidden={!ready} />
          {!ready && (
            <div className="space-y-5 px-4 pb-5 pt-6 sm:px-7">
              {contact && (
                <div className="flex items-center gap-3 pr-12">
                  <EntityAvatar name={fullName(contact)} color={contact.avatarColor} photoUrl={contact.photoUrl} size="lg" />
                  <div><h2 className="text-lg font-semibold text-fg">{fullName(contact)}</h2>
                    <p className="text-sm text-mut">{[contact.title, contact.institution].filter(Boolean).join(" · ")}</p>
                  </div>
                </div>
              )}
              <p role="status" className="text-sm text-faint">Chargement de la fiche…</p>
              <div aria-hidden className="h-28 rounded-xl bg-elev motion-safe:animate-pulse" />
            </div>
          )}
        </div>
      </SlideOver>
    </PanelContext.Provider>
  );
}

// Keep the intercepted server content in the same shell, without replaying its entrance.
export function ContactSidePanel({ children }: { children: React.ReactNode }) {
  const { register, host } = useContactPanel();
  const { id } = useParams<{ id: string }>();
  useLayoutEffect(() => register({ id }), [id, register]);
  return host ? createPortal(children, host) : null;
}
