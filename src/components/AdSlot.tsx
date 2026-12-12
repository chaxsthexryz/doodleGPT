import React from 'react'

interface AdSlotProps {
  visible: boolean
  onHide?: () => void
}

/**
 * Sidebar Ad Container (250x250 Medium Rectangle / Responsive Rail Unit)
 *
 * Designed to stay strictly outside the letter SVG and exports.
 * When you deploy to your own domain and get approved for Google AdSense (or Carbon Ads):
 * 1. Add the AdSense <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-XXXX" crossorigin="anonymous"></script> to index.html
 * 2. Replace the placeholder preview card below with your <ins className="adsbygoogle" ... /> tag and trigger `(window.adsbygoogle = window.adsbygoogle || []).push({})`.
 */
export const AdSlot: React.FC<AdSlotProps> = ({ visible, onHide }) => {
  if (!visible) return null

  return (
    <aside className="ad-slot" aria-label="Sponsored advertisement">
      <div className="ad-slot-header">
        <span className="ad-slot-label">Sponsored · Sidebar Ad (250×250)</span>
        {onHide && (
          <button type="button" className="ad-slot-hide" onClick={onHide} title="Hide ad preview">
            Hide
          </button>
        )}
      </div>
      <div className="ad-slot-box">
        <div className="ad-slot-badge">AdSense / Carbon Ready</div>
        <p className="ad-slot-title">Your sidebar ad unit appears here</p>
        <p className="ad-slot-copy">
          Anchored off the paper so it never appears in PNG, PDF, or SVG exports.
        </p>
      </div>
    </aside>
  )
}
