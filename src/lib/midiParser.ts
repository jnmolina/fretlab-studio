import { Tuning } from './theory';
import { TabColumn } from './tabStore';

export interface MidiNoteEvent {
  midi: number;
  timeSec: number;
  durationSec: number;
  velocity: number;
  channel: number;
}

export interface ParsedMidi {
  name: string;
  bpm: number;
  durationSec: number;
  notes: MidiNoteEvent[];
}

/**
 * Lightweight, zero-dependency Standard MIDI File (SMF Type 0 & Type 1) parser.
 * Parses .mid ArrayBuffers downloaded from classtab.org or any open-source archive
 * into time-sorted note events for real-time Web Audio streaming and guitar tab mapping.
 */
export function parseMidiArrayBuffer(buffer: ArrayBuffer, fallbackName = 'Imported MIDI'): ParsedMidi {
  const view = new DataView(buffer);
  let offset = 0;

  const readStr = (len: number) => {
    let s = '';
    for (let i = 0; i < len; i++) {
      s += String.fromCharCode(view.getUint8(offset++));
    }
    return s;
  };

  const readUint32 = () => {
    const v = view.getUint32(offset);
    offset += 4;
    return v;
  };

  const readUint16 = () => {
    const v = view.getUint16(offset);
    offset += 2;
    return v;
  };

  const readVarLen = () => {
    let value = 0;
    let byte = 0;
    do {
      byte = view.getUint8(offset++);
      value = (value << 7) | (byte & 0x7f);
    } while (byte & 0x80 && offset < view.byteLength);
    return value;
  };

  const headerChunk = readStr(4);
  if (headerChunk !== 'MThd') {
    throw new Error('Not a valid Standard MIDI (.mid) file.');
  }
  const headerLen = readUint32();
  const format = readUint16();
  const trackCount = readUint16();
  const division = readUint16();
  if (headerLen > 6) {
    offset += headerLen - 6;
  }

  const ticksPerBeat = division & 0x8000 ? 480 : division;
  void format;

  interface RawTickEvent {
    tick: number;
    type: 'on' | 'off' | 'tempo';
    midi?: number;
    velocity?: number;
    channel?: number;
    microsecondsPerBeat?: number;
  }

  const rawEvents: RawTickEvent[] = [];
  let trackName = fallbackName;

  for (let t = 0; t < trackCount; t++) {
    if (offset + 8 > view.byteLength) break;
    const chunkType = readStr(4);
    const chunkLen = readUint32();
    const trackEnd = Math.min(view.byteLength, offset + chunkLen);

    if (chunkType !== 'MTrk') {
      offset = trackEnd;
      continue;
    }

    let tick = 0;
    let runningStatus = 0;

    while (offset < trackEnd) {
      const delta = readVarLen();
      tick += delta;
      if (offset >= trackEnd) break;

      let status = view.getUint8(offset);
      if (status < 0x80) {
        // Running status
        status = runningStatus;
      } else {
        offset++;
        if (status < 0xf0) runningStatus = status;
      }

      if (status === 0xff) {
        // Meta event
        const metaType = view.getUint8(offset++);
        const metaLen = readVarLen();
        if (metaType === 0x51 && metaLen === 3 && offset + 3 <= trackEnd) {
          const usPerBeat =
            (view.getUint8(offset) << 16) |
            (view.getUint8(offset + 1) << 8) |
            view.getUint8(offset + 2);
          rawEvents.push({ tick, type: 'tempo', microsecondsPerBeat: usPerBeat });
        } else if (metaType === 0x03 && metaLen > 0 && offset + metaLen <= trackEnd && trackName === fallbackName) {
          let nameStr = '';
          for (let i = 0; i < metaLen; i++) {
            nameStr += String.fromCharCode(view.getUint8(offset + i));
          }
          if (nameStr.trim()) trackName = nameStr.trim();
        }
        offset += metaLen;
      } else if (status === 0xf0 || status === 0xf7) {
        // SysEx
        const len = readVarLen();
        offset += len;
      } else {
        const eventType = status & 0xf0;
        const channel = status & 0x0f;

        if (eventType === 0x80 || eventType === 0x90) {
          const note = view.getUint8(offset++);
          const vel = view.getUint8(offset++);
          if (channel !== 9) {
            // Skip percussion channel 10 (index 9)
            if (eventType === 0x90 && vel > 0) {
              rawEvents.push({ tick, type: 'on', midi: note, velocity: vel / 127, channel });
            } else {
              rawEvents.push({ tick, type: 'off', midi: note, velocity: 0, channel });
            }
          }
        } else if (eventType === 0xa0 || eventType === 0xb0 || eventType === 0xe0) {
          offset += 2;
        } else if (eventType === 0xc0 || eventType === 0xd0) {
          offset += 1;
        }
      }
    }

    offset = trackEnd;
  }

  rawEvents.sort((a, b) => a.tick - b.tick);

  // Convert ticks to seconds using tempo map
  let currentTempoUs = 500000; // default 120 BPM
  let initialBpm = 120;
  let foundTempo = false;
  let lastTick = 0;
  let currentTimeSec = 0;

  const activeNotes = new Map<string, { midi: number; startSec: number; velocity: number; channel: number }>();
  const notes: MidiNoteEvent[] = [];

  for (const ev of rawEvents) {
    const dtTicks = ev.tick - lastTick;
    if (dtTicks > 0) {
      currentTimeSec += (dtTicks / ticksPerBeat) * (currentTempoUs / 1_000_000);
      lastTick = ev.tick;
    }

    if (ev.type === 'tempo' && ev.microsecondsPerBeat) {
      currentTempoUs = ev.microsecondsPerBeat;
      if (!foundTempo) {
        initialBpm = Math.round(60_000_000 / currentTempoUs);
        foundTempo = true;
      }
    } else if (ev.type === 'on' && ev.midi !== undefined) {
      const key = `${ev.channel}_${ev.midi}`;
      const existing = activeNotes.get(key);
      if (existing) {
        notes.push({
          midi: existing.midi,
          timeSec: existing.startSec,
          durationSec: Math.max(0.08, currentTimeSec - existing.startSec),
          velocity: existing.velocity,
          channel: existing.channel,
        });
      }
      activeNotes.set(key, {
        midi: ev.midi,
        startSec: currentTimeSec,
        velocity: ev.velocity ?? 0.8,
        channel: ev.channel ?? 0,
      });
    } else if (ev.type === 'off' && ev.midi !== undefined) {
      const key = `${ev.channel}_${ev.midi}`;
      const existing = activeNotes.get(key);
      if (existing) {
        notes.push({
          midi: existing.midi,
          timeSec: existing.startSec,
          durationSec: Math.max(0.08, currentTimeSec - existing.startSec),
          velocity: existing.velocity,
          channel: existing.channel,
        });
        activeNotes.delete(key);
      }
    }
  }

  // Close any lingering notes
  activeNotes.forEach((existing) => {
    notes.push({
      midi: existing.midi,
      timeSec: existing.startSec,
      durationSec: 0.6,
      velocity: existing.velocity,
      channel: existing.channel,
    });
  });

  notes.sort((a, b) => a.timeSec - b.timeSec || a.midi - b.midi);
  const durationSec = notes.reduce((max, n) => Math.max(max, n.timeSec + n.durationSec), 0);

  return {
    name: trackName,
    bpm: Math.min(220, Math.max(40, initialBpm)),
    durationSec,
    notes,
  };
}

/**
 * Maps a MIDI pitch to the most ergonomic guitar string (0=Low E .. 5=High e) and fret (0..19),
 * preferring open strings and lower classical positions (frets 0–9) when available.
 */
export function midiToGuitarPosition(
  midi: number,
  tuning: Tuning,
  usedStrings: Set<number> = new Set()
): { stringIdx: number; fret: number } | null {
  // Clamp octave into playable guitar range if MIDI is slightly out of bounds
  let pitch = midi;
  const minPlayable = tuning.notes[0];
  const maxPlayable = tuning.notes[5] + 19;
  while (pitch < minPlayable) pitch += 12;
  while (pitch > maxPlayable) pitch -= 12;

  let best: { stringIdx: number; fret: number; score: number } | null = null;

  for (let s = 0; s < 6; s++) {
    if (usedStrings.has(s)) continue;
    const fret = pitch - tuning.notes[s];
    if (fret >= 0 && fret <= 19) {
      // Favor open strings and frets 0–7
      const score = fret === 0 ? -2 : fret <= 7 ? fret : fret + 6;
      if (!best || score < best.score) {
        best = { stringIdx: s, fret, score };
      }
    }
  }

  return best ? { stringIdx: best.stringIdx, fret: best.fret } : null;
}

/**
 * Quantizes the first `maxColumns` note events of a ParsedMidi into editable TabColumns
 * so the user can import any .mid file directly into FretLab's 6-String Tab Editor.
 */
export function midiToTabColumns(
  parsed: ParsedMidi,
  tuning: Tuning,
  maxColumns = 32
): TabColumn[] {
  if (parsed.notes.length === 0) return [];

  // Group notes that start within 45ms of each other into simultaneous chord columns
  const groups: MidiNoteEvent[][] = [];
  for (const n of parsed.notes) {
    const last = groups[groups.length - 1];
    if (last && Math.abs(n.timeSec - last[0].timeSec) < 0.045) {
      last.push(n);
    } else {
      groups.push([n]);
    }
    if (groups.length >= maxColumns) break;
  }

  return groups.map((grp, idx) => {
    const frets: (number | null)[] = [null, null, null, null, null, null];
    const used = new Set<number>();
    // Sort low-to-high so bass gets lower strings
    const sorted = [...grp].sort((a, b) => a.midi - b.midi);
    for (const ev of sorted) {
      const pos = midiToGuitarPosition(ev.midi, tuning, used);
      if (pos) {
        frets[pos.stringIdx] = pos.fret;
        used.add(pos.stringIdx);
      }
    }
    const rh = grp.length > 1 ? 'p' : idx % 2 === 0 ? 'i' : 'm';
    return { frets, rh };
  });
}
