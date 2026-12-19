import { PAPER_PRESETS } from "./paper-presets.js";
import { PEN_PRESETS } from "./pen-presets.js";

/**
 * A pen on a paper, with the changes that were matched to photos of that pair. Only the visual tests use these, so that
 * their results can be compared from one version to the next.
 */
const MATCHED_PAIRS = [
  { name: "Royal blue", pen: "Royal blue", paper: "Cream office", matched: {} },
  { name: "Teal, red sheen", pen: "Teal, red sheen", paper: "Smooth notebook", matched: { paperColor: "#fbfaf4", absorbency: 0.08, feathering: 0.02, fibres: 0.1 } },
  { name: "Flex nib, iron gall", pen: "Flex nib, iron gall", paper: "Antique laid", matched: {} },
  { name: "Broad stub, burgundy", pen: "Broad stub, burgundy", paper: "Smooth notebook", matched: { paperColor: "#faf6ec", absorbency: 0.17, feathering: 0.07, wicking: 0.08, fibres: 0.3 } },
  { name: "Cheap notepad", pen: "Wet nib, dark blue", paper: "Cheap notepad", matched: { dryingTime: 4 } },
  { name: "Washi, blue-black", pen: "Blue-black", paper: "Washi", matched: {} },
  { name: "Violet, gold shimmer", pen: "Violet, gold shimmer", paper: "Smooth notebook", matched: { paperColor: "#fbf8f1", fibres: 0.3 } },
  { name: "Dry pen, dents only", pen: "Royal blue", paper: "Smooth notebook", matched: { flow: 0, inkColor: "#d9d4c6", nibWidth: 0.5, flex: 0.1, skipping: 0, pressure: 0.85, letterSize: 6, paperColor: "#f5f0e3", absorbency: 0.17, feathering: 0.07, wicking: 0, fibres: 0.3, softness: 0.85 } },
  { name: "Rollerball, black", pen: "Rollerball, black", paper: "Smooth notebook", matched: { absorbency: 0.2, wicking: 0.06 } },
  { name: "Rollerball, blue", pen: "Rollerball, blue", paper: "Smooth notebook", matched: { absorbency: 0.2, wicking: 0.06 } },
  { name: "Gel, blue", pen: "Gel, blue", paper: "Smooth notebook", matched: { absorbency: 0.1, feathering: 0 } },
  { name: "Gel, pink", pen: "Gel, pink", paper: "Smooth notebook", matched: { absorbency: 0.1, feathering: 0 } },
  { name: "Gel, white on navy", pen: "Gel, white", paper: "Navy", matched: { absorbency: 0.1, feathering: 0 } },
  { name: "Highlighter, yellow", pen: "Rollerball, black", paper: "Smooth notebook", matched: { highlightWords: true, dryingTime: 3.5, absorbency: 0.17, feathering: 0.07 } },
  { name: "Highlighter, pink", pen: "Rollerball, blue", paper: "Smooth notebook", matched: { highlightWords: true, highlightColor: "#ff9ccb", dryingTime: 3.5, ruling: "lines", absorbency: 0.17, feathering: 0.07 } },
];

function combine({ name, pen, paper, matched }) {
  const { values: penValues } = PEN_PRESETS.find((preset) => preset.name === pen);
  const { values: paperValues } = PAPER_PRESETS.find((preset) => preset.name === paper);

  // The matched numbers already include how far each ink soaks in and spreads.
  return { name, values: { ...penValues, ...paperValues, soaking: 1, spreading: 1, impression: 1, ...matched } };
}

export const LOOKS = MATCHED_PAIRS.map(combine);
