export default function ContactsLayout({ children, profile }: LayoutProps<"/contacts">) {
  return <>{children}{profile}</>;
}
