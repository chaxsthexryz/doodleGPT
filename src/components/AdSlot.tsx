import React from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

interface AdSlotProps {
  visible: boolean
  onHide?: () => void
}

/**
 * Floating ad container (300x250 Medium Rectangle), bottom-right of the studio; hidden below 1200px.
 * Portaled to <body> so it floats over the canvas no matter which panel mounts it.
 *
 * Designed to stay strictly outside the letter SVG and exports.
 * When you deploy to your own domain and get approved for Google AdSense (or Carbon Ads):
 * 1. Add the AdSense <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-XXXX" crossorigin="anonymous"></script> to index.html
 * 2. Replace the placeholder box below with your <ins className="adsbygoogle" ... /> tag and trigger `(window.adsbygoogle = window.adsbygoogle || []).push({})`.
 */
export const AdSlot: React.FC<AdSlotProps> = ({ visible, onHide }) => {
  if (!visible) return null

  return createPortal(
    <aside className="ad-float" aria-label="Advertisement">
      <div className="ad-float-head">
        <span className="ad-float-label">Advertisement</span>
        {onHide && (
          <button type="button" className="ad-float-hide" onClick={onHide} aria-label="Hide ad preview" title="Hide ad preview">
            <X size={14} />
          </button>
        )}
      </div>
      <div className="ad-float-box">
        <strong>Google AdSense</strong>
        <span>300 × 250 medium rectangle</span>
      </div>
    </aside>,
    document.body
  )
}
