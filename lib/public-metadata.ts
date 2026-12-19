import type { Metadata } from "next";

/**
 * Métadonnées partagées par les pages publiques : un titre lisible dans
 * l'onglet, une description, et les cartes de partage (Open Graph, Twitter)
 * que les réseaux affichent quand une campagne ou un événement est partagé.
 */
export function publicPageMetadata({
  title,
  description,
}: {
  title: string;
  description: string;
}): Metadata {
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      siteName: "Actyl",
      type: "website",
      locale: "fr_FR",
    },
    twitter: {
      card: "summary",
      title,
      description,
    },
  };
}
