import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { READY_PAGES, type ReadyPage } from '../data/readyPages'
import { trackError } from '../utils/analytics'
import { buildReadyPage, readyPreview, type ReadyPen } from '../utils/readyPageBuild'
import type { WetSheetStyle, WetStudioPage } from '../utils/wetSheet'
import { DialogFrame } from './DownloadDialog'
import { usePhone } from './ui/Dock'
import { toast } from './ui/Toast'
import '../styles/readyPages.css'

export interface ReadyPageGalleryProps {
  open: boolean
  onClose: () => void
  pen: ReadyPen
  /** Settings a ready-made page leaves as they are. */
  style: WetSheetStyle
  /** Percent of the handwriting model downloaded, while its first download runs. */
  handPct: number | null
  /** Gets the finished page and the fixed id of the ready-made page it came from. */
  onReady: (page: WetStudioPage, id: string) => void
}

/** All ready-made pages: a dialog on wide screens, the content of the dock's sheet on phones. Loaded when first opened. */
export default function ReadyPageGallery({ open, onClose, pen, style, handPct, onReady }: ReadyPageGalleryProps) {
  const phone = usePhone()
  const [busyId, setBusyId] = useState<string | null>(null)
  const jobRef = useRef<object | null>(null)
  // The page on screen may change while the pen writes.
  const onReadyRef = useRef(onReady)
  onReadyRef.current = onReady

  // Closing the gallery drops the page still being made.
  useEffect(() => {
    if (!open) return
    return () => {
      jobRef.current = null
      setBusyId(null)
    }
  }, [open])

  const pick = async (ready: ReadyPage) => {
    const job = {}
    jobRef.current = job
    const stopped = () => jobRef.current !== job
    setBusyId(ready.id)
    try {
      const page = await buildReadyPage(ready, style, pen, stopped)
      if (page && !stopped()) onReadyRef.current(page, ready.id)
    } catch (error) {
      trackError('ready_page', error)
      if (stopped()) return
      setBusyId(null)
      toast('Could not open that page. Please try again.', 'error')
    }
  }

  const grid = (
    <ul className="ready-grid" aria-label="Ready-made pages">
      {READY_PAGES.map((p) => (
        <li key={p.id}>
          <button type="button" className="ready-card" aria-busy={busyId === p.id} disabled={busyId !== null} onClick={() => void pick(p)}>
            <span className="ready-shot">
              <img src={readyPreview(p.id)} alt="" decoding="async" draggable={false} />
              {busyId === p.id && (
                <span className="ready-wait" role="status">
                  {handPct === null ? 'Opening…' : `Loading pen ${handPct}%`}
                </span>
              )}
            </span>
            <span className="ready-kind">{p.kind}</span>
            <span className="ready-name">{p.label}</span>
          </button>
        </li>
      ))}
    </ul>
  )
  if (phone) return grid
  return createPortal(
    <DialogFrame open={open} onClose={onClose} title="Ready-made pages" description="Pick one, then change the words." className="ready-dialog">
      {grid}
    </DialogFrame>,
    document.body
  )
}
