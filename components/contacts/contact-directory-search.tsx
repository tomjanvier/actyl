"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { EntityAvatar } from "@/components/ui/badge";
import { SearchField } from "@/components/ui/filter-bar";
import { cn, fullName } from "@/lib/utils";
import type { ContactCard } from "@/components/contacts/types";

type Suggestions = { query: string; rows: ContactCard[]; failed?: boolean };

export function ContactDirectorySearch({ initialQuery, onOpen }: {
  initialQuery: string;
  onOpen: (id: string) => void;
}) {
  const [value, setValue] = useState(initialQuery);
  const [expanded, setExpanded] = useState(false);
  const [highlighted, setHighlighted] = useState(-1);
  const [suggestions, setSuggestions] = useState<Suggestions>();
  const query = value.trim();
  const open = expanded && query.length >= 2 && query.length <= 100;
  const result = suggestions?.query === query ? suggestions : undefined;
  const rows = result?.rows ?? [];
  const activeId = open && rows[highlighted] ? `contact-suggestion-${rows[highlighted].id}` : undefined;

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q: query, scope: "directory" });
        const response = await fetch(`/api/contacts/lookup?${params}`, { signal: controller.signal });
        if (!response.ok) throw new Error();
        const data = await response.json() as { rows: ContactCard[] };
        if (!controller.signal.aborted) setSuggestions({ query, rows: data.rows });
      } catch {
        if (!controller.signal.aborted) setSuggestions({ query, rows: [], failed: true });
      }
    }, 220);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, query]);

  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView({ block: "nearest" });
  }, [activeId]);

  function select(contact: ContactCard) {
    setExpanded(false);
    setHighlighted(-1);
    onOpen(contact.id);
  }

  return (
    <div className="relative min-w-0 flex-1 sm:max-w-sm">
      <SearchField
        id="contacts-search"
        name="q"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? "contact-search-results" : undefined}
        aria-activedescendant={activeId}
        value={value}
        autoComplete="off"
        placeholder="Nom, fonction ou organisation…"
        label="Rechercher dans le répertoire"
        hint="/"
        width="w-full"
        onFocus={() => setExpanded(true)}
        onBlur={() => { setExpanded(false); setHighlighted(-1); }}
        onValueChange={(next) => {
          setValue(next);
          setHighlighted(-1);
          setExpanded(true);
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Escape" && open) {
            event.preventDefault();
            setExpanded(false);
            setHighlighted(-1);
          }
          if ((event.key === "ArrowDown" || event.key === "ArrowUp") && rows.length) {
            event.preventDefault();
            setExpanded(true);
            setHighlighted((index) => event.key === "ArrowDown"
              ? (index + 1) % rows.length
              : (index <= 0 ? rows.length - 1 : index - 1));
          }
          if (event.key === "Enter" && open && rows[highlighted]) {
            event.preventDefault();
            select(rows[highlighted]);
          }
        }}
      />
      {open && (
        <div className="contact-search-results absolute inset-x-0 top-full z-30 mt-1.5 overflow-hidden rounded-xl border border-line bg-raised shadow-lg">
          <ul id="contact-search-results" role="listbox" aria-label="Suggestions de contacts" className="max-h-72 overflow-y-auto p-1">
            {rows.map((contact, index) => (
              <li
                id={`contact-suggestion-${contact.id}`}
                key={contact.id}
                role="option"
                aria-selected={highlighted === index}
                onPointerDown={(event) => event.preventDefault()}
                onClick={() => select(contact)}
                className={cn("flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 hover:bg-hover", highlighted === index && "bg-hover")}
              >
                <span aria-hidden="true" className="flex shrink-0">
                  <EntityAvatar size="sm" name={fullName(contact)} color={contact.avatarColor} photoUrl={contact.photoUrl} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium text-fg">{fullName(contact)}</span>
                  <span className="block truncate text-xs text-faint">
                    {[contact.title, contact.institution].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <ArrowUpRight aria-hidden="true" className="size-3.5 text-faint" />
              </li>
            ))}
          </ul>
          {!rows.length && (
            <p role="status" className="px-3 pb-2.5 text-xs text-mut">
              {result?.failed ? "Suggestions indisponibles. Entrée lance la recherche complète." : result ? "Aucune suggestion. Entrée lance la recherche complète." : "Recherche de contacts…"}
            </p>
          )}
          {rows.length > 0 && (
            <p className="border-t border-linesoft px-3 py-1.5 text-xs text-faint">Entrée lance la recherche complète si aucune suggestion n’est sélectionnée.</p>
          )}
        </div>
      )}
    </div>
  );
}
