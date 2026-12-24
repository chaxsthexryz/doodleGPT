export const HANDWRITING_MARGIN_MM: number; export function layOutHandwriting(text: string, settings: Record<string, any>, page: { width: number; height: number }, seed: number, learnedWords?: any): any[];
export function measureText(text: string, learnedWords?: any): { word: number; line: number };
export function handwritingText(text: string, settings: Record<string, any>, page: { width: number; height: number }): string;
