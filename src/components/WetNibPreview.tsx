import { WET_NIB_PREVIEWS } from '../utils/wetInkPresets'

export function WetNibPreview({ nibId, color }: { nibId: string; color: string }) {
  const shape = WET_NIB_PREVIEWS[nibId] ?? WET_NIB_PREVIEWS['fountain-medium']
  return (
    <svg className="wet-nib-preview" viewBox="0 0 40 16" aria-hidden="true">
      {shape.mode === 'fill' ? (
        <path d={shape.d} fill={color} opacity={shape.opacity ?? 1} />
      ) : (
        <path
          d={shape.d}
          fill="none"
          stroke={color}
          strokeWidth={shape.strokeWidth ?? 2}
          strokeLinecap={shape.linecap ?? 'round'}
          strokeLinejoin="round"
          opacity={shape.opacity ?? 1}
        />
      )}
    </svg>
  )
}
