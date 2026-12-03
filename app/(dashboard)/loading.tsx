export default function DashboardLoading() {
  return (
    <div role="status" aria-label="Chargement de la page" className="px-4 pb-6 pt-16 sm:px-6 md:pt-5">
      <span className="sr-only">Chargement de la page…</span>
      <div aria-hidden className="motion-safe:animate-pulse">
        <div className="mb-5 h-8 w-64 max-w-full rounded-lg bg-elev" />
        <div className="space-y-2.5">
          {Array.from({ length: 8 }, (_, index) => (
            <div key={index} className="h-10 rounded-lg bg-hover" style={{ opacity: 1 - index * 0.1 }} />
          ))}
        </div>
      </div>
    </div>
  );
}
