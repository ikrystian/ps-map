/**
 * Odpowiedź z plikiem dla /api/files i /api/uploads.
 *
 * Bez jawnego `Content-Length` Next wysyła ciało jako `Transfer-Encoding: chunked`,
 * a bez obsługi `Range` Facebook i inne serwisy często w ogóle nie pobierają obrazków.
 * Obsługujemy pojedynczy zakres bajtów; wielozakresowe i błędne nagłówki ignorujemy
 * i oddajemy cały plik (RFC 9110 na to pozwala).
 */

type ByteRange = { start: number; end: number }

function parseRange(header: string | null, size: number): ByteRange | "unsatisfiable" | null {
  const match = header?.trim().match(/^bytes=(\d*)-(\d*)$/)
  if (!match) return null

  const [, from, to] = match
  if (!from && !to) return null

  // `bytes=-500` — ostatnie 500 bajtów
  if (!from) {
    const suffix = Number(to)
    if (suffix === 0 || size === 0) return "unsatisfiable"
    return { start: Math.max(size - suffix, 0), end: size - 1 }
  }

  const start = Number(from)
  if (to && Number(to) < start) return null
  if (start >= size) return "unsatisfiable"
  return { start, end: to ? Math.min(Number(to), size - 1) : size - 1 }
}

export function fileResponse(
  request: Request,
  file: Buffer,
  headers: Record<string, string>
): Response {
  const size = file.length
  // Nie wysyłamy ETag ani Last-Modified, więc żaden `If-Range` nie może pasować — wtedy cały plik.
  const range = request.headers.has("if-range")
    ? null
    : parseRange(request.headers.get("range"), size)

  if (range === "unsatisfiable") {
    // Bez Cache-Control z `headers` — błędu nie wolno zapisać w cache na rok.
    return new Response(null, {
      status: 416,
      headers: { "Accept-Ranges": "bytes", "Content-Range": `bytes */${size}`, "Content-Length": "0" },
    })
  }

  const body = range ? file.subarray(range.start, range.end + 1) : file

  return new Response(body as BodyInit, {
    status: range ? 206 : 200,
    headers: {
      ...headers,
      "Accept-Ranges": "bytes",
      "Content-Length": String(body.length),
      ...(range ? { "Content-Range": `bytes ${range.start}-${range.end}/${size}` } : {}),
    },
  })
}
