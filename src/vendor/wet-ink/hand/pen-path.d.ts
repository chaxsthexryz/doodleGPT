export function createPenPath(
  controlPoints: Array<{ x: number; y: number; corner?: boolean; turn?: number }>,
  options?: { pauseBefore?: number; pressureSeed?: number; detail?: number; isDrawing?: boolean; tool?: any }
): any;
