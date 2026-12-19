/**
 * detail: ink cells across the width of an A6 sheet. steps: ink steps per frame.
 * scatterTaps: samples of light spreading in paper. megapixels: most pixels drawn per frame.
 */
export const QUALITY_LEVELS = {
  low: { label: "Low", detail: 1024, steps: 2, scatterTaps: 4, megapixels: 1.2 },
  medium: { label: "Medium", detail: 1536, steps: 4, scatterTaps: 8, megapixels: 2.6 },
  high: { label: "High", detail: 2304, steps: 6, scatterTaps: 14, megapixels: 6 },
  ultra: { label: "Ultra", detail: 3072, steps: 8, scatterTaps: 24, megapixels: 12 },
  finest: { label: "Finest", detail: 4096, steps: 10, scatterTaps: 32, megapixels: 12 },
};
