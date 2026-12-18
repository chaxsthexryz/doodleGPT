// Motion inspired by Motion Brew file-drop (MIT, (c) 2026 Md Eftakher) https://motion-brew.com/components/file-drop
import React, { useRef, useState, type DragEvent } from 'react'
import { CheckCircle2, FileArchive, Upload } from 'lucide-react'
import { DialogFrame } from './DownloadDialog'
import type { ModelState } from '../types/letter'

interface CustomModelModalProps {
  open: boolean
  handState: ModelState
  drawState: ModelState
  onClose: () => void
  onUploadModel: (target: 'hand' | 'sketch', file: File) => Promise<void>
}

export const CustomModelModal: React.FC<CustomModelModalProps> = ({
  open,
  handState,
  drawState,
  onClose,
  onUploadModel,
}) => {
  const [busy, setBusy] = useState<'hand' | 'sketch' | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [chosen, setChosen] = useState<{ hand?: string; sketch?: string }>({})

  const handleFile = async (target: 'hand' | 'sketch', file: File | undefined) => {
    if (!file) return
    setChosen((c) => ({ ...c, [target]: file.name }))
    setBusy(target)
    setMessage(null)
    setError(null)
    try {
      await onUploadModel(target, file)
      setMessage(
        target === 'hand'
          ? `Loaded custom handwriting model "${file.name}" into browser memory.`
          : `Loaded custom sketch model "${file.name}" into browser memory.`
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(null)
    }
  }

  return (
    <DialogFrame open={open} onClose={onClose} title="Models and custom weights" className="dlg-models">
        <div className="modal-body">
          <div className="model-status-grid">
            <div className="model-card">
              <div className="model-card-head">
                <strong>Handwriting Model (hand.npz)</strong>
                <span className="badge" data-status={handState.status}>
                  {handState.status === 'ready' ? 'Ready' : handState.status}
                </span>
              </div>
              <p className="model-card-meta">
                {handState.customName
                  ? `Custom file: ${handState.customName}`
                  : 'Default DrawGPT Hand 6M (~5.8 MB)'}{' '}
                · {handState.writers.length.toLocaleString()} writers ·{' '}
                {handState.fast ? 'WebAssembly SIMD' : 'JavaScript'}
              </p>
              <DropZone
                file="hand.npz"
                busy={busy}
                target="hand"
                chosen={chosen.hand}
                onFile={(f) => handleFile('hand', f)}
                onReject={setError}
              />
            </div>

            <div className="model-card">
              <div className="model-card-head">
                <strong>AI Drawing Model (sketch.npz)</strong>
                <span className="badge" data-status={drawState.status}>
                  {drawState.status === 'ready' ? 'Ready' : drawState.status === 'idle' ? 'Lazy' : drawState.status}
                </span>
              </div>
              <p className="model-card-meta">
                {drawState.customName
                  ? `Custom file: ${drawState.customName}`
                  : 'Default DrawGPT Sketch 54M (5-bit GPTQ) + Words (~60 MB)'}{' '}
                · {drawState.fast ? 'WebAssembly SIMD' : 'Loads on first drawing'}
              </p>
              <DropZone
                file="sketch.npz"
                busy={busy}
                target="sketch"
                chosen={chosen.sketch}
                onFile={(f) => handleFile('sketch', f)}
                onReject={setError}
              />
            </div>
          </div>

          {message && (
            <div className="notice" data-tone="success" role="status">
              <CheckCircle2 size={15} aria-hidden="true" />
              <span>{message}</span>
            </div>
          )}
          {error && (
            <div className="notice" data-tone="error" role="alert">
              {error}
            </div>
          )}

          <div className="improve-box">
            <h3>How to improve the model yourself</h3>
            <ol>
              <li>
                <strong>Fine-tune on Colab:</strong> Open{' '}
                <code>colab/DrawGPT_Sketch_v5a_Data_Train.ipynb</code> and{' '}
                <code>colab/DrawGPT_Sketch_v5b_DPO.ipynb</code> to train clean doodles with real Quick,
                Draw! replay and Qwen DPO.
              </li>
              <li>
                <strong>Pack for the browser:</strong> Run{' '}
                <code>python -m tools.pack --checkpoint out/best.pt --out sketch.npz --bits 8</code>.
              </li>
              <li>
                <strong>Test or deploy:</strong> Drop your new <code>.npz</code> above to preview
                immediately, or replace <code>public/models/sketch.npz</code> /{' '}
                <code>public/models/hand.npz</code> so every visitor gets your improved model.
              </li>
            </ol>
          </div>
        </div>
    </DialogFrame>
  )
}

interface DropZoneProps {
  /** Expected file name, e.g. "hand.npz". */
  file: string
  target: 'hand' | 'sketch'
  busy: 'hand' | 'sketch' | null
  chosen?: string
  onFile: (file: File) => void
  onReject: (message: string) => void
}

/** Click to browse or drop an .npz; the border turns blue and the icon lifts while a file is over it. */
function DropZone({ file, target, busy, chosen, onFile, onReject }: DropZoneProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const disabled = busy !== null

  const take = (f: File | undefined) => {
    if (!f) return
    // The input's accept list doesn't filter drops, so check here.
    if (!f.name.toLowerCase().endsWith('.npz')) {
      onReject(`"${f.name}" isn't an .npz model file.`)
      return
    }
    onFile(f)
  }
  const onDragOver = (e: DragEvent) => {
    if (disabled) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
    setOver(true)
  }

  return (
    <div className="mm-drop-wrap">
      <input
        ref={inputRef}
        type="file"
        accept=".npz"
        hidden
        onChange={(e) => {
          take(e.target.files?.[0])
          e.target.value = '' // let the same file be picked again
        }}
      />
      <button
        type="button"
        className="mm-drop"
        data-over={over || undefined}
        data-busy={busy === target || undefined}
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
        onDragEnter={onDragOver}
        onDragOver={onDragOver}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false)
        }}
        onDrop={(e) => {
          e.preventDefault()
          setOver(false)
          if (!disabled) take(e.dataTransfer.files[0])
        }}
      >
        <Upload size={18} className="mm-drop-icon" aria-hidden="true" />
        <span className="mm-drop-text">
          {busy === target ? 'Loading…' : over ? 'Release to load' : <>Drop {file} or <u>browse</u></>}
        </span>
      </button>
      {chosen && (
        <span className="mm-file-chip" title={chosen}>
          <FileArchive size={13} aria-hidden="true" />
          <span>{chosen}</span>
        </span>
      )}
    </div>
  )
}
