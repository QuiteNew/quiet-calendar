import { Capacitor } from '@capacitor/core'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'

/** Base64 of `bytes`, which is how the Android app writes binary files. */
function base64(bytes: Uint8Array): string {
  let text = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return btoa(text)
}

/**
 * Saves a file, as text or as bytes. The browser downloads it; the Android
 * app writes it to its cache and opens the share sheet, so it can go to
 * Files, Drive or a chat.
 */
export async function saveFile(
  content: string | Uint8Array,
  name: string,
  type: string,
) {
  if (Capacitor.isNativePlatform()) {
    const { uri } = await Filesystem.writeFile({
      path: name,
      directory: Directory.Cache,
      ...(typeof content === 'string'
        ? { data: content, encoding: Encoding.UTF8 }
        : { data: base64(content) }),
    })
    await Share.share({ title: name, files: [uri] })
    return
  }
  const url = URL.createObjectURL(new Blob([content as BlobPart], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
}

/** Whether saving stopped because the share sheet was closed, which is fine. */
export const wasCancelled = (e: unknown) =>
  String(e).toLowerCase().includes('cancel')
