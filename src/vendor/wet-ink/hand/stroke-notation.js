/** Reads a stroke written as "x,y x,y! x,y", where "!" marks a point where the pen turns sharply instead of flowing through. */
export function parseStroke(source) {
  const points = [];

  for (const token of source.split(" ")) {
    const corner = token.endsWith("!");
    const [x, y] = (corner ? token.slice(0, -1) : token).split(",");

    points.push({ x: Number(x), y: Number(y), corner });
  }

  return points;
}
