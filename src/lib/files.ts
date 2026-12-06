export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 5000)
}

/**
 * Shares a set of files at once, or downloads a single bundle when the phone has
 * no share sheet. Returns 'shared' or 'downloaded' so callers can word the toast.
 */
export async function shareOrBundle(
  files: Array<{ name: string; blob: Blob }>,
  title: string,
  bundle: { blob: Blob; filename: string },
): Promise<'shared' | 'downloaded'> {
  if (files.length > 0 && typeof navigator.share === 'function' && typeof navigator.canShare === 'function') {
    const payload = files.map((file) => new File([file.blob], file.name, { type: file.blob.type || 'image/png' }))
    if (navigator.canShare({ files: payload })) {
      try {
        await navigator.share({ files: payload, title })
        return 'shared'
      } catch (error) {
        // She closed the share sheet: not an error, and do not also download.
        if (error instanceof DOMException && error.name === 'AbortError') return 'shared'
      }
    }
  }
  downloadBlob(bundle.blob, bundle.filename)
  return 'downloaded'
}

/** Uses the native share sheet (WhatsApp, Drive, ...) when the browser has one. */
export async function shareOrDownload(blob: Blob, filename: string, title: string): Promise<void> {
  const file = new File([blob], filename, { type: blob.type })
  const canShare = typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })
  if (typeof navigator.share === 'function' && canShare) {
    try {
      await navigator.share({ files: [file], title })
      return
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
    }
  }
  downloadBlob(blob, filename)
}
