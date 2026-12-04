import { ContactSidePanel } from "@/components/contacts/contact-side-panel";

export default function ContactPanelLayout({ children }: { children: React.ReactNode }) {
  return <ContactSidePanel>{children}</ContactSidePanel>;
}
