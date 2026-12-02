import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Square,
  Upload,
  ExternalLink,
  Link2,
  Repeat,
  FileMusic,
  ArrowRight,
  Gauge,
  AlertCircle,
  Check,
} from 'lucide-react';
import { audio, GuitarTone } from '../lib/audio';
import { getNoteName, Tuning } from '../lib/theory';
import {
  MidiNoteEvent,
  midiToGuitarPosition,
  midiToTabColumns,
  parseMidiArrayBuffer,
  ParsedMidi,
} from '../lib/midiParser';
import {
  CLASSTAB_REPERTOIRE,
  ClasstabPiece,
  classtabPieceToParsedMidi,
} from '../lib/randomizer';
import { TabLesson } from '../lib/tabStore';
import { Fretboard, FretNoteOverride } from './Fretboard';

interface ClasstabMidiViewProps {
  tuning: Tuning;
  tone: GuitarTone;
  rootPc: number;
  preferFlat: boolean;
  onImportMidiToTabEditor: (lesson: TabLesson) => void;
}

interface StreamStep {
  index: number;
  timeSec: number;
  durationSec: number;
  events: MidiNoteEvent[];
  frets: (number | null)[]; // index 0 = low E .. index 5 = high e
  noteNames: string[];
}

const CLASSTAB_LINKS = [
  { label: 'Classtab.org Home', url: 'https://www.classtab.org/' },
  { label: 'J.S. Bach', url: 'https://www.classtab.org/#bach' },
  { label: 'Francisco Tárrega', url: 'https://www.classtab.org/#tarrega' },
  { label: 'Fernando Sor', url: 'https://www.classtab.org/#sor' },
  { label: 'Mauro Giuliani', url: 'https://www.classtab.org/#giuliani' },
  { label: 'Matteo Carcassi', url: 'https://www.classtab.org/#carcassi' },
  { label: 'Heitor Villa-Lobos', url: 'https://www.classtab.org/#villa-lobos' },
];

export const ClasstabMidiView: React.FC<ClasstabMidiViewProps> = ({
  tuning,
  tone,
  rootPc,
  preferFlat,
  onImportMidiToTabEditor,
}) => {
  const [selectedPiece, setSelectedPiece] = useState<ClasstabPiece>(
    CLASSTAB_REPERTOIRE[0]
  );
  const [activeMidiData, setActiveMidiData] = useState<ParsedMidi>(() =>
    classtabPieceToParsedMidi(CLASSTAB_REPERTOIRE[0])
  );
  const [midiUrl, setMidiUrl] = useState<string>('');
  const [urlError, setUrlError] = useState<string | null>(null);
  const [isLoadingUrl, setIsLoadingUrl] = useState<boolean>(false);

  // Playback engine state
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [speed, setSpeed] = useState<number>(1.0);
  const [loop, setLoop] = useState<boolean>(true);
  const [currentTimeSec, setCurrentTimeSec] = useState<number>(0);
  const [activeStepIdx, setActiveStepIdx] = useState<number>(0);
  const [importedToast, setImportedToast] = useState<boolean>(false);

  const rafRef = useRef<number | null>(null);
  const timersRef = useRef<number[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const activeStepBtnRef = useRef<HTMLButtonElement | null>(null);

  // Group MIDI note events into synchronized chord/note steps mapped onto the 6 guitar strings
  const streamSteps: StreamStep[] = useMemo(() => {
    const groups: MidiNoteEvent[][] = [];
    for (const ev of activeMidiData.notes) {
      const last = groups[groups.length - 1];
      if (last && Math.abs(ev.timeSec - last[0].timeSec) < 0.045) {
        last.push(ev);
      } else {
        groups.push([ev]);
      }
      if (groups.length >= 128) break; // Keep UI snappy even for huge MIDI files
    }

    return groups.map((grp, idx) => {
      const sorted = [...grp].sort((a, b) => a.midi - b.midi);
      const frets: (number | null)[] = [null, null, null, null, null, null];
      const used = new Set<number>();
      const noteNames: string[] = [];

      for (const ev of sorted) {
        noteNames.push(getNoteName(ev.midi, preferFlat));
        const pos = midiToGuitarPosition(ev.midi, tuning, used);
        if (pos) {
          frets[pos.stringIdx] = pos.fret;
          used.add(pos.stringIdx);
        }
      }

      const maxDur = sorted.reduce((m, e) => Math.max(m, e.durationSec), 0.25);
      return {
        index: idx,
        timeSec: sorted[0].timeSec,
        durationSec: maxDur,
        events: sorted,
        frets,
        noteNames,
      };
    });
  }, [activeMidiData, tuning, preferFlat]);

  const stopStream = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setIsPlaying(false);
  };

  useEffect(() => {
    return () => stopStream();
  }, []);

  // Auto-scroll active playhead column into view during playback
  useEffect(() => {
    if (isPlaying && activeStepBtnRef.current) {
      activeStepBtnRef.current.scrollIntoView({
        behavior: 'smooth',
        inline: 'center',
        block: 'nearest',
      });
    }
  }, [activeStepIdx, isPlaying]);

  const selectBuiltInPiece = (piece: ClasstabPiece) => {
    stopStream();
    setSelectedPiece(piece);
    setActiveMidiData(classtabPieceToParsedMidi(piece));
    setCurrentTimeSec(0);
    setActiveStepIdx(0);
    setUrlError(null);
  };

  const auditionStep = (st: StreamStep) => {
    setActiveStepIdx(st.index);
    setCurrentTimeSec(st.timeSec);
    st.events.forEach((ev, idx) => {
      audio.playNote(ev.midi, tone, Math.min(1.6, Math.max(0.35, ev.durationSec)), idx * 0.015, ev.velocity);
    });
  };

  const startStream = (stepsToPlay: StreamStep[] = streamSteps, totalDuration = activeMidiData.durationSec) => {
    stopStream();
    if (stepsToPlay.length === 0) return;

    setIsPlaying(true);
    const startWallMs = performance.now();
    const totalScaledSec = Math.max(0.5, totalDuration / speed);

    stepsToPlay.forEach((st) => {
      const onsetMs = (st.timeSec / speed) * 1000;
      const durSec = Math.max(0.18, st.durationSec / speed);

      const id = window.setTimeout(() => {
        setActiveStepIdx(st.index);
        st.events.forEach((ev, i) => {
          audio.playNote(ev.midi, tone, Math.min(2.0, durSec * 1.25), i * 0.012, ev.velocity);
        });
      }, onsetMs);
      timersRef.current.push(id);
    });

    const endId = window.setTimeout(() => {
      if (loop) {
        startStream(stepsToPlay, totalDuration);
      } else {
        stopStream();
        setCurrentTimeSec(0);
        setActiveStepIdx(0);
      }
    }, totalScaledSec * 1000 + 250);
    timersRef.current.push(endId);

    const tick = () => {
      const elapsedSec = (performance.now() - startWallMs) / 1000;
      setCurrentTimeSec(Math.min(totalDuration, elapsedSec * speed));
      if (elapsedSec < totalScaledSec + 0.1) {
        rafRef.current = requestAnimationFrame(tick);
      }
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const handleFileUpload = async (file: File) => {
    setUrlError(null);
    stopStream();
    try {
      const buf = await file.arrayBuffer();
      const parsed = parseMidiArrayBuffer(buf, file.name.replace(/\.mid$/i, ''));
      setActiveMidiData(parsed);
      setCurrentTimeSec(0);
      setActiveStepIdx(0);
    } catch (err) {
      setUrlError(
        err instanceof Error ? err.message : 'Could not parse this .mid file.'
      );
    }
  };

  const handleStreamFromUrl = async () => {
    const trimmed = midiUrl.trim();
    if (!trimmed) return;
    setUrlError(null);
    setIsLoadingUrl(true);
    stopStream();

    try {
      const res = await fetch(trimmed);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = await res.arrayBuffer();
      const fileName = trimmed.split('/').pop()?.replace(/\.mid$/i, '') || 'Streamed MIDI';
      const parsed = parseMidiArrayBuffer(buf, fileName);
      setActiveMidiData(parsed);
      setCurrentTimeSec(0);
      setActiveStepIdx(0);
      setIsLoadingUrl(false);
    } catch {
      setIsLoadingUrl(false);
      setUrlError(
        'Browser CORS blocked direct streaming from that URL. Download the .mid file from classtab.org and drop it into the uploader below to stream and view its notes instantly!'
      );
    }
  };

  const handleImportToEditor = () => {
    const columns = midiToTabColumns(activeMidiData, tuning, 32);
    if (columns.length === 0) return;
    const customLesson: TabLesson = {
      id: `midi_${Date.now()}`,
      title: activeMidiData.name,
      stage: 'custom',
      bandTag: 'Classtab / MIDI',
      bpm: activeMidiData.bpm,
      tone,
      grooveId: 'acoustic_bossa',
      rootPc,
      harmonyMode: 'off',
      description: `Imported from MIDI stream (${activeMidiData.notes.length} notes mapped to ${tuning.name}).`,
      isCustom: true,
      columns,
    };
    onImportMidiToTabEditor(customLesson);
    setImportedToast(true);
    window.setTimeout(() => setImportedToast(false), 2000);
  };

  // Current step (always shows the active or selected step cleanly on the Fretboard!)
  const currentStep = streamSteps[activeStepIdx] ?? streamSteps[0] ?? null;

  const liveMidiOverrides: FretNoteOverride[] | undefined = useMemo(() => {
    if (!currentStep) return undefined;
    const overrides: FretNoteOverride[] = [];
    currentStep.frets.forEach((fret, strIdx) => {
      if (fret !== null) {
        const midi = tuning.notes[strIdx] + fret;
        overrides.push({
          stringIdx: strIdx,
          fret,
          finger: getNoteName(midi, preferFlat),
          isRoot: midi % 12 === rootPc,
        });
      }
    });
    return overrides.length > 0 ? overrides : undefined;
  }, [currentStep, tuning, rootPc, preferFlat]);

  const progressPct =
    activeMidiData.durationSec > 0
      ? Math.min(100, (currentTimeSec / activeMidiData.durationSec) * 100)
      : 0;

  const displayStrIndices = [5, 4, 3, 2, 1, 0]; // High e down to Low E

  return (
    <div className="space-y-5">
      {/* Top Open-Source Classtab.org Portal Banner */}
      <div className="rounded-2xl border border-amber-500/30 bg-gradient-to-r from-[#111421] via-amber-950/20 to-[#111421] p-4 shadow-xl space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
              <FileMusic className="h-4 w-4" />
              <span>Open-Source Guitar Tabs &amp; Live MIDI Streamer</span>
            </div>
            <p className="mt-1 text-xs text-slate-300">
              Browse free classical guitar ASCII tabs &amp; MIDI files on{' '}
              <a
                href="https://www.classtab.org/"
                target="_blank"
                rel="noopener noreferrer"
                className="font-bold text-cyan-300 underline decoration-cyan-500/50 hover:text-cyan-200"
              >
                classtab.org
              </a>
              , stream repertoire below with live synced 6-string tab &amp; note display, or drop any <code className="text-amber-200">.mid</code> file to play it on the guitar neck.
            </p>
          </div>
          <a
            href="https://www.classtab.org/"
            target="_blank"
            rel="noopener noreferrer"
            className="flex shrink-0 items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-extrabold text-slate-950 shadow-md shadow-amber-500/20 hover:bg-amber-400"
          >
            <span>Open Classtab.org</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 font-mono text-[10px] font-bold uppercase text-slate-400">
            Browse Free Tabs:
          </span>
          {CLASSTAB_LINKS.map((lk) => (
            <a
              key={lk.label}
              href={lk.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#07090e] px-2.5 py-1 text-[11px] font-semibold text-slate-300 transition-colors hover:border-cyan-400/50 hover:text-cyan-200"
            >
              <span>{lk.label}</span>
              <ExternalLink className="h-2.5 w-2.5 opacity-60" />
            </a>
          ))}
        </div>
      </div>

      {/* Main Bento Split */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left Column (4 cols): Custom .mid Loader + Built-in Repertoire */}
        <div className="space-y-4 lg:col-span-4">
          <div className="rounded-2xl border border-cyan-500/30 bg-[#0e111a] p-4 space-y-3">
            <div className="text-xs font-bold uppercase tracking-wider text-cyan-300">
              Stream Any .MID File (Classtab / Open Source)
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".mid,.midi,audio/midi"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFileUpload(file);
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const file = e.dataTransfer.files?.[0];
                if (file) handleFileUpload(file);
              }}
              className="flex w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-cyan-500/40 bg-cyan-500/5 px-4 py-4 text-center transition-all hover:border-cyan-400 hover:bg-cyan-500/10"
            >
              <Upload className="h-5 w-5 text-cyan-400" />
              <span className="text-xs font-bold text-slate-100">
                Drop or Select a .MID File
              </span>
              <span className="text-[11px] text-slate-400">
                Download any MIDI from classtab.org &amp; stream it live
              </span>
            </button>

            <div className="flex items-center gap-1.5">
              <div className="flex flex-1 items-center gap-1.5 rounded-xl border border-white/10 bg-[#07090e] px-2.5 py-1.5">
                <Link2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <input
                  type="url"
                  value={midiUrl}
                  onChange={(e) => setMidiUrl(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleStreamFromUrl();
                  }}
                  placeholder="Paste direct .mid URL..."
                  className="w-full bg-transparent text-xs text-slate-200 placeholder-slate-500 focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={handleStreamFromUrl}
                disabled={isLoadingUrl}
                className="rounded-xl bg-cyan-400 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-cyan-300 disabled:opacity-50"
              >
                {isLoadingUrl ? '...' : 'Stream'}
              </button>
            </div>

            {urlError && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] text-amber-200">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                <span>{urlError}</span>
              </div>
            )}
          </div>

          {/* Built-in Classtab Repertoire Streams */}
          <div className="rounded-2xl border border-white/[0.08] bg-[#0e111a] p-4 space-y-2.5">
            <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Instant Classtab Repertoire Streams ({CLASSTAB_REPERTOIRE.length})
            </div>
            <div className="space-y-2">
              {CLASSTAB_REPERTOIRE.map((piece) => {
                const active =
                  activeMidiData.name === `${piece.composer} — ${piece.title}`;
                return (
                  <div
                    key={piece.id}
                    onClick={() => selectBuiltInPiece(piece)}
                    className={`cursor-pointer rounded-xl border p-3 transition-all ${
                      active
                        ? 'border-amber-400/70 bg-amber-500/10'
                        : 'border-white/[0.06] bg-[#07090e] hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-center justify-between font-mono text-[10px]">
                      <span className="font-bold text-cyan-400">{piece.composer}</span>
                      <span className="text-amber-300">
                        {piece.keyLabel} · {piece.bpm} BPM
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs font-bold text-slate-100">
                      {piece.title}
                    </div>
                    <div className="mt-1.5 flex items-center justify-between">
                      <span className="text-[10px] text-slate-400">{piece.difficulty}</span>
                      <a
                        href={piece.classtabUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold text-cyan-300 hover:underline"
                      >
                        <span>Full ASCII Tab</span>
                        <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Column (8 cols): Active MIDI Stream Player + Live Fretboard + Live 6-String Tab & Notes */}
        <div className="space-y-4 lg:col-span-8">
          <div className="rounded-2xl border border-white/[0.08] bg-[#0e111a] p-5 shadow-2xl space-y-4">
            {/* Stream Title & Transport */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-4">
              <div>
                <div className="flex items-center gap-2 font-mono text-[11px] text-cyan-300">
                  <span>MIDI STREAM READY</span>
                  <span>·</span>
                  <span>{streamSteps.length} Steps ({activeMidiData.notes.length} Notes)</span>
                  <span>·</span>
                  <span>{activeMidiData.bpm} BPM</span>
                </div>
                <h3 className="mt-0.5 text-lg font-extrabold text-white">
                  {activeMidiData.name}
                </h3>
                {selectedPiece &&
                  activeMidiData.name ===
                    `${selectedPiece.composer} — ${selectedPiece.title}` && (
                    <p className="mt-1 text-xs text-slate-400">
                      {selectedPiece.midiNoteHint} {selectedPiece.description}
                    </p>
                  )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => (isPlaying ? stopStream() : startStream())}
                  className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition-all ${
                    isPlaying
                      ? 'bg-rose-500 text-white shadow-lg shadow-rose-500/20'
                      : 'bg-amber-500 text-slate-950 hover:bg-amber-400 shadow-lg shadow-amber-500/20'
                  }`}
                >
                  {isPlaying ? (
                    <Square className="h-3.5 w-3.5" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                  <span>{isPlaying ? 'Stop Stream' : 'Stream MIDI'}</span>
                </button>

                {/* Speed Multiplier */}
                <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-[#07090e] p-1 text-xs">
                  <Gauge className="ml-1.5 h-3.5 w-3.5 text-cyan-400" />
                  {[0.5, 0.75, 1, 1.25].map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      onClick={() => {
                        setSpeed(sp);
                        if (isPlaying) stopStream();
                      }}
                      className={`rounded-lg px-2 py-1 font-mono text-[11px] font-bold ${
                        speed === sp
                          ? 'bg-cyan-400 text-slate-950'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {Math.round(sp * 100)}%
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setLoop(!loop)}
                  className={`flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-bold ${
                    loop
                      ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                      : 'border-white/10 bg-[#07090e] text-slate-400'
                  }`}
                >
                  <Repeat className="h-3.5 w-3.5" />
                  <span>Loop</span>
                </button>
              </div>
            </div>

            {/* Stream Progress Bar & Active Note Badges */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
                <span className="text-slate-400">
                  {currentTimeSec.toFixed(1)}s / {activeMidiData.durationSec.toFixed(1)}s · Step{' '}
                  <strong className="text-amber-300">{activeStepIdx + 1}</strong>/{streamSteps.length}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-400">Active Note(s):</span>
                  {currentStep?.noteNames.map((n, i) => (
                    <span
                      key={i}
                      className="rounded-md bg-cyan-400 px-2 py-0.5 font-mono text-xs font-extrabold text-slate-950"
                    >
                      {n}
                    </span>
                  ))}
                </div>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-900">
                <div
                  className="h-full bg-gradient-to-r from-amber-500 to-cyan-400 transition-all duration-75"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            {/* Live MIDI 6-String Tab & Note Sequence Roll */}
            <div className="rounded-xl border border-white/[0.08] bg-[#080a10] p-3 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold text-amber-300">
                  Live Streaming 6-String Tab &amp; Notes (Click any step to audition)
                </span>
                <span className="font-mono text-[10px] text-slate-400">
                  Auto-mapped to {tuning.name}
                </span>
              </div>

              <div className="overflow-x-auto pb-1">
                <div className="inline-flex min-w-full flex-col">
                  {/* Note Names Header Row */}
                  <div className="mb-1 flex items-center">
                    <div className="w-11 shrink-0 font-mono text-[10px] font-bold text-cyan-400">
                      NOTE
                    </div>
                    {streamSteps.map((st) => {
                      const isActive = st.index === activeStepIdx;
                      return (
                        <button
                          key={st.index}
                          ref={isActive ? activeStepBtnRef : null}
                          type="button"
                          onClick={() => auditionStep(st)}
                          className={`mx-0.5 flex h-6 w-10 shrink-0 items-center justify-center rounded-md font-mono text-[10px] font-bold transition-colors ${
                            isActive
                              ? 'bg-amber-400 text-slate-950 shadow-sm'
                              : 'bg-white/[0.04] text-cyan-300 hover:bg-white/[0.1]'
                          }`}
                        >
                          {st.noteNames.join('+')}
                        </button>
                      );
                    })}
                  </div>

                  {/* 6 Guitar Tab Lines */}
                  <div className="relative rounded-lg border border-slate-800/80 bg-[#0d1018] py-1.5">
                    {displayStrIndices.map((strIdx) => (
                      <div key={strIdx} className="relative flex h-6 items-center">
                        <div className="w-11 shrink-0 text-center font-mono text-[11px] font-bold text-slate-400">
                          {tuning.labels[strIdx]}
                        </div>
                        <div className="pointer-events-none absolute left-11 right-0 top-1/2 h-[1px] -translate-y-1/2 bg-slate-700/60" />

                        {streamSteps.map((st) => {
                          const fretVal = st.frets[strIdx];
                          const isActive = st.index === activeStepIdx;
                          return (
                            <button
                              key={st.index}
                              type="button"
                              onClick={() => auditionStep(st)}
                              className={`relative z-10 mx-0.5 flex h-6 w-10 shrink-0 items-center justify-center font-mono text-xs ${
                                isActive ? 'bg-amber-500/15' : ''
                              }`}
                            >
                              {fretVal !== null ? (
                                <span
                                  className={`flex h-5 min-w-[22px] items-center justify-center rounded px-1 font-bold ${
                                    isActive
                                      ? 'bg-cyan-400 text-slate-950 scale-110 shadow'
                                      : 'bg-[#0d1018] text-amber-300'
                                  }`}
                                >
                                  {fretVal}
                                </span>
                              ) : (
                                <span className="text-slate-700">·</span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Live MIDI Fretboard Projection */}
            <Fretboard
              tuning={tuning}
              tone={tone}
              rootPc={rootPc}
              preferFlat={preferFlat}
              maxFrets={15}
              fretWindow={[0, 15]}
              labelMode="notes"
              chordOverride={liveMidiOverrides}
            />

            {/* Convert & Send to Tab Editor CTA */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cyan-500/30 bg-cyan-500/5 p-3.5">
              <div className="text-xs text-slate-300">
                <strong className="text-cyan-300">Want to edit or save this as a custom lesson?</strong>{' '}
                Send these mapped 6-string tab columns directly into your Coach Tab Studio.
              </div>
              <button
                type="button"
                onClick={handleImportToEditor}
                className="flex shrink-0 items-center gap-1.5 rounded-xl bg-cyan-400 px-4 py-2 text-xs font-extrabold text-slate-950 hover:bg-cyan-300"
              >
                {importedToast ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    <span>Sent to Tab Studio!</span>
                  </>
                ) : (
                  <>
                    <span>Import to Tab Editor</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
