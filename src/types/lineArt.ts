// Shared types for the Photo to Line Drawing tool.

/** One pen stroke as [x, y] points in canvas space (same shape DrawGPT doodles use). */
export type Stroke = Array<[number, number]>

/**
 * A single-channel line drawing. 0 = ink (black), 255 = paper (white).
 * `data.length === width * height`.
 */
export interface LineImage {
  width: number
  height: number
  data: Uint8ClampedArray
}

export type LineArtState = 'idle' | 'downloading' | 'ready' | 'unavailable' | 'error'

export interface LineArtStatus {
  state: LineArtState
  /** Download progress 0..1 while state === 'downloading' (undefined if size unknown). */
  progress?: number
  /** Short human-readable note, e.g. why the model is unavailable. */
  message?: string
}

/**
 * Soft subject mask (e.g. a person matte). 255 = subject, 0 = background.
 * Same width/height as the photo ImageData it was made from; `data.length === width * height`.
 */
export interface SubjectMask {
  width: number
  height: number
  data: Uint8ClampedArray
}

export type SubjectState = 'idle' | 'downloading' | 'ready' | 'unavailable' | 'error'

export interface SubjectStatus {
  state: SubjectState
  progress?: number
  message?: string
}
