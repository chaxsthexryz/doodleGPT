import { useEffect, useRef, useState } from 'react'
import '../styles/dialogs.css'
import { trackError } from '../utils/analytics'
import { downloadBlob } from '../utils/wetInkExport'
import { CannotRecord, recordWetInk, videoSeconds, type WetVideoPage } from '../utils/wetInkVideo'
import { DialogFrame } from './DownloadDialog'
import { Button } from './ui/Button'
import { toast } from './ui/Toast'

/** Records the page as soon as it opens and saves the clip. Closing it cancels. */
export default function WetInkVideoDialog({
  name,
  getPage,
  onClose,
}: {
  /** File name without the extension. */
  name: string
  /** The page to record, or null while its handwriting is still loading. */
  getPage: () => Promise<WetVideoPage | null>
  onClose: () => void
}) {
  const [pct, setPct] = useState<number | null>(null)
  const [seconds, setSeconds] = useState(0)
  const [problem, setProblem] = useState('')
  const latest = useRef({ name, getPage, onClose })
  latest.current = { name, getPage, onClose }

  useEffect(() => {
    const stop = new AbortController()
    const run = async () => {
      try {
        let page = await latest.current.getPage()
        while (!page && !stop.signal.aborted) {
          await new Promise((resolve) => setTimeout(resolve, 200))
          page = await latest.current.getPage()
        }
        if (!page || stop.signal.aborted) return
        setSeconds(Math.ceil(videoSeconds(page)))
        const { blob, ext } = await recordWetInk(page, { signal: stop.signal, onProgress: setPct })
        if (stop.signal.aborted) return
        downloadBlob(blob, `${latest.current.name}.${ext}`)
        toast('Downloaded video')
        latest.current.onClose()
      } catch (error) {
        if (stop.signal.aborted) return
        if (error instanceof CannotRecord) setProblem(error.message)
        else {
          trackError('wet_ink_video', error)
          setProblem('The video could not be saved. Please try again.')
        }
      }
    }
    void run()
    return () => stop.abort()
  }, [])

  return (
    <DialogFrame open onClose={onClose} closeOnScrim={false} title="Save as video">
      <div className="dlg-body">
        {problem ? (
          <p role="alert">{problem}</p>
        ) : (
          <>
            <div className="dl-progress">
              <div className="dl-progress-row">
                <span role="status">{pct === null ? 'Getting the ink ready' : 'Recording the ink'}</span>
                <span className="dlg-num">{pct ?? 0}%</span>
              </div>
              <div
                className="dlg-bar"
                role="progressbar"
                aria-label="Video export"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={pct ?? 0}
              >
                <i style={{ width: `${pct ?? 0}%` }} />
              </div>
            </div>
            <p className="dlg-hint">
              {seconds ? `The video is about ${seconds} seconds long. ` : ''}Keep this page open until it is saved.
            </p>
          </>
        )}
      </div>
      <footer className="dlg-foot">
        <Button tone="ghost" className="dlg-btn-outline" onClick={onClose}>
          {problem ? 'Close' : 'Cancel'}
        </Button>
      </footer>
    </DialogFrame>
  )
}
