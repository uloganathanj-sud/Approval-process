import type { ColorOption } from '../types/plm.ts';

/** How a chosen color is written into the style's Colorways text: "NAVY (#1F2A44)". */
export function colorLabel(c: ColorOption): string {
  return c.Hex ? `${c.Name} (${c.Hex})` : c.Name;
}

/** Colorways text ("A (#111111), B") → the chosen entries. */
export function splitColorways(raw: string): string[] {
  return raw.split(',').map((p) => p.trim()).filter(Boolean);
}

export function colorName(entry: string): string {
  return entry.replace(/\s*\(#[0-9a-fA-F]{3,6}\)\s*$/, '').trim();
}

export function colorHex(entry: string): string | null {
  const m = entry.match(/#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})/);
  return m ? m[0] : null;
}

/**
 * Admin text box → color list. One color per line: "Navy Blue" or "Navy Blue, #1F2A44"
 * (a tab, comma or "|" separates the name from the code, so lines pasted from Excel work too).
 */
export function parseColorLines(text: string): { colors: ColorOption[]; errors: string[] } {
  const colors: ColorOption[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  text.split(/\r?\n/).forEach((line, i) => {
    const raw = line.trim();
    if (!raw) return;
    const hexMatch = raw.match(/#?\b([0-9a-fA-F]{6})\b\s*$/);
    let name = raw;
    let hex = '';
    if (hexMatch && /[\t,|]|#/.test(raw)) {
      hex = '#' + hexMatch[1].toUpperCase();
      name = raw.slice(0, hexMatch.index).replace(/[\t,|\s]+$/, '');
    }
    name = name.replace(/[,\t|]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!name) { errors.push(`Line ${i + 1}: no color name`); return; }
    if (name.length > 60) { errors.push(`Line ${i + 1}: name is longer than 60 characters`); return; }
    const key = name.toUpperCase();
    if (seen.has(key)) return;
    seen.add(key);
    colors.push({ Name: name, Hex: hex });
  });
  return { colors, errors };
}
