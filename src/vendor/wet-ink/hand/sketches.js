import { createSmoothNoise } from "../random.js";
import { pathFromCurve } from "./examples/pen-lines.js";
import { createPenPath } from "./pen-path.js";

export function drawSprig(random) {
  const paths = [];

  function stem(t) {
    return { x: -50 + t * 100, y: -24 + t * 40 + Math.sin(t * 3.1) * 8 };
  }

  paths.push(pathFromCurve(stem, 14, { pressureSeed: 4, detail: 8 }));

  for (let index = 0; index < 13; index += 1) {
    const along = 0.1 + index * 0.072;
    const root = stem(along);
    const ahead = stem(along + 0.01);
    const side = index % 2 === 0 ? 1 : -1;
    const direction = Math.atan2(ahead.y - root.y, ahead.x - root.x) + side * random.between(0.75, 1.05);
    const length = (21 - along * 11) * random.between(0.88, 1.1);
    const belly = length * random.between(0.17, 0.23);

    function leafPoint(t, bulge) {
      const forward = t * length;
      const across = Math.sin(Math.PI * Math.pow(t, 0.8)) * bulge;

      return {
        x: root.x + Math.cos(direction) * forward - Math.sin(direction) * across,
        y: root.y + Math.sin(direction) * forward + Math.cos(direction) * across,
      };
    }

    const outline = [];

    for (let step = 0; step <= 8; step += 1) {
      outline.push(leafPoint(step / 8, belly));
    }

    outline[8].corner = true;

    for (let step = 7; step >= 0; step -= 1) {
      outline.push(leafPoint(step / 8, -belly));
    }

    paths.push(createPenPath(outline, { pressureSeed: 20 + index, detail: 6, pauseBefore: 0.05 }));
    paths.push(pathFromCurve((t) => leafPoint(t * 0.86, belly * 0.1 * side), 5, { pressureSeed: 50 + index, detail: 6 }));
  }

  return paths;
}

export function drawRosette() {
  const outer = 60;
  const inner = 23;
  const reach = 30;
  const scale = 40 / (outer - inner + reach);

  function curve(t) {
    const angle = t * Math.PI * 2 * 23;

    return {
      x: scale * ((outer - inner) * Math.cos(angle) + reach * Math.cos(((outer - inner) / inner) * angle)),
      y: scale * ((outer - inner) * Math.sin(angle) - reach * Math.sin(((outer - inner) / inner) * angle)),
    };
  }

  return [pathFromCurve(curve, 1150, { pressureSeed: 8, detail: 14 })];
}

export function drawSphere(random) {
  const paths = [];
  const radius = 32;

  paths.push(
    pathFromCurve(
      (t) => ({ x: Math.cos(1.2 + t * 6.5) * radius, y: Math.sin(1.2 + t * 6.5) * radius + 4 }),
      44,
      { pressureSeed: 5, detail: 22 },
    ),
  );

  for (let layer = 0; layer < 3; layer += 1) {
    const tilt = -0.75 + layer * 0.42;
    const shadeFrom = 0.02 + layer * 0.3;

    for (let index = 0; index < 24; index += 1) {
      const across = -0.96 + (index / 23) * 1.92;
      const halfChord = Math.sqrt(1 - across * across);
      const lightFalloff = shadeFrom - across * 0.35 + random.normal() * 0.03;
      const from = Math.max(-halfChord, lightFalloff * 1.1 - 0.1);
      const to = halfChord * 0.985;

      if (to - from < 0.12) {
        continue;
      }

      function hatch(t) {
        const along = from + (to - from) * t;

        return {
          x: (Math.cos(tilt) * along - Math.sin(tilt) * across) * radius,
          y: (Math.sin(tilt) * along + Math.cos(tilt) * across) * radius + 4,
        };
      }

      paths.push(pathFromCurve(hatch, 6, { pressureSeed: 70 + index, detail: 10 }));
    }
  }

  for (let index = 0; index < 13; index += 1) {
    const y = -27 - index * 1.15;
    const inset = Math.abs(index - 5) * 2.4;

    paths.push(
      createPenPath(
        [
          { x: -14 + inset + random.normal(), y },
          { x: 14, y: y + 0.3 },
          { x: 52 - inset + random.normal(), y },
        ],
        { pressureSeed: 120 + index, detail: 14 },
      ),
    );
  }

  return paths;
}

export function drawMountains(random, seed) {
  const paths = [];
  const skyline = new Float32Array(241).fill(-100);

  for (let ridge = 0; ridge < 9; ridge += 1) {
    const noise = createSmoothNoise(seed + ridge * 31);
    const depth = ridge / 8;
    const base = -36 + ridge * 5.4;
    const height = 9 + depth * 15;
    let run = [];

    for (let column = 0; column <= 240; column += 2) {
      const x = -60 + column * 0.5;
      const envelope = Math.exp(-Math.pow((x - 14 * Math.sin(ridge * 1.7)) / 34, 2));
      const jagged = Math.abs(noise(x * 0.11)) * 0.7 + Math.abs(noise(x * 0.31 + 40)) * 0.3;
      const y = base + envelope * height * (0.45 + jagged) + noise(x * 0.8) * 0.35;
      const visible = y > skyline[column] + 0.5;

      if (visible) {
        run.push({ x, y });
        skyline[column] = y;
      }

      if ((!visible || column === 240) && run.length > 0) {
        if (run.length > 4) {
          paths.push(createPenPath(run, { pressureSeed: 200 + ridge, detail: 8, pauseBefore: 0.08 }));
        }

        run = [];
      }
    }
  }

  const sun = random.between(-38, -30);
  paths.push(
    pathFromCurve((t) => ({ x: sun + Math.cos(t * 6.5) * 6.5, y: 33 + Math.sin(t * 6.5) * 6.5 }), 18, {
      pressureSeed: 9,
      detail: 9,
    }),
  );

  return paths;
}
