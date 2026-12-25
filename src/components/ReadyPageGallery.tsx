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
  onOpen: () => void
  onClose: () => void
  pen: ReadyPen
  /** Settings a ready-made page leaves as they are. */
  style: WetSheetStyle
  /** Percent of the handwriting model downloaded, while its first download runs. */
  handPct: number | null
  /** Gets the finished page and the fixed id of the ready-made page it came from. */
  onReady: (page: WetStudioPage, id: string) => void
}

/** The templates: under the text field plus a See all dialog on wide screens, the content of the dock's sheet on phones. */
export default function ReadyPageGallery({ open, onOpen, onClose, pen, style, handPct, onReady }: ReadyPageGalleryProps) {
  const phone = usePhone()
  const [busyId, setBusyId] = useState<string | null>(null)
  const jobRef = useRef<object | null>(null)
  const listRef = useRef<HTMLUListElement>(null)
  // The page on screen may change while the pen writes.
  const onReadyRef = useRef(onReady)
  onReadyRef.current = onReady

  // Closing the dialog or the sheet drops the page still being made.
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
      if (!page || stopped()) return
      onReadyRef.current(page, ready.id)
      setBusyId(null)
    } catch (error) {
      trackError('ready_page', error)
      if (stopped()) return
      setBusyId(null)
      toast('Could not open that template. Please try again.', 'error')
    }
  }

  // The moving row under the editor is plain HTML outside React (madePictures.ts). Its pictures open the same templates;
  // they get no focus of their own, because every one of them is in the list here.
  const fromRowRef = useRef((_id: string) => {})
  fromRowRef.current = (id) => {
    const ready = READY_PAGES.find((p) => p.id === id)
    if (!ready) return
    document.querySelector('.ed-card')?.scrollIntoView({ block: 'start' })
    if (phone) onOpen()
    void pick(ready)
    // Once the sheet is up, brings the picked template into view in its list.
    window.setTimeout(() => {
      const card = listRef.current?.querySelector('[aria-busy="true"]')
      const box = card?.closest('.ready-side-list, .dock-scroll')
      if (card && box) box.scrollTop += card.getBoundingClientRect().top - box.getBoundingClientRect().top - 12
    }, 60)
  }
  useEffect(() => {
    const row = document.querySelector('.made-strip')
    const onClick = (e: Event) => {
      const id = (e.target as Element).closest('img')?.getAttribute('src')?.match(/([\w-]+)\.webp$/)?.[1]
      if (id) fromRowRef.current(id)
    }
    row?.addEventListener('click', onClick)
    return () => row?.removeEventListener('click', onClick)
  }, [])

  const wait = (id: string) =>
    busyId === id && (
      <span className="ready-wait" role="status">
        {handPct === null ? 'Opening…' : `Loading pen ${handPct}%`}
      </span>
    )
  const list = (
    <ul ref={listRef} className="ready-list" aria-label="Templates">
      {READY_PAGES.map((p) => (
        <li key={p.id}>
          <button type="button" className="ready-pic" aria-label={`${p.label}, ${p.kind}`} aria-busy={busyId === p.id} disabled={busyId !== null} onClick={() => void pick(p)}>
            <img
              src={readyPreview(p.id)}
              alt=""
              loading="lazy"
              decoding="async"
              draggable={false}
              style={{ aspectRatio: pen.aspect({ style: { ...style, canvasSize: p.size }, bgMode: 'paper', bgPhoto: null }) }}
            />
            {wait(p.id)}
          </button>
        </li>
      ))}
    </ul>
  )
  if (phone) return list
  return (
    <section className="ready-side" aria-label="Templates">
      <div className="ready-side-head">
        <h2>Templates</h2>
        <button type="button" onClick={onOpen}>
          See all
        </button>
      </div>
      <div className="ready-side-list">{list}</div>
      {createPortal(
        <DialogFrame open={open} onClose={onClose} title="Templates" description="Pick one, then change the words." className="ready-dialog">
          <ul className="ready-grid" aria-label="Templates">
            {READY_PAGES.map((p) => (
              <li key={p.id}>
                <button type="button" className="ready-card" aria-busy={busyId === p.id} disabled={busyId !== null} onClick={() => void pick(p)}>
                  <span className="ready-shot">
                    <img src={readyPreview(p.id)} alt="" decoding="async" draggable={false} />
                    {wait(p.id)}
                  </span>
                  <span className="ready-kind">{p.kind}</span>
                  <span className="ready-name">{p.label}</span>
                </button>
              </li>
            ))}
          </ul>
        </DialogFrame>,
        document.body
      )}
    </section>
  )
}
