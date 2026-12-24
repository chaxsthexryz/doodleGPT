import { trackError } from './analytics'

/** True when the browser's share menu takes files of this type. */
export const canShareFile = (file: File): boolean =>
  typeof navigator.share === 'function' && Boolean(navigator.canShare?.({ files: [file] }))

/** Opens the share menu. 'late' means the browser wants a fresh tap, because making the file took too long. */
export async function shareFile(file: File): Promise<'shared' | 'cancelled' | 'late' | 'failed'> {
  try {
    await navigator.share({ files: [file] })
  } catch (error) {
    const name = (error as Error | null)?.name
    if (name === 'AbortError') return 'cancelled'
    if (name === 'NotAllowedError') return 'late'
    trackError('share_failed', error)
    return 'failed'
  }
  window.dispatchEvent(new CustomEvent('tackii:export-complete', { detail: 'share' }))
  return 'shared'
}
