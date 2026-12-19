import { createRandom } from "../random.js";
import { drawButterfly, drawCat, drawKoi, drawOwl } from "./examples/animals.js";
import { drawAmpersand, drawBlackletter, drawCopperplate, drawEnso, drawItalic, drawRomanCapitals, drawScrollwork, drawUncial, drawYong } from "./examples/lettering.js";
import { drawHatchingSampler, drawKnot, drawWaves } from "./examples/patterns.js";
import { drawColouredPelicanOnBicycle, drawPelicanOnBicycle } from "./examples/pelican-on-bicycle.js";
import { drawCanalHouses, drawFace, drawLighthouse, drawNautilus, drawSailingBoat, drawTeacup } from "./examples/places-and-things.js";
import { drawDandelion, drawFern, drawStippledPear, drawWinterTree } from "./examples/plants.js";
import { drawMountains, drawRosette, drawSphere, drawSprig } from "./sketches.js";

/** For drawings with lines too close together for a wider nib. */
const FINE_PEN = { pen: "fountain-pen", nibWidth: 0.3, stub: 0, flex: 0.3 };

/** Lettering is practised, so it follows its shapes exactly. */
const PRACTISED_HAND = { drawingLooseness: 0, drawingFluency: 0.42, drawingLift: 0, drawingBuildUp: 0 };

/** Swells on downstrokes and leaves hairlines going up. */
const POINTED_PEN = {
  ...PRACTISED_HAND,
  pen: "fountain-pen", nibWidth: 0.55, stub: 0, flex: 1.2, skipping: 0, pressure: 0.42, pressureVariation: 1, drawingDownstrokes: 0.85, pace: 0.8,
};

/** A flat edge held at a steady angle, so each line's thickness comes from its direction. */
const BROAD_EDGE = {
  ...PRACTISED_HAND,
  pen: "fountain-pen", nibWidth: 2.4, stub: 1, nibAngle: 45, flex: 0.1, skipping: 0.1, pressure: 0.5, pressureVariation: 0.2, drawingDownstrokes: 0, pace: 0.7,
};

/** As near to a brush as the pens get: wide, soft and round. */
const BRUSH = {
  ...PRACTISED_HAND,
  pen: "fountain-pen", nibWidth: 3, stub: 0, flex: 0.9, skipping: 0.4, pressure: 0.5, pressureVariation: 0.8, drawingDownstrokes: 0.8, pace: 0.6,
};

/** `pen` is the nib and hand a piece needs. Pieces without one use whatever pen is set. */
export const EXAMPLE_GROUPS = [
  {
    label: "Plants",
    examples: [
      { id: "sprig", label: "Sprig", draw: drawSprig },
      { id: "fern", label: "Fern", draw: drawFern, pen: FINE_PEN },
      { id: "dandelion", label: "Dandelion", draw: drawDandelion, pen: FINE_PEN },
      { id: "tree", label: "Winter tree", draw: drawWinterTree, pen: FINE_PEN },
      { id: "pear", label: "Pear in dots", draw: drawStippledPear },
    ],
  },
  {
    label: "Animals and people",
    examples: [
      { id: "owl", label: "Owl", draw: drawOwl },
      { id: "cat", label: "Cat", draw: drawCat },
      { id: "koi", label: "Koi", draw: drawKoi },
      { id: "butterfly", label: "Butterfly", draw: drawButterfly },
      { id: "face", label: "Face in two lines", draw: drawFace },
    ],
  },
  {
    label: "Places and things",
    examples: [
      { id: "mountains", label: "Mountains", draw: drawMountains },
      { id: "houses", label: "Canal houses", draw: drawCanalHouses, pen: FINE_PEN },
      { id: "lighthouse", label: "Lighthouse", draw: drawLighthouse },
      { id: "boat", label: "Sailing boat", draw: drawSailingBoat },
      { id: "teacup", label: "Teacup", draw: drawTeacup },
      { id: "nautilus", label: "Nautilus shell", draw: drawNautilus },
    ],
  },
  {
    label: "Patterns and shading",
    examples: [
      { id: "sphere", label: "Hatched sphere", draw: drawSphere },
      { id: "sampler", label: "Hatching sampler", draw: drawHatchingSampler, pen: FINE_PEN },
      { id: "waves", label: "Waves", draw: drawWaves },
      { id: "knot", label: "Endless knot", draw: drawKnot },
      { id: "rosette", label: "Rosette", draw: drawRosette },
    ],
  },
  {
    label: "Calligraphy",
    examples: [
      { id: "pelican", label: "Pelican on a bicycle", draw: drawPelicanOnBicycle, pen: POINTED_PEN },
      { id: "coloured-pelican", label: "Pelican on a bicycle, in colour", draw: drawColouredPelicanOnBicycle, pen: POINTED_PEN },
      { id: "italic", label: "Italic", draw: drawItalic, pen: BROAD_EDGE },
      { id: "uncial", label: "Uncial", draw: drawUncial, pen: { ...BROAD_EDGE, nibWidth: 2.6, nibAngle: 18 } },
      { id: "blackletter", label: "Blackletter", draw: drawBlackletter, pen: { ...BROAD_EDGE, nibWidth: 3, nibAngle: 42 } },
      { id: "roman", label: "Roman capitals", draw: drawRomanCapitals, pen: { ...BROAD_EDGE, nibWidth: 3, nibAngle: 28, pace: 0.3 } },
      { id: "copperplate", label: "Copperplate", draw: drawCopperplate, pen: { ...POINTED_PEN, nibWidth: 0.7, drawingDownstrokes: 1.2, pace: 0.9 } },
      { id: "ampersand", label: "Ampersand", draw: drawAmpersand, pen: { ...BROAD_EDGE, nibWidth: 3, nibAngle: 40 } },
      { id: "scrollwork", label: "Scrollwork", draw: drawScrollwork, pen: POINTED_PEN },
      { id: "yong", label: "永, forever", draw: drawYong, pen: BRUSH },
      { id: "enso", label: "Ensō circle", draw: drawEnso, pen: { ...BRUSH, flex: 1.2, skipping: 1, pressure: 0.75, pressureVariation: 0.5, drawingDownstrokes: 0.3, pace: 0.9 } },
    ],
  },
];

/** Saved settings can name an example this version does not have, so anything unknown gives the first one. */
export function findExample(id) {
  for (const { examples } of EXAMPLE_GROUPS) {
    for (const example of examples) {
      if (example.id === id) {
        return example;
      }
    }
  }

  return EXAMPLE_GROUPS[0].examples[0];
}

export function layOutExample(id, seed) {
  const paths = findExample(id).draw(createRandom(seed), seed);

  for (const path of paths) {
    path.isDrawing = true;
  }

  return paths;
}
