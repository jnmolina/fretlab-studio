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
  const [activeNotesNow, setActiveNotesNow] = useState<number[]>([]);
  const [importedToast, setImportedToast] = useState<boolean>(false);

  const rafRef = useRef<number | null>(null);
  const timersRef = useRef<number[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const stopStream = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setIsPlaying(false);
    setActiveNotesNow([]);
  };

  useEffect(() => {
    return () => stopStream();
  }, []);

  const selectBuiltInPiece = (piece: ClasstabPiece) => {
    stopStream();
    setSelectedPiece(piece);
    setActiveMidiData(classtabPieceToParsedMidi(piece));
    setCurrentTimeSec(0);
    setUrlError(null);
  };

  const startStream = (midiToPlay: ParsedMidi = activeMidiData) => {
    stopStream();
    if (midiToPlay.notes.length === 0) return;

    setIsPlaying(true);
    const startWallMs = performance.now();
    const totalScaledSec = Math.max(0.5, midiToPlay.durationSec / speed);

    // Schedule each MIDI note through Web Audio + live fretboard highlight
    midiToPlay.notes.forEach((ev) => {
      const onsetMs = (ev.timeSec / speed) * 1000;
      const durSec = Math.max(0.15, ev.durationSec / speed);

      const onId = window.setTimeout(() => {
        audio.playNote(ev.midi, tone, Math.min(2.2, durSec * 1.25), 0, ev.velocity);
        setActiveNotesNow((prev) => [...prev, ev.midi]);
      }, onsetMs);

      const offId = window.setTimeout(() => {
        setActiveNotesNow((prev) => {
          const idx = prev.indexOf(ev.midi);
          if (idx === -1) return prev;
          const next = [...prev];
          next.splice(idx, 1);
          return next;
        });
      }, onsetMs + Math.min(1200, durSec * 900));

      timersRef.current.push(onId, offId);
    });

    // End / Loop timer
    const endId = window.setTimeout(() => {
      if (loop) {
        startStream(midiToPlay);
      } else {
        stopStream();
        setCurrentTimeSec(0);
      }
    }, totalScaledSec * 1000 + 250);
    timersRef.current.push(endId);

    // Smooth progress bar update
    const tick = () => {
      const elapsedSec = (performance.now() - startWallMs) / 1000;
      setCurrentTimeSec(Math.min(midiToPlay.durationSec, elapsedSec * speed));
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
      setIsLoadingUrl(false);
      startStream(parsed);
    } catch {
      setIsLoadingUrl(false);
      setUrlError(
        'Browser CORS blocked direct streaming from that URL. Download the .mid file from classtab.org and drop it into the uploader below to stream and convert it to a tab instantly!'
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

  // Map currently sounding MIDI notes onto the Live 6-String Fretboard
  const liveMidiOverrides: FretNoteOverride[] | undefined = useMemo(() => {
    if (activeNotesNow.length === 0) return undefined;
    const used = new Set<number>();
    const overrides: FretNoteOverride[] = [];
    const sorted = [...activeNotesNow].sort((a, b) => a - b);
    for (const midi of sorted) {
      const pos = midiToGuitarPosition(midi, tuning, used);
      if (pos) {
        used.add(pos.stringIdx);
        overrides.push({
          stringIdx: pos.stringIdx,
          fret: pos.fret,
          finger: getNoteName(midi, preferFlat),
          isRoot: midi % 12 === rootPc,
        });
      }
    }
    return overrides.length > 0 ? overrides : undefined;
  }, [activeNotesNow, tuning, rootPc, preferFlat]);

  const progressPct =
    activeMidiData.durationSec > 0
      ? Math.min(100, (currentTimeSec / activeMidiData.durationSec) * 100)
      : 0;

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
              Browse thousands of free classical guitar ASCII tabs &amp; MIDI files on{' '}
              <a
                href="https://www.classtab.org/"
                target="_blank"
                rel="noopener noreferrer"
                className="font-bold text-cyan-300 underline decoration-cyan-500/50 hover:text-cyan-200"
              >
                classtab.org
              </a>
              , stream built-in classical repertoire below, or drop any <code className="text-amber-200">.mid</code> file to watch it play live on the guitar neck and import it into the Tab Editor.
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

        {/* Direct Composer Shortcuts on classtab.org */}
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

      {/* Main Bento Split: Left Library + MIDI Uploader | Right Live MIDI Streamer + Fretboard */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left Column (4 cols): Curated Classtab Repertoire + Custom .mid Loader */}
        <div className="space-y-4 lg:col-span-4">
          {/* Upload / Stream Any .mid File */}
          <div className="rounded-2xl border border-cyan-500/30 bg-[#0e111a] p-4 space-y-3">
            <div className="text-xs font-bold uppercase tracking-wider text-cyan-300">
              Stream Any .MID File (Classtab / Open Source)
            </div>

            {/* Drag/Drop or File Picker */}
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

            {/* Paste Direct .mid URL */}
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

        {/* Right Column (8 cols): Active MIDI Stream Player + Live Fretboard */}
        <div className="space-y-4 lg:col-span-8">
          <div className="rounded-2xl border border-white/[0.08] bg-[#0e111a] p-5 shadow-2xl space-y-4">
            {/* Stream Title & Transport */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-4">
              <div>
                <div className="flex items-center gap-2 font-mono text-[11px] text-cyan-300">
                  <span>MIDI STREAM READY</span>
                  <span>·</span>
                  <span>{activeMidiData.notes.length} Notes</span>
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

            {/* Stream Progress Bar */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between font-mono text-[11px] text-slate-400">
                <span>
                  {currentTimeSec.toFixed(1)}s / {activeMidiData.durationSec.toFixed(1)}s
                </span>
                <span>
                  {activeNotesNow.length > 0
                    ? `Sounding: ${activeNotesNow
                        .map((m) => getNoteName(m, preferFlat))
                        .join(' + ')}`
                    : 'Press Stream MIDI to follow live on the guitar neck'}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-900">
                <div
                  className="h-full bg-gradient-to-r from-amber-500 to-cyan-400 transition-all duration-75"
                  style={{ width: `${progressPct}%` }}
                />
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
                <strong className="text-cyan-300">Want to edit or slow-drill this as a 6-string tab?</strong>{' '}
                Convert the streamed MIDI notes automatically onto {tuning.name} and open it in your Coach Tab Studio.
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
