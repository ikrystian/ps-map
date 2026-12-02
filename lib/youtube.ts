/**
 * Id filmu z linku YouTube (watch?v=, youtu.be/, embed/, v/, u/x/) albo null, gdy link nie pasuje.
 * Wspólne dla profilu publicznego i panelu eksperta — panel zapowiada, że film zastąpi okładkę,
 * więc musi stosować dokładnie tę samą regułę co strona, która ją ukrywa.
 */
export function getYouTubeVideoId(url?: string | null): string | null {
  if (!url) return null
  const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/
  const match = url.match(regExp)
  return match && match[2].length === 11 ? match[2] : null
}
