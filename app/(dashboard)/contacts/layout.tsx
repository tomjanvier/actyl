import { ContactPanelProvider } from "@/components/contacts/contact-side-panel";

export default function ContactsLayout({ children, profile }: LayoutProps<"/contacts">) {
  return <ContactPanelProvider profile={profile}>{children}</ContactPanelProvider>;
}
