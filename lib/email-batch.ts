// Les envois immédiats doivent rester bornés et ne jamais tronquer l’audience.
export const EMAIL_BATCH_LIMIT = 500;
export const EMAIL_BATCH_ERROR = `Cette audience dépasse ${EMAIL_BATCH_LIMIT} destinataires. Affinez le segment avant l’envoi ; aucun email n’a été envoyé.`;

// Limite la pression sur le fournisseur et la base pour une requête donnée.
export const EMAIL_CONCURRENCY = 5;

/** Conserve tous les résultats, même si une opération échoue ou lève une erreur. */
export async function settleEmailBatch<T, R>(
  items: readonly T[],
  send: (item: T) => Promise<R>,
): Promise<PromiseSettledResult<R>[]> {
  const results: PromiseSettledResult<R>[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next++;
      try {
        results[index] = { status: "fulfilled", value: await send(items[index]!) };
      } catch (reason) {
        results[index] = { status: "rejected", reason };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(EMAIL_CONCURRENCY, items.length) }, worker));
  return results;
}
