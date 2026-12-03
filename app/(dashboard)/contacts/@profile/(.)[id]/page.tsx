import { Suspense } from "react";
import { ContactDetail } from "@/components/contacts/contact-detail";
import { ContactSidePanel } from "@/components/contacts/contact-side-panel";

export default async function ContactPanelPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <ContactSidePanel>
      <Suspense fallback={<p role="status" className="p-6 text-sm text-faint">Chargement de la fiche…</p>}>
        <ContactDetail id={id} inPanel />
      </Suspense>
    </ContactSidePanel>
  );
}
