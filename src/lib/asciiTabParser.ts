import { Tuning } from './theory';

export interface ParsedTabNote {
  stringIdx: number; // 0 = Low E (6th) .. 5 = High e (1st)
  fret: number;
  technique?: 'h' | 'p' | 's' | 'b' | 'harm' | 'mute';
}

export interface ParsedTabColumn {
  blockIdx: number;
  charCol: number; // character index within the 6-line block for highlighting
  stepIndex: number; // global sequential playable index
  beatsFromStart: number; // proportional beat position
  notes: ParsedTabNote[];
}

export interface ParsedTabBlock {
  blockIdx: number;
  section?: string;
  lines: string[]; // 6 lines top-to-bottom (High e .. Low E)
  prefixLen: number; // length before first '|' or tab content
  columns: ParsedTabColumn[];
}

export interface ParsedAsciiTab {
  title: string;
  rawText: string;
  blocks: ParsedTabBlock[];
  allSteps: ParsedTabColumn[];
  totalBeats: number;
}

const TAB_LINE_REGEX = /^\s*([A-Ga-g][#b]?|[1-6])?\s*\|[-0-9hHpPsSbBrR/\\~xX^().*<>| \t]+/;

function isLikelyTabLine(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length < 8) return false;
  if (!trimmed.includes('-')) return false;
  if (TAB_LINE_REGEX.test(line)) return true;
  // Fallback: starts with optional note + pipe or has lots of dashes
  const dashCount = (trimmed.match(/-/g) || []).length;
  return dashCount >= 6 && (trimmed.includes('|') || /^[A-Ga-g][#b]?\s*[-0-9]/.test(trimmed));
}

function isSectionHeader(line: string): boolean {
  const t = line.trim();
  if (!t || t.length > 60) return false;
  if (/^\[.+\]$/.test(t)) return true;
  if (/^(intro|verse|chorus|bridge|outro|solo|pre-chorus|interlude|riff|main riff|part\s*\d)/i.test(t)) {
    return true;
  }
  return false;
}

/**
 * Parses real-world ASCII guitar tabs (Ultimate Guitar, Classtab.org, plain text)
 * into structured 6-line display blocks + time-ordered playable columns.
 */
export function parseAsciiTab(rawText: string, title = 'Untitled Tab'): ParsedAsciiTab {
  const rawLines = rawText.replace(/\r\n/g, '\n').split('\n');
  const blocks: ParsedTabBlock[] = [];
  let currentSection: string | undefined;
  let i = 0;

  while (i < rawLines.length) {
    const line = rawLines[i];
    if (isSectionHeader(line)) {
      currentSection = line.trim().replace(/^\[|\]$/g, '');
      i++;
      continue;
    }

    // Look for a group of 6 consecutive tab lines
    if (i + 5 < rawLines.length) {
      const slice = rawLines.slice(i, i + 6);
      if (slice.every((l) => isLikelyTabLine(l))) {
        const blockIdx = blocks.length;
        // Find where the first '|' is so we align columns cleanly
        const firstPipe = Math.max(...slice.map((l) => l.indexOf('|')));
        const prefixLen = firstPipe >= 0 ? firstPipe + 1 : 0;
        const maxLen = Math.max(...slice.map((l) => l.length));

        const blockCols: ParsedTabColumn[] = [];
        let col = prefixLen;

        while (col < maxLen) {
          const notesHere: ParsedTabNote[] = [];
          let maxDigits = 1;

          for (let lineIdx = 0; lineIdx < 6; lineIdx++) {
            const strLine = slice[lineIdx];
            if (col >= strLine.length) continue;
            const ch = strLine[col];
            const prevCh = col > prefixLen ? strLine[col - 1] : '';

            // Skip second digit of a 2-digit fret number already parsed at col-1
            if (/[0-9]/.test(ch) && /[0-9]/.test(prevCh)) {
              continue;
            }

            if (/[0-9]/.test(ch)) {
              const nextCh = col + 1 < strLine.length ? strLine[col + 1] : '';
              let fret = Number(ch);
              if (/[0-9]/.test(nextCh)) {
                const twoDigit = Number(ch + nextCh);
                if (twoDigit <= 24) {
                  fret = twoDigit;
                  maxDigits = 2;
                }
              }

              // Check technique marker immediately before or after
              let technique: ParsedTabNote['technique'];
              if (prevCh === 'h' || prevCh === 'H') technique = 'h';
              else if (prevCh === 'p' || prevCh === 'P') technique = 'p';
              else if (prevCh === '/' || prevCh === '\\' || prevCh === 's') technique = 's';
              else if (prevCh === '<' || nextCh === '>') technique = 'harm';

              // lineIdx 0 is High e (stringIdx 5), lineIdx 5 is Low E (stringIdx 0)
              notesHere.push({
                stringIdx: 5 - lineIdx,
                fret,
                technique,
              });
            }
          }

          if (notesHere.length > 0) {
            blockCols.push({
              blockIdx,
              charCol: col,
              stepIndex: 0, // assigned globally below
              beatsFromStart: 0, // assigned below
              notes: notesHere,
            });
            col += maxDigits;
          } else {
            col += 1;
          }
        }

        blocks.push({
          blockIdx,
          section: currentSection,
          lines: slice,
          prefixLen,
          columns: blockCols,
        });

        currentSection = undefined;
        i += 6;
        continue;
      }
    }

    i++;
  }

  // Assign global step indices and proportional beat timings
  const allSteps: ParsedTabColumn[] = [];
  let beatCursor = 0;

  blocks.forEach((blk) => {
    blk.columns.forEach((col, cIdx) => {
      col.stepIndex = allSteps.length;
      if (cIdx === 0) {
        if (allSteps.length > 0) beatCursor += 0.5;
      } else {
        const charGap = Math.max(1, col.charCol - blk.columns[cIdx - 1].charCol);
        // Heuristic: 2-3 chars = 0.5 beat (eighth note), 4-5 chars = 1 beat, etc.
        const deltaBeats = Math.min(2.0, Math.max(0.25, Math.round((charGap / 2.5) * 4) / 4));
        beatCursor += deltaBeats;
      }
      col.beatsFromStart = beatCursor;
      allSteps.push(col);
    });
  });

  return {
    title,
    rawText,
    blocks,
    allSteps,
    totalBeats: beatCursor + 1,
  };
}

export function getStepMidis(
  step: ParsedTabColumn,
  tuning: Tuning,
  capo = 0
): number[] {
  return step.notes.map((n) => tuning.notes[n.stringIdx] + n.fret + capo);
}

// Built-in ready-to-test ASCII tabs (Indie Acoustic Fingerpicking, Classical, Hybrid)
export interface SavedAsciiTab {
  id: string;
  title: string;
  artist: string;
  bpm: number;
  capo: number;
  sourceUrl?: string;
  rawText: string;
  isBuiltin?: boolean;
}

export const BUILTIN_ASCII_TABS: SavedAsciiTab[] = [
  {
    id: 'indie_acoustic_arpeggio',
    title: 'Indie Acoustic Fingerpicking (Midwest / Folk Style)',
    artist: 'FretLab Demo (Capo 2 · Warm 8th-Note Arpeggio)',
    bpm: 112,
    capo: 2,
    sourceUrl: 'https://tabs.ultimate-guitar.com/tab/slaughter-beach-dog/acolyte-tabs-1935019',
    isBuiltin: true,
    rawText: `[Intro - Fingerpicked Acoustic]
e|-------0-----------0---|-------0-----------0---|
B|-----1---1-------1---1-|-----1---1-------1---1-|
G|---0-------0---0-------|---2-------2---2-------|
D|-----------------------|-----------------------|
A|-3-----------3---------|-0-----------0---------|
E|-----------------------|-----------------------|

[Verse - Walking Bass & Hammer-On]
e|-------0-----------0---|-------3-----------0---|
B|-----1---1-------1---1-|-----0---0-------1---1-|
G|---2-------2---0-------|---0-------0---0-------|
D|-3-----------2---------|-------------2---------|
A|-----------------------|-----------------------|
E|-----------------------|-3---------------------|`,
  },
  {
    id: 'classical_romanza_ascii',
    title: 'Spanish Romance (Romanza) — ASCII Tab',
    artist: 'Anonymous (Classtab.org Style)',
    bpm: 92,
    capo: 0,
    sourceUrl: 'https://www.classtab.org/anonroma.txt',
    isBuiltin: true,
    rawText: `[Part A - 3/4 Arpeggio]
e|-7-----7-----7-----|-7-----5-----3-----|
B|---0-----0-----0---|---0-----0-----0---|
G|-----0-----0-----0-|-----0-----0-----0-|
D|-------------------|-------------------|
A|-------------------|-------------------|
E|-0-----------------|-0-----------------|

[Part A - Resolution]
e|-3-----2-----0-----|-0-----3-----7-----|
B|---0-----0-----0---|---0-----0-----0---|
G|-----0-----0-----0-|-----0-----0-----0-|
D|-------------------|-------------------|
A|-------------------|-------------------|
E|-0-----------------|-0-----------------|`,
  },
  {
    id: 'math_hybrid_ascii',
    title: 'Clean Hybrid-Picked Maj9 Riff — ASCII Tab',
    artist: 'Modern Math-Rock / Hybrid Demo',
    bpm: 116,
    capo: 0,
    isBuiltin: true,
    rawText: `[Main Riff - Pick + M + R]
e|-----3-------7-----|-------0---12------|
B|---3---5---3---5---|-----3-------12----|
G|-4-------4---------|---4---------------|
D|---------2---------|-2-----------------|
A|-3-----------------|-------------------|
E|-------------------|-0-----------------|`,
  },
];

const SAVED_TABS_KEY = 'fretlab_saved_ascii_tabs_v1';

export function loadSavedAsciiTabs(): SavedAsciiTab[] {
  try {
    const raw = localStorage.getItem(SAVED_TABS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveAsciiTabs(tabs: SavedAsciiTab[]): void {
  localStorage.setItem(SAVED_TABS_KEY, JSON.stringify(tabs));
}
