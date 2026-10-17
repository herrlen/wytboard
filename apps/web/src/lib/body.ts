/** Ergebnis von readJson bei zu großem Body */
export const TOO_LARGE = Symbol("too_large");

/** Größe aus Content-Length vorab prüfen, damit zu große Anfragen gar nicht erst gelesen werden. */
export function tooLarge(request: Request, max: number): boolean {
  const length = Number(request.headers.get("content-length"));
  return Number.isFinite(length) && length > max;
}

/**
 * Body höchstens `max` Bytes lesen – auch ohne Content-Length (Chunked Encoding): Der Stream wird
 * abgebrochen, sobald mehr kommt. null = zu groß.
 */
export async function readBody(request: Request, max: number): Promise<Uint8Array | null> {
  if (tooLarge(request, max)) return null;
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

/** JSON-Body mit Größengrenze: TOO_LARGE, sonst der geparste Wert (null bei kaputtem JSON). */
export async function readJson(request: Request, max: number): Promise<unknown> {
  const bytes = await readBody(request, max);
  if (!bytes) return TOO_LARGE;
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}
