import { ContactDetail } from "@/components/contacts/contact-detail";

export const metadata = { title: "Fiche contact" };

export default async function ContactPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ContactDetail id={id} />;
}
