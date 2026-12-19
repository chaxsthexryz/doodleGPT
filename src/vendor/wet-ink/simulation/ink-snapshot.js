/**
 * Takes the ink off a sheet and puts it back exactly, wet or dry. Only blocks of cells that hold something are kept, as most of a sheet is bare.
 * On a finer or coarser grid the ink is redrawn at the new size, and on another size of sheet it stays the same distance from the middle.
 */
import { createTexture } from "./gl.js";

const BLOCK_CELLS = 16;

/** The textures that ink on the sheet depends on. Both targets of a pair must hold the same before the next step. */
function listLayers({ state, spare, shape, spareShape, dents, bentSheet, cover, hasCover, finish, drying }) {
  const layers = [
    { name: "state", targets: [state, spare] },
    { name: "shape", targets: [shape, spareShape] },
    { name: "dents", targets: [dents] },
  ];

  if (bentSheet.isBent) {
    layers.push({ name: "bent", targets: [bentSheet.target], grid: bentSheet });
  }

  if (hasCover) {
    layers.push({ name: "cover", targets: [cover.target] });
  }

  if (finish.hasKept) {
    layers.push({ name: "finish", targets: [finish.kept.target] });
  }

  if (drying.hasKept) {
    layers.push({ name: "drying", targets: [drying.kept.target] });
  }

  return layers;
}

/** The cells in each block, from the bottom left. Blocks at the far edges can be smaller. */
function measureBlock(block, width, height) {
  const across = Math.ceil(width / BLOCK_CELLS);
  const x = (block % across) * BLOCK_CELLS;
  const y = Math.floor(block / across) * BLOCK_CELLS;

  return { x, y, width: Math.min(BLOCK_CELLS, width - x), height: Math.min(BLOCK_CELLS, height - y) };
}

function holdsAnything(numbers, sheetWidth, { x, y, width, height }) {
  for (let row = y; row < y + height; row += 1) {
    const start = (row * sheetWidth + x) * 4;

    for (let index = start; index < start + width * 4; index += 1) {
      if (numbers[index] !== 0) {
        return true;
      }
    }
  }

  return false;
}

/** The blocks of a texture that hold anything, and their values one block after the other. */
function packTexture(pixels, sheetWidth, sheetHeight) {
  const count = Math.ceil(sheetWidth / BLOCK_CELLS) * Math.ceil(sheetHeight / BLOCK_CELLS);
  const blocks = [];
  let length = 0;

  for (let block = 0; block < count; block += 1) {
    const place = measureBlock(block, sheetWidth, sheetHeight);

    if (holdsAnything(pixels, sheetWidth, place)) {
      blocks.push(block);
      length += place.width * place.height * 4;
    }
  }

  const values = new Float32Array(length);
  let end = 0;

  for (const block of blocks) {
    const { x, y, width, height } = measureBlock(block, sheetWidth, sheetHeight);

    for (let row = y; row < y + height; row += 1) {
      const start = (row * sheetWidth + x) * 4;

      values.set(pixels.subarray(start, start + width * 4), end);
      end += width * 4;
    }
  }

  return { blocks: Uint32Array.from(blocks), values };
}

function readTextures(gl, target, { width, height }) {
  const pixels = new Float32Array(width * height * 4);
  const packed = [];

  gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);

  for (const [index, texture] of target.textures.entries()) {
    gl.readBuffer(gl.COLOR_ATTACHMENT0 + index);

    // Textures with whole bytes can only be read as bytes.
    if (gl.getParameter(gl.IMPLEMENTATION_COLOR_READ_TYPE) === gl.UNSIGNED_BYTE) {
      const bytes = new Uint8Array(pixels.length);

      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, bytes);

      for (let place = 0; place < bytes.length; place += 1) {
        pixels[place] = bytes[place] / 255;
      }
    } else {
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.FLOAT, pixels);
    }

    packed.push(packTexture(pixels, width, height));
  }

  gl.readBuffer(gl.COLOR_ATTACHMENT0);

  return packed;
}

function makeTexture(gl, { blocks, values }, sheetWidth, sheetHeight) {
  const texture = createTexture(gl, sheetWidth, sheetHeight, gl.RGBA32F);
  let start = 0;

  for (const block of blocks) {
    const { x, y, width, height } = measureBlock(block, sheetWidth, sheetHeight);
    const length = width * height * 4;

    gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, width, height, gl.RGBA, gl.FLOAT, values.subarray(start, start + length));
    start += length;
  }

  return texture;
}

export function takeInk(simulation) {
  const { width, height, page, clock, wetAreas, weakSpots, inkedPlaces, inkedTiles, markedMargin, hasCover, bentSheet, finish, drying } = simulation;
  const layers = {};

  for (const { name, targets, grid = simulation } of listLayers(simulation)) {
    layers[name] = readTextures(simulation.gl, targets[0], grid);
  }

  const wholeSheet = { left: -page.width / 2, right: page.width / 2, bottom: -page.height / 2, top: page.height / 2 };

  return {
    width,
    height,
    page,
    clock,
    wetAreas,
    weakSpots,
    inkedPlaces,
    inkedRuns: inkedTiles.listRuns(wholeSheet, true),
    markedMargin,
    hasCover,
    bentGrid: bentSheet.isBent ? { width: bentSheet.width, height: bentSheet.height } : null,
    hasKeptFinish: finish.hasKept,
    hasKeptDrying: drying.hasKept,
    layers,
  };
}

export function putInkBack(simulation, ink) {
  const { gl } = simulation;

  simulation.clear();
  simulation.hasCover = ink.hasCover;
  simulation.finish.hasKept = ink.hasKeptFinish;
  simulation.drying.hasKept = ink.hasKeptDrying;

  if (ink.bentGrid) {
    simulation.bentSheet.makeRoom();
  }

  if (ink.hasCover) {
    simulation.cover.makeRoom();
  }

  if (ink.hasKeptFinish) {
    simulation.finish.kept.makeRoom();
  }

  if (ink.hasKeptDrying) {
    simulation.drying.kept.makeRoom();
  }

  for (const { name, targets, grid } of listLayers(simulation)) {
    const { width, height } = grid ? ink.bentGrid : ink;
    const textures = ink.layers[name].map((packed) => makeTexture(gl, packed, width, height));

    for (const target of targets) {
      simulation.copyTextures(textures, target, ink.page, grid);
    }

    for (const texture of textures) {
      gl.deleteTexture(texture);
    }
  }

  simulation.bentSheet.changeAll();
  simulation.clock = ink.clock;
  simulation.wetAreas = ink.wetAreas;
  simulation.weakSpots = ink.weakSpots;
  simulation.inkedPlaces = ink.inkedPlaces;
  simulation.markedMargin = ink.markedMargin;
  simulation.wetTiles.fill(1);

  for (let index = 0; index < ink.inkedRuns.length; index += 4) {
    const [left, right, bottom, top] = ink.inkedRuns.slice(index, index + 4);

    // Ends just inside the last tile, so that the next one is not marked too.
    simulation.inkedTiles.mark({ left: left + 0.01, right: right - 0.01, bottom: bottom + 0.01, top: top - 0.01 });
  }
}
