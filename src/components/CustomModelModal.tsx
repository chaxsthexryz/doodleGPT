import React, { useEffect, useRef, useState } from 'react'
import { CheckCircle2, Cpu, Upload, X } from 'lucide-react'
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
  const handInputRef = useRef<HTMLInputElement>(null)
  const sketchInputRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState<'hand' | 'sketch' | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  if (!open) return null

  const handleFile = async (target: 'hand' | 'sketch', file: File | undefined) => {
    if (!file) return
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
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="model-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="modal-card">
        <div className="modal-header">
          <div className="modal-title-row">
            <Cpu size={18} />
            <h2 id="model-modal-title">DrawGPT Models &amp; Custom Weights</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close modal">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="model-status-grid">
            <div className="model-card">
              <div className="model-card-head">
                <strong>Handwriting Model (hand.npz)</strong>
                <span className={`badge badge-${handState.status}`}>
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
              <input
                ref={handInputRef}
                type="file"
                accept=".npz"
                hidden
                onChange={(e) => handleFile('hand', e.target.files?.[0])}
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={busy !== null}
                onClick={() => handInputRef.current?.click()}
              >
                <Upload size={14} />
                <span>{busy === 'hand' ? 'Loading…' : 'Load custom hand.npz'}</span>
              </button>
            </div>

            <div className="model-card">
              <div className="model-card-head">
                <strong>AI Drawing Model (sketch.npz)</strong>
                <span className={`badge badge-${drawState.status}`}>
                  {drawState.status === 'ready' ? 'Ready' : drawState.status === 'idle' ? 'Lazy' : drawState.status}
                </span>
              </div>
              <p className="model-card-meta">
                {drawState.customName
                  ? `Custom file: ${drawState.customName}`
                  : 'Default DrawGPT Sketch 54M + Words (~76 MB)'}{' '}
                · {drawState.fast ? 'WebAssembly SIMD' : 'Loads on first drawing'}
              </p>
              <input
                ref={sketchInputRef}
                type="file"
                accept=".npz"
                hidden
                onChange={(e) => handleFile('sketch', e.target.files?.[0])}
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={busy !== null}
                onClick={() => sketchInputRef.current?.click()}
              >
                <Upload size={14} />
                <span>{busy === 'sketch' ? 'Loading…' : 'Load custom sketch.npz'}</span>
              </button>
            </div>
          </div>

          {message && (
            <div className="notice notice-success">
              <CheckCircle2 size={15} />
              <span>{message}</span>
            </div>
          )}
          {error && <div className="notice notice-error">{error}</div>}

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
      </div>
    </div>
  )
}
