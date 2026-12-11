import { loadOmarchyPalette, parsePalette, saveOmarchyPalette, type Palette } from '@slate/ui';
import { useEffect } from 'react';
import { useFile } from './hooks';

function samePalette(a: Palette, b: Palette): boolean {
  return (
    a.paper === b.paper &&
    a.ink === b.ink &&
    a.ink2 === b.ink2 &&
    a.ink3 === b.ink3 &&
    a.signal === b.signal &&
    a.dark === b.dark &&
    a.name === b.name
  );
}

/** Extract an Omarchy palette from `.slate/theme.json`; ignore the old Paper seed. */
export function paletteFromThemeFile(text: string | null): Palette | null {
  if (text === null) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  if ((parsed as { source?: unknown }).source !== 'omarchy') return null;
  return parsePalette(parsed);
}

/** Follow the palette the Omarchy plugin writes into the notes repo (SPEC §6.3). */
export function useOmarchyThemeSync(): void {
  const { content } = useFile('.slate/theme.json');

  useEffect(() => {
    const next = paletteFromThemeFile(content);
    if (!next) return;
    const cached = loadOmarchyPalette();
    if (cached && samePalette(cached, next)) return;
    saveOmarchyPalette(next);
  }, [content]);
}
