import type { Metadata } from "next";
import { Toaster } from "sonner";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Actyl", template: "%s · Actyl" },
  description:
    "Actyl, CRM de plaidoyer développé par l’association PLAID·ACT. Découvrez l’outil sur plaidact.org.",
  applicationName: "Actyl",
  icons: {
    icon: [
      { url: "/brand/actyl-clair-icone.svg", media: "(prefers-color-scheme: light)" },
      { url: "/brand/actyl-sombre-icone.svg", media: "(prefers-color-scheme: dark)" },
    ],
    apple: "/brand/actyl-clair-icone.svg",
  },
  manifest: "/manifest.webmanifest",
};

const themeScript = `(function(){try{var t=localStorage.getItem("actyl_theme");if(t==="dark"){document.documentElement.classList.add("dark")}else{document.documentElement.classList.remove("dark")}}catch(e){document.documentElement.classList.remove("dark")}})()`;

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <script defer src="/rybbit.js" />
      </head>
      <body className="min-h-screen bg-canvas font-sans text-fg antialiased">
        {children}
        <Toaster
          position="bottom-right"
          toastOptions={{
            className: "!bg-raised !text-fg !border !border-line",
            style: {
              background: "var(--raised)",
              border: "1px solid var(--line)",
              color: "var(--fg)",
            },
          }}
        />
      </body>
    </html>
  );
}
