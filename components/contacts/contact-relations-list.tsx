import { ContactIntentLink } from "@/components/contacts/contact-intent-link";
import { ChevronRight } from "lucide-react";
import { EntityAvatar } from "@/components/ui/badge";
import type { ContactLink } from "@/components/contacts/types";
import { contactHref } from "@/lib/contact-links";
import { fullName } from "@/lib/utils";

export function ContactRelationsList({ links, empty }: { links: ContactLink[]; empty: string }) {
  if (!links.length) return <p className="text-sm text-faint">{empty}</p>;

  return (
    <ul className="grid gap-2 sm:grid-cols-2">
      {links.map(({ key, contact, label }) => {
        const details = [contact.title === label ? null : contact.title, contact.institution].filter(Boolean).join(" · ");
        return (
          <li key={key} className="min-w-0">
            <ContactIntentLink
              href={contactHref(contact.id)}
              className="flex h-full items-center gap-3 rounded-lg border border-line bg-elev px-3 py-2.5 hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <span aria-hidden="true" className="flex shrink-0">
                <EntityAvatar name={fullName(contact)} color={contact.avatarColor} photoUrl={contact.photoUrl} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block break-words text-sm font-medium text-fg">{fullName(contact)}</span>
                <span className="block break-words text-xs text-mut">{label}</span>
                {details && <span className="mt-0.5 block break-words text-xs text-faint">{details}</span>}
              </span>
              <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden="true" />
            </ContactIntentLink>
          </li>
        );
      })}
    </ul>
  );
}
