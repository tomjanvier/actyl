/** Retire the opaque iframe collector: its null origin is refused by TomStats. */
export async function GET() {
  return new Response(null, { status: 410, headers: {
    "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow",
  } });
}
