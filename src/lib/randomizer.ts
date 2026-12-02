import { GuitarTone } from './audio';
import { GrooveId } from '../components/BackingTrackBar';
import { getNoteName, PROGRESSIONS, SCALES, TuningId } from './theory';
import { BUILTIN_TAB_LESSONS, TabColumn, TabLesson } from './tabStore';
import { MidiNoteEvent, ParsedMidi } from './midiParser';

export type RandomChallengeKind = 'scale' | 'riff' | 'progression' | 'melody';

export interface RandomChallenge {
  kind: RandomChallengeKind;
  badge: string;
  title: string;
  subtitle: string;
  tip: string;
  rootPc: number;
  tone: GuitarTone;
  tuningId: TuningId;
  grooveId: GrooveId;
  bpm: number;
  // Optional payload depending on kind
  scaleId?: string;
  progressionId?: string;
  tabLesson?: TabLesson;
  previewMidis?: number[]; // Quick audio preview sequence
}

// Curated Classical / Fingerstyle Melodies for Randomizer AND Classtab.org MIDI Streamer
export interface ClasstabPiece {
  id: string;
  title: string;
  composer: string;
  difficulty: 'Intermediate' | 'Advanced';
  keyLabel: string;
  rootPc: number;
  bpm: number;
  classtabUrl: string;
  midiNoteHint: string;
  description: string;
  // Built-in playable MIDI note stream (zero-CORS instant streaming!)
  notes: MidiNoteEvent[];
}

function seqToMidiEvents(
  items: { midis: number[]; beats: number }[],
  bpm: number
): MidiNoteEvent[] {
  const secPerBeat = 60 / bpm;
  const out: MidiNoteEvent[] = [];
  let t = 0;
  for (const item of items) {
    const dur = item.beats * secPerBeat;
    for (const m of item.midis) {
      out.push({
        midi: m,
        timeSec: t,
        durationSec: Math.max(0.25, dur * 1.15),
        velocity: 0.82,
        channel: 0,
      });
    }
    t += dur;
  }
  return out;
}

export const CLASSTAB_REPERTOIRE: ClasstabPiece[] = [
  {
    id: 'bach_bourree_em',
    title: 'Bourrée in E Minor (BWV 996) — Opening Counterpoint',
    composer: 'J.S. Bach',
    difficulty: 'Intermediate',
    keyLabel: 'E Minor',
    rootPc: 4,
    bpm: 112,
    classtabUrl: 'https://www.classtab.org/jsb0996e.txt',
    midiNoteHint: 'Two-voice Baroque counterpoint: thumb bassline moving against singing treble.',
    description:
      'Essential classical guitar polyphony. Practice with alternating i-m on top and independent thumb (p) bass, then try hybrid picking on electric.',
    notes: seqToMidiEvents(
      [
        { midis: [64], beats: 0.5 },
        { midis: [66], beats: 0.5 },
        { midis: [67, 40], beats: 1 },
        { midis: [66, 47], beats: 0.5 },
        { midis: [64], beats: 0.5 },
        { midis: [63, 47], beats: 1 },
        { midis: [64, 52], beats: 0.5 },
        { midis: [66], beats: 0.5 },
        { midis: [59, 43], beats: 1 },
        { midis: [61, 45], beats: 0.5 },
        { midis: [63], beats: 0.5 },
        { midis: [64, 47], beats: 1 },
        { midis: [62, 50], beats: 0.5 },
        { midis: [60], beats: 0.5 },
        { midis: [59, 48], beats: 1 },
        { midis: [57, 45], beats: 0.5 },
        { midis: [55], beats: 0.5 },
        { midis: [54, 47], beats: 1 },
        { midis: [55, 43], beats: 0.5 },
        { midis: [57], beats: 0.5 },
        { midis: [59, 47], beats: 1.5 },
        { midis: [52, 40], beats: 1.5 },
      ],
      112
    ),
  },
  {
    id: 'romanza_anon',
    title: 'Romanza (Spanish Romance) — Arpeggio Theme',
    composer: 'Anonymous',
    difficulty: 'Intermediate',
    keyLabel: 'E Minor',
    rootPc: 4,
    bpm: 92,
    classtabUrl: 'https://www.classtab.org/anonroma.txt',
    midiNoteHint: 'Classic 3/4 p-a-m-i triplet arpeggio with singing melody on the 1st string.',
    description:
      'The ultimate right-hand ring-finger (a) projection study. Let the 1st-string melody sing louder than the inner m-i accompaniment.',
    notes: seqToMidiEvents(
      [
        { midis: [40, 71], beats: 0.5 },
        { midis: [59], beats: 0.5 },
        { midis: [55], beats: 0.5 },
        { midis: [71], beats: 0.5 },
        { midis: [59], beats: 0.5 },
        { midis: [55], beats: 0.5 },
        { midis: [71], beats: 0.5 },
        { midis: [59], beats: 0.5 },
        { midis: [55], beats: 0.5 },
        { midis: [40, 71], beats: 0.5 },
        { midis: [59], beats: 0.5 },
        { midis: [55], beats: 0.5 },
        { midis: [69], beats: 0.5 },
        { midis: [59], beats: 0.5 },
        { midis: [55], beats: 0.5 },
        { midis: [67], beats: 0.5 },
        { midis: [59], beats: 0.5 },
        { midis: [55], beats: 0.5 },
        { midis: [40, 67], beats: 0.5 },
        { midis: [59], beats: 0.5 },
        { midis: [55], beats: 0.5 },
        { midis: [66], beats: 0.5 },
        { midis: [59], beats: 0.5 },
        { midis: [55], beats: 0.5 },
        { midis: [64], beats: 0.5 },
        { midis: [59], beats: 0.5 },
        { midis: [55], beats: 0.5 },
      ],
      92
    ),
  },
  {
    id: 'tarrega_lagrima',
    title: 'Lágrima (Prelude in E Major) — Opening Phrase',
    composer: 'Francisco Tárrega',
    difficulty: 'Intermediate',
    keyLabel: 'E Major',
    rootPc: 4,
    bpm: 78,
    classtabUrl: 'https://www.classtab.org/tarlag.txt',
    midiNoteHint: 'Lyrical 6th-interval chord-melody across strings 1 and 3 with open bass resonance.',
    description:
      'Teaches clean left-hand position shifts up to the 9th fret while keeping open strings ringing underneath.',
    notes: seqToMidiEvents(
      [
        { midis: [40, 68], beats: 1 },
        { midis: [59], beats: 0.5 },
        { midis: [66], beats: 1 },
        { midis: [59], beats: 0.5 },
        { midis: [47, 68], beats: 1 },
        { midis: [59], beats: 0.5 },
        { midis: [69], beats: 1 },
        { midis: [59], beats: 0.5 },
        { midis: [45, 71], beats: 1 },
        { midis: [61], beats: 0.5 },
        { midis: [68], beats: 1 },
        { midis: [59], beats: 0.5 },
        { midis: [47, 66], beats: 1.5 },
        { midis: [40, 64], beats: 1.5 },
      ],
      78
    ),
  },
  {
    id: 'paganini_caprice24',
    title: 'Caprice No. 24 Theme (A Harmonic Minor)',
    composer: 'Niccolò Paganini',
    difficulty: 'Advanced',
    keyLabel: 'A Harmonic Minor',
    rootPc: 9,
    bpm: 120,
    classtabUrl: 'https://www.classtab.org/pagcap24.txt',
    midiNoteHint: 'Iconic neoclassical minor motif—bridges classical guitar directly to modern sweep & alternate picking.',
    description:
      'Features the raised 7th (G#) of A Harmonic Minor and rapid arpeggio leaps—great on both nylon acoustic and high-gain electric.',
    notes: seqToMidiEvents(
      [
        { midis: [57], beats: 0.5 },
        { midis: [57], beats: 0.25 },
        { midis: [60], beats: 0.25 },
        { midis: [59], beats: 0.25 },
        { midis: [57], beats: 0.25 },
        { midis: [64], beats: 0.5 },
        { midis: [64], beats: 0.25 },
        { midis: [67], beats: 0.25 },
        { midis: [65], beats: 0.25 },
        { midis: [64], beats: 0.25 },
        { midis: [69], beats: 0.5 },
        { midis: [69], beats: 0.25 },
        { midis: [72], beats: 0.25 },
        { midis: [71], beats: 0.25 },
        { midis: [69], beats: 0.25 },
        { midis: [68], beats: 0.5 },
        { midis: [64], beats: 0.5 },
        { midis: [59], beats: 0.5 },
        { midis: [57], beats: 1.0 },
      ],
      120
    ),
  },
  {
    id: 'sor_study_bm',
    title: 'Study in B Minor (Op. 35, No. 22 — Moonlight)',
    composer: 'Fernando Sor',
    difficulty: 'Intermediate',
    keyLabel: 'B Minor',
    rootPc: 11,
    bpm: 84,
    classtabUrl: 'https://www.classtab.org/sor35_22.txt',
    midiNoteHint: '3-voice fingerstyle texture: steady bass, inner harmonic pulse, and top-line phrasing.',
    description:
      'One of Segovia’s 20 famous Sor studies—trains clean barre efficiency and smooth voice leading across minor-key cadences.',
    notes: seqToMidiEvents(
      [
        { midis: [47], beats: 0.5 },
        { midis: [54], beats: 0.5 },
        { midis: [59], beats: 0.5 },
        { midis: [62], beats: 0.5 },
        { midis: [59], beats: 0.5 },
        { midis: [54], beats: 0.5 },
        { midis: [49], beats: 0.5 },
        { midis: [55], beats: 0.5 },
        { midis: [61], beats: 0.5 },
        { midis: [64], beats: 0.5 },
        { midis: [61], beats: 0.5 },
        { midis: [55], beats: 0.5 },
        { midis: [50], beats: 0.5 },
        { midis: [54], beats: 0.5 },
        { midis: [59], beats: 0.5 },
        { midis: [66], beats: 0.5 },
        { midis: [59], beats: 0.5 },
        { midis: [54], beats: 0.5 },
      ],
      84
    ),
  },
  {
    id: 'carcassi_etude7',
    title: 'Etude No. 7 in A Minor (Op. 60) — Tremolo / Alternate Study',
    composer: 'Matteo Carcassi',
    difficulty: 'Intermediate',
    keyLabel: 'A Minor',
    rootPc: 9,
    bpm: 104,
    classtabUrl: 'https://www.classtab.org/carc6007.txt',
    midiNoteHint: 'Driving bass melody under repeated treble triplets—great bridge to hybrid picking & pedal-point riffs.',
    description:
      'Builds right-hand stamina and thumb independence while moving through A minor, D minor, and E7 harmonic minor resolutions.',
    notes: seqToMidiEvents(
      [
        { midis: [45], beats: 0.5 },
        { midis: [64], beats: 0.25 },
        { midis: [64], beats: 0.25 },
        { midis: [48], beats: 0.5 },
        { midis: [64], beats: 0.25 },
        { midis: [64], beats: 0.25 },
        { midis: [52], beats: 0.5 },
        { midis: [64], beats: 0.25 },
        { midis: [64], beats: 0.25 },
        { midis: [57], beats: 0.5 },
        { midis: [64], beats: 0.25 },
        { midis: [64], beats: 0.25 },
        { midis: [56], beats: 0.5 },
        { midis: [64], beats: 0.25 },
        { midis: [64], beats: 0.25 },
        { midis: [52], beats: 0.5 },
        { midis: [64], beats: 0.25 },
        { midis: [64], beats: 0.25 },
      ],
      104
    ),
  },
];

export function classtabPieceToParsedMidi(piece: ClasstabPiece): ParsedMidi {
  const durationSec = piece.notes.reduce(
    (max, n) => Math.max(max, n.timeSec + n.durationSec),
    0
  );
  return {
    name: `${piece.composer} — ${piece.title}`,
    bpm: piece.bpm,
    durationSec,
    notes: piece.notes,
  };
}

/**
 * Generates a fresh random practice challenge across:
 * - Scale / Mode
 * - Riff / Technique Tab
 * - Chord Progression
 * - Classical / Melodic Phrase
 */
export function generateRandomChallenge(
  filter: 'all' | RandomChallengeKind = 'all'
): RandomChallenge {
  const kinds: RandomChallengeKind[] = ['scale', 'riff', 'progression', 'melody'];
  const chosenKind =
    filter === 'all' ? kinds[Math.floor(Math.random() * kinds.length)] : filter;

  if (chosenKind === 'scale') {
    const scale = SCALES[Math.floor(Math.random() * SCALES.length)];
    const rootPc = Math.floor(Math.random() * 12);
    const rootName = getNoteName(rootPc, rootPc === 5 || rootPc === 10 || rootPc === 3);
    const baseMidi = 48 + rootPc;
    const previewMidis = [...scale.intervals.map((i) => baseMidi + i), baseMidi + 12];
    return {
      kind: 'scale',
      badge: 'Random Scale / Mode',
      title: `${rootName} ${scale.name}`,
      subtitle: `Formula: ${scale.formula} · ${scale.category}`,
      tip: `${scale.classicalUse} — Modern Bridge: ${scale.modernUse}`,
      rootPc,
      tone: scale.id.includes('harmonic') ? 'highgain' : 'classical',
      tuningId: 'standard',
      grooveId: scale.id.includes('lydian') ? 'polyphia_trap' : 'basic_rock',
      bpm: 96,
      scaleId: scale.id,
      previewMidis,
    };
  }

  if (chosenKind === 'progression') {
    const prog = PROGRESSIONS[Math.floor(Math.random() * PROGRESSIONS.length)];
    const firstChord = prog.chords[0];
    return {
      kind: 'progression',
      badge: 'Random Chord Progression',
      title: prog.title,
      subtitle: `${prog.style} · ${prog.keyLabel} (${prog.bpm} BPM)`,
      tip: prog.voiceLeadingTip,
      rootPc: firstChord.rootPc,
      tone: prog.style.includes('Classical') ? 'classical' : 'electric',
      tuningId: prog.id.includes('deftones') || prog.id.includes('unearth') ? 'drop_d' : 'standard',
      grooveId: prog.style.includes('Classical') ? 'acoustic_bossa' : 'polyphia_trap',
      bpm: prog.bpm,
      progressionId: prog.id,
      previewMidis: firstChord.midiNotes,
    };
  }

  if (chosenKind === 'riff') {
    const lesson =
      BUILTIN_TAB_LESSONS[Math.floor(Math.random() * BUILTIN_TAB_LESSONS.length)];
    // Extract preview pitches from first 8 columns
    const stdTuning = [40, 45, 50, 55, 59, 64];
    const previewMidis: number[] = [];
    lesson.columns.slice(0, 8).forEach((col: TabColumn) => {
      const idx = col.frets.findIndex((f) => f !== null);
      if (idx >= 0 && col.frets[idx] !== null) {
        previewMidis.push(stdTuning[idx] + (col.frets[idx] as number));
      }
    });
    return {
      kind: 'riff',
      badge: 'Random Riff / Technique',
      title: lesson.title,
      subtitle: `${lesson.bandTag} · ${lesson.bpm} BPM`,
      tip: lesson.description,
      rootPc: lesson.rootPc,
      tone: lesson.tone,
      tuningId: 'standard',
      grooveId: lesson.grooveId,
      bpm: lesson.bpm,
      tabLesson: lesson,
      previewMidis,
    };
  }

  // Melody (from Classical / Classtab repertoire)
  const piece =
    CLASSTAB_REPERTOIRE[Math.floor(Math.random() * CLASSTAB_REPERTOIRE.length)];
  return {
    kind: 'melody',
    badge: 'Random Melody (Classtab.org)',
    title: `${piece.composer} — ${piece.title}`,
    subtitle: `${piece.keyLabel} · ${piece.difficulty} · ${piece.bpm} BPM`,
    tip: `${piece.midiNoteHint} ${piece.description}`,
    rootPc: piece.rootPc,
    tone: 'classical',
    tuningId: 'standard',
    grooveId: 'acoustic_bossa',
    bpm: piece.bpm,
    previewMidis: piece.notes.slice(0, 10).map((n) => n.midi),
  };
}
