import { MessageSquarePlus } from "lucide-react";
import { Button } from "@/components/ui/button";

export function PublicSupport() {
  return (
    <>
      <Button
        type="button"
        popoverTarget="actyl-public-support"
        className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-4 z-40 h-11 rounded-full px-4 shadow-lg shadow-black/15 sm:bottom-6 sm:right-6"
      >
        <MessageSquarePlus aria-hidden="true" />
        Un souci ?
      </Button>
      <section
        id="actyl-public-support"
        popover="auto"
        aria-labelledby="actyl-public-support-title"
        className="public-support-panel fixed inset-auto bottom-[calc(4.5rem+env(safe-area-inset-bottom))] right-4 m-0 w-80 max-w-[calc(100%-2rem)] rounded-xl border border-line bg-raised p-4 text-fg shadow-xl sm:right-6"
      >
        <h2 id="actyl-public-support-title" className="text-sm font-semibold">Besoin d’aide avec Actyl ?</h2>
        <p className="mt-1 text-[13px] leading-relaxed text-mut">Tu peux écrire à l’équipe même si tu n’arrives pas à te connecter.</p>
        <Button asChild size="sm" className="mt-3">
          <a href="mailto:help@plaidact.org?subject=Aide%20Actyl">Écrire au support</a>
        </Button>
      </section>
    </>
  );
}
