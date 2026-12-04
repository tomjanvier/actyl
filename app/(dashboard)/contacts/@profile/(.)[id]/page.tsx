import { Suspense } from "react";
import { ContactDetail } from "@/components/contacts/contact-detail";
import ContactLoading from "@/app/(dashboard)/contacts/[id]/loading";

export default async function ContactPanelPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<ContactLoading />}>
      <ContactDetail id={id} inPanel />
    </Suspense>
  );
}
