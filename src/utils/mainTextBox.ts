/** The main text in a normal font is a text box. These carry it there and back. */
import type { InkTransform, WasMain } from './canvasOverlays'

/** `text` broken where the pen broke it: `lineOfWord[i]` is the line of its i-th word. As typed when the pen has not placed every word. */
export function breakLikeInk(text: string, lineOfWord: number[], lineCount: number): string {
  const words = text.split(/\s+/).filter(Boolean)
  if (lineOfWord.length < words.length) return text
  const lines = Array.from({ length: Math.max(1, lineCount) }, (): string[] => [])
  words.forEach((word, i) => lines[Math.min(lines.length - 1, lineOfWord[i])].push(word))
  return lines.map((words) => words.join(' ')).join('\n')
}

interface Box {
  xPct: number
  yPct: number
  widthPct: number
  naturalWidth: number
  rotation: number
  opacity: number
  textData: { text: string }
}

/** The words and the place a box gives back to the main text, as far as it was edited, moved or resized. */
export function mainFromBox(box: Box, was: WasMain): { text: string; ink: InkTransform; moved: boolean } {
  const grown = box.widthPct / Math.max(1, box.naturalWidth) / was.unit
  const dx = box.xPct - was.x
  const dy = box.yPct - was.y
  return {
    text: box.textData.text === was.lines ? was.text : box.textData.text,
    ink: {
      ...was.ink,
      dxPct: was.ink.dxPct + dx,
      dyPct: was.ink.dyPct + dy,
      scale: was.ink.scale * grown,
      rotation: box.rotation,
      opacity: box.opacity,
    },
    moved: Math.abs(dx) > 0.1 || Math.abs(dy) > 0.1 || Math.abs(grown - 1) > 0.01 || box.rotation !== was.ink.rotation,
  }
}
