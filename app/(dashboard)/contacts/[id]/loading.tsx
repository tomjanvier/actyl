export default function ContactLoading() {
  return (
    <div role="status" className="space-y-5 px-4 pb-5 pt-14 sm:px-7 md:pt-6">
      <p className="sr-only">Chargement de la fiche…</p>
      <div aria-hidden className="h-10 w-48 rounded-lg bg-elev motion-safe:animate-pulse" />
      <div aria-hidden className="h-28 rounded-xl bg-elev motion-safe:animate-pulse" />
    </div>
  );
}
