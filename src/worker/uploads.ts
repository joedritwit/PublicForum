export const MAX_IMAGE_BYTES = 5 * 1024 * 1024
export const MAX_ATTACHMENTS = 4

export type ImageKind = {
  mime: 'image/jpeg' | 'image/png' | 'image/webp'
  ext: 'jpg' | 'png' | 'webp'
}

/** Trust only the bytes, never the declared Content-Type. */
export function imageKind(bytes: Uint8Array): ImageKind | null {
  if (
    bytes.length > 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  )
    return { mime: 'image/jpeg', ext: 'jpg' }
  if (
    bytes.length > 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  )
    return { mime: 'image/png', ext: 'png' }
  if (
    bytes.length > 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  )
    return { mime: 'image/webp', ext: 'webp' }
  return null
}

/**
 * The composer re-encodes photos in the browser, which drops EXIF. Anything
 * that still carries a JPEG APP1 block (Exif or XMP, both of which can hold
 * GPS coordinates) is refused as a backstop.
 */
export function jpegHasCameraMetadata(bytes: Uint8Array): boolean {
  let i = 2
  let guard = 0
  while (i + 3 < bytes.length && guard < 2048) {
    guard += 1
    if (bytes[i] !== 0xff) return false
    let marker = bytes[i + 1]!
    if (marker === 0xff) {
      i += 1
      continue
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      i += 2
      continue
    }
    if (marker === 0xda || marker === 0xd9) return false
    const length = (bytes[i + 2]! << 8) | bytes[i + 3]!
    if (length < 2) return false
    if (marker === 0xe1) return true
    i += 2 + length
  }
  return false
}

/** PNG eXIf chunks and GPS text chunks carry the same location metadata. */
export function pngHasCameraMetadata(bytes: Uint8Array): boolean {
  let offset = 8
  let guard = 0
  while (offset + 8 <= bytes.length && guard < 2048) {
    guard += 1
    const length =
      (bytes[offset]! << 24) |
      (bytes[offset + 1]! << 16) |
      (bytes[offset + 2]! << 8) |
      bytes[offset + 3]!
    if (length < 0 || offset + 12 + length > bytes.length) return false
    const type = String.fromCharCode(
      bytes[offset + 4]!,
      bytes[offset + 5]!,
      bytes[offset + 6]!,
      bytes[offset + 7]!,
    )
    if (type === 'eXIf') return true
    if (type === 'tEXt' || type === 'iTXt') {
      const chunk = bytes.subarray(offset + 8, offset + 8 + length)
      const text = new TextDecoder('latin1').decode(chunk)
      if (text.includes('GPS') || text.includes('XML:com.adobe.xmp')) return true
    }
    if (type === 'IEND') return false
    offset += 12 + length
  }
  return false
}

export function uploadKey(userId: string, ext: string): string {
  const owner = userId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'member'
  return `${owner}/${crypto.randomUUID()}.${ext}`
}

/** Delete this user's uploads that were never attached to a post. */
export async function sweepPendingUploads(
  db: D1Database,
  files: R2Bucket | undefined,
  userId: string,
): Promise<void> {
  const cutoff = Date.now() - 24 * 3_600_000
  const stale = await db
    .prepare(
      'SELECT id, r2_key FROM attachments WHERE uploader_id = ? AND post_id IS NULL AND created_at < ? LIMIT 20',
    )
    .bind(userId, cutoff)
    .all<{ id: string; r2_key: string }>()
  if (!stale.results.length) return
  if (files) {
    for (const row of stale.results) {
      try {
        await files.delete(row.r2_key)
      } catch {
        // Best effort; the row is removed either way.
      }
    }
  }
  const placeholders = stale.results.map(() => '?').join(',')
  await db
    .prepare(`DELETE FROM attachments WHERE id IN (${placeholders})`)
    .bind(...stale.results.map((row) => row.id))
    .run()
}
