export function contactHref(id: string) {
  return `/contacts/${encodeURIComponent(id)}`;
}

export function contactRelationsHref(id: string) {
  return `${contactHref(id)}/relations`;
}
