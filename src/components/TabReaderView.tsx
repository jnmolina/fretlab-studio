import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Square,
  Repeat,
  Upload,
  Save,
  ExternalLink,
  Trash2,
  Eye,
  EyeOff,
  FileText,
  Gauge,
  Link2,
  Check,
  AlertCircle,
  Edit3,
} from 'lucide-react';
import { audio, GuitarTone } from '../lib/audio';
import { getNoteName, Tuning } from '../lib/theory';
import {
  BUILTIN_ASCII_TABS,
  getStepMidis,
  loadSavedAsciiTabs,
  parseAsciiTab,
  ParsedTabColumn,
  saveAsciiTabs,
  SavedAsciiTab,
} from '../lib/asciiTabParser';
import { Fretboard, FretNoteOverride } from './Fretboard';

interface TabReaderViewProps {
  tuning: Tuning;
  tone: GuitarTone;
  rootPc: number;
  preferFlat: boolean;
}

type TimingMode = 'auto' | 'eighth' | 'sixteenth' | 'quarter';

export const TabReaderView: React.FC<TabReaderViewProps> = ({
  tuning,
  tone,
  rootPc,
  preferFlat,
}) => {
  const [savedTabs, setSavedTabs] = useState<SavedAsciiTab[]>(() =>
    loadSavedAsciiTabs()
  );
  const [activeId, setActiveId] = useState<string>(BUILTIN_ASCII_TABS[0].id);

  // Editable reader state
  const [title, setTitle] = useState<string>(BUILTIN_ASCII_TABS[0].title);
  const [sourceUrl, setSourceUrl] = useState<string>(
    BUILTIN_ASCII_TABS[0].sourceUrl || ''
  );
  const [rawText, setRawText] = useState<string>(BUILTIN_ASCII_TABS[0].rawText);
  const [bpm, setBpm] = useState<number>(BUILTIN_ASCII_TABS[0].bpm);
  const [capo, setCapo] = useState<number>(BUILTIN_ASCII_TABS[0].capo);
  const [speedMult, setSpeedMult] = useState<number>(1.0);
  const [timingMode, setTimingMode] = useState<TimingMode>('auto');
  const [loop, setLoop] = useState<boolean>(true);
  const [showFretboard, setShowFretboard] = useState<boolean>(false);
  const [tabFontSize, setTabFontSize] = useState<'sm' | 'md' | 'lg'>('md');
  const [isEditingSource, setIsEditingSource] = useState<boolean>(false);

  // URL fetch helper state
  const [urlInput, setUrlInput] = useState<string>('');
  const [urlNotice, setUrlNotice] = useState<string | null>(null);
  const [isFetchingUrl, setIsFetchingUrl] = useState<boolean>(false);
  const [savedToast, setSavedToast] = useState<boolean>(false);

  // Playback state
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [activeStepIdx, setActiveStepIdx] = useState<number>(0);

  const timersRef = useRef<number[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const allTabs = [...savedTabs, ...BUILTIN_ASCII_TABS];

  const parsed = useMemo(() => parseAsciiTab(rawText, title), [rawText, title]);
  const effectiveBpm = Math.round(bpm * speedMult);

  const stopPlayback = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    setIsPlaying(false);
  };

  useEffect(() => {
    return () => stopPlayback();
  }, []);

  const loadTabItem = (item: SavedAsciiTab) => {
    stopPlayback();
    setActiveId(item.id);
    setTitle(item.title);
    setSourceUrl(item.sourceUrl || '');
    setRawText(item.rawText);
    setBpm(item.bpm);
    setCapo(item.capo);
    setActiveStepIdx(0);
    setIsEditingSource(false);
    setUrlNotice(null);
  };

  const playStepAudio = (step: ParsedTabColumn) => {
    const midis = getStepMidis(step, tuning, capo);
    if (midis.length === 1) {
      const isHarm = step.notes[0].technique === 'harm';
      audio.playNote(midis[0], tone, 0.9, 0, 0.85, isHarm);
    } else if (midis.length > 1) {
      midis.forEach((m, i) => {
        audio.playNote(m, tone, 1.1, i * 0.014, 0.8);
      });
    }
  };

  const startPlayback = (startFromIdx = activeStepIdx) => {
    stopPlayback();
    const steps = parsed.allSteps;
    if (steps.length === 0) return;

    const safeStart = startFromIdx >= steps.length ? 0 : startFromIdx;
    setIsPlaying(true);

    const secPerBeat = 60 / effectiveBpm;
    const baseBeatOffset = steps[safeStart].beatsFromStart;

    let totalDurationMs = 0;

    for (let i = safeStart; i < steps.length; i++) {
      const st = steps[i];
      let onsetSec = 0;

      if (timingMode === 'auto') {
        onsetSec = (st.beatsFromStart - baseBeatOffset) * secPerBeat;
      } else if (timingMode === 'eighth') {
        onsetSec = (i - safeStart) * (secPerBeat / 2);
      } else if (timingMode === 'sixteenth') {
        onsetSec = (i - safeStart) * (secPerBeat / 4);
      } else {
        onsetSec = (i - safeStart) * secPerBeat;
      }

      const onsetMs = onsetSec * 1000;
      totalDurationMs = Math.max(totalDurationMs, onsetMs);

      const id = window.setTimeout(() => {
        setActiveStepIdx(i);
        playStepAudio(st);
      }, onsetMs);
      timersRef.current.push(id);
    }

    const endId = window.setTimeout(() => {
      if (loop) {
        startPlayback(0);
      } else {
        setIsPlaying(false);
        setActiveStepIdx(0);
      }
    }, totalDurationMs + secPerBeat * 650);
    timersRef.current.push(endId);
  };

  const handleSaveTab = () => {
    const existingCustom = savedTabs.find((t) => t.id === activeId);
    const id = existingCustom ? existingCustom.id : `ascii_${Date.now()}`;
    const entry: SavedAsciiTab = {
      id,
      title: title.trim() || 'Saved Guitar Tab',
      artist: sourceUrl ? 'Saved Web Tab' : 'Custom ASCII Tab',
      bpm,
      capo,
      sourceUrl: sourceUrl.trim() || undefined,
      rawText,
      isBuiltin: false,
    };
    const next = existingCustom
      ? savedTabs.map((t) => (t.id === id ? entry : t))
      : [entry, ...savedTabs];
    setSavedTabs(next);
    saveAsciiTabs(next);
    setActiveId(id);
    setSavedToast(true);
    window.setTimeout(() => setSavedToast(false), 2000);
  };

  const handleDeleteSaved = (id: string) => {
    const next = savedTabs.filter((t) => t.id !== id);
    setSavedTabs(next);
    saveAsciiTabs(next);
    if (activeId === id) {
      loadTabItem(BUILTIN_ASCII_TABS[0]);
    }
  };

  const handleFileUpload = async (file: File) => {
    stopPlayback();
    const text = await file.text();
    setTitle(file.name.replace(/\.(txt|tab)$/i, ''));
    setRawText(text);
    setActiveStepIdx(0);
    setIsEditingSource(false);
  };

  const handleLoadUrl = async () => {
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    setUrlNotice(null);
    setIsFetchingUrl(true);
    setSourceUrl(trimmed);

    try {
      const res = await fetch(trimmed);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      if (text.includes('<html') || text.includes('<!DOCTYPE')) {
        throw new Error('HTML page');
      }
      const guessedTitle =
        trimmed.split('/').pop()?.replace(/\.(txt|tab)$/i, '') || 'Loaded Web Tab';
      setTitle(guessedTitle);
      setRawText(text);
      setActiveStepIdx(0);
      setIsEditingSource(false);
      setIsFetchingUrl(false);
    } catch {
      setIsFetchingUrl(false);
      setIsEditingSource(true);
      setUrlNotice(
        'Websites like Ultimate Guitar block direct browser fetching (CORS). Click "Open Link ↗" to copy the tab text, then paste it into the box below — FretLab will parse, display, and play it at your BPM!'
      );
    }
  };

  const activeStep = parsed.allSteps[activeStepIdx] ?? null;

  const liveFretOverrides: FretNoteOverride[] | undefined = useMemo(() => {
    if (!activeStep) return undefined;
    return activeStep.notes.map((n) => {
      const midi = tuning.notes[n.stringIdx] + n.fret + capo;
      return {
        stringIdx: n.stringIdx,
        fret: n.fret,
        finger: getNoteName(midi, preferFlat),
        isRoot: midi % 12 === rootPc,
      };
    });
  }, [activeStep, tuning, capo, rootPc, preferFlat]);

  return (
    <div className="grid gap-5 lg:grid-cols-12">
      {/* Left Sidebar (4 cols): Paste / URL Loader + Saved Tabs Library */}
      <div className="space-y-4 lg:col-span-4">
        {/* Load Tab from URL or File */}
        <div className="rounded-2xl border border-neutral-800 bg-[#141414] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-neutral-200">
              <FileText className="h-4 w-4 text-yellow-400" />
              <span>ASCII Tab Reader &amp; Player</span>
            </span>
            <button
              type="button"
              onClick={() => setIsEditingSource(!isEditingSource)}
              className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold transition-colors ${
                isEditingSource
                  ? 'border-blue-500 bg-blue-600 text-white'
                  : 'border-neutral-700 bg-neutral-900 text-neutral-200 hover:border-neutral-500'
              }`}
            >
              <Edit3 className="h-3 w-3" />
              <span>{isEditingSource ? 'Done Editing' : 'Paste / Edit Tab'}</span>
            </button>
          </div>

          <p className="text-xs text-neutral-400 leading-relaxed">
            Paste any 6-line ASCII guitar tab from{' '}
            <strong className="text-neutral-200">Ultimate Guitar</strong>,{' '}
            <strong className="text-neutral-200">Classtab.org</strong>, or a{' '}
            <code className="text-neutral-200">.txt</code> file to display it cleanly or play it back at any BPM.
          </p>

          {/* URL Bar */}
          <div className="flex items-center gap-1.5">
            <div className="flex flex-1 items-center gap-1.5 rounded-xl border border-neutral-800 bg-[#0a0a0a] px-2.5 py-1.5">
              <Link2 className="h-3.5 w-3.5 shrink-0 text-neutral-400" />
              <input
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleLoadUrl();
                }}
                placeholder="Paste Ultimate Guitar or .txt tab URL..."
                className="w-full bg-transparent text-xs text-neutral-200 placeholder-neutral-500 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={handleLoadUrl}
              disabled={isFetchingUrl}
              className="rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-500 disabled:opacity-50"
            >
              {isFetchingUrl ? '...' : 'Load'}
            </button>
          </div>

          {urlNotice && (
            <div className="rounded-xl border border-neutral-700 bg-neutral-900 p-2.5 text-[11px] text-neutral-300 space-y-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-yellow-400" />
                <span>{urlNotice}</span>
              </div>
              {urlInput.trim() && (
                <a
                  href={urlInput.trim()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-yellow-400 px-3 py-1 font-bold text-neutral-950 hover:bg-yellow-300"
                >
                  <span>Open Link to Copy Tab</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          )}

          {/* Upload .txt File */}
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.tab,text/plain"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleFileUpload(file);
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-neutral-700 bg-[#0a0a0a] py-2.5 text-xs font-semibold text-neutral-300 hover:border-blue-500 hover:text-white"
          >
            <Upload className="h-3.5 w-3.5 text-blue-400" />
            <span>Upload .TXT / .TAB File</span>
          </button>
        </div>

        {/* Saved & Demo Tabs List */}
        <div className="rounded-2xl border border-neutral-800 bg-[#141414] p-4 space-y-2.5">
          <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-neutral-400">
            Saved &amp; Example Tabs ({allTabs.length})
          </div>
          <div className="max-h-[460px] space-y-2 overflow-y-auto pr-1">
            {allTabs.map((item) => {
              const active = item.id === activeId;
              return (
                <div
                  key={item.id}
                  onClick={() => loadTabItem(item)}
                  className={`cursor-pointer rounded-xl border p-3 transition-colors ${
                    active
                      ? 'border-blue-500 bg-blue-600/15'
                      : 'border-neutral-800 bg-[#0a0a0a] hover:border-neutral-600'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                    <span className="truncate text-neutral-400">{item.artist}</span>
                    <span className="shrink-0 text-yellow-400">
                      {item.bpm} BPM {item.capo > 0 ? `· Capo ${item.capo}` : ''}
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs font-bold text-neutral-100">
                    {item.title}
                  </div>
                  <div className="mt-1.5 flex items-center justify-between">
                    {item.sourceUrl ? (
                      <a
                        href={item.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1 font-mono text-[10px] text-blue-400 hover:underline"
                      >
                        <span>Original Link</span>
                        <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    ) : (
                      <span className="font-mono text-[10px] text-neutral-500">
                        {item.isBuiltin ? 'Demo' : 'Saved locally'}
                      </span>
                    )}
                    {!item.isBuiltin && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteSaved(item.id);
                        }}
                        className="rounded p-1 text-neutral-500 hover:bg-neutral-800 hover:text-red-400"
                        title="Delete saved tab"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Right Main Area (8 cols): Transport + Optional Fretboard + Formatted Interactive ASCII Tab */}
      <div className="space-y-4 lg:col-span-8">
        {/* Transport & Controls Card */}
        <div className="rounded-2xl border border-neutral-800 bg-[#141414] p-4 shadow-xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-800 pb-3">
            <div className="flex-1 min-w-[200px]">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-lg border border-transparent bg-transparent px-1 py-0.5 text-base font-extrabold text-white hover:border-neutral-700 focus:border-blue-500 focus:bg-[#0a0a0a] focus:outline-none sm:text-lg"
                placeholder="Song / Tab Title..."
              />
              <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-[11px] text-neutral-400">
                <span>{parsed.blocks.length} Tab Staff Blocks</span>
                <span>·</span>
                <span>{parsed.allSteps.length} Playable Beats</span>
                {sourceUrl && (
                  <>
                    <span>·</span>
                    <a
                      href={sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-blue-400 hover:underline"
                    >
                      <span>Source Tab</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => (isPlaying ? stopPlayback() : startPlayback(activeStepIdx))}
                disabled={parsed.allSteps.length === 0}
                className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition-colors disabled:opacity-40 ${
                  isPlaying
                    ? 'bg-red-500 text-white hover:bg-red-400'
                    : 'bg-yellow-400 text-neutral-950 hover:bg-yellow-300'
                }`}
              >
                {isPlaying ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                <span>{isPlaying ? 'Stop' : 'Play Tab'}</span>
              </button>

              <button
                type="button"
                onClick={handleSaveTab}
                className="flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-500"
              >
                {savedToast ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
                <span>{savedToast ? 'Saved!' : 'Save Tab'}</span>
              </button>
            </div>
          </div>

          {/* BPM, Speed, Capo, Timing & Fretboard Toggle Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              {/* BPM Input + Slider */}
              <div className="flex items-center gap-2 rounded-xl border border-neutral-800 bg-[#0a0a0a] px-3 py-1.5">
                <span className="font-mono text-[10px] font-bold uppercase text-neutral-400">BPM</span>
                <input
                  type="range"
                  min={40}
                  max={220}
                  value={bpm}
                  onChange={(e) => setBpm(Number(e.target.value))}
                  className="w-20 accent-yellow-400"
                />
                <input
                  type="number"
                  min={40}
                  max={220}
                  value={bpm}
                  onChange={(e) => setBpm(Math.max(40, Math.min(220, Number(e.target.value) || 80)))}
                  className="w-11 bg-transparent text-center font-mono font-bold text-yellow-400 focus:outline-none"
                />
              </div>

              {/* Speed Multiplier */}
              <div className="flex items-center gap-1 rounded-xl border border-neutral-800 bg-[#0a0a0a] p-1">
                <Gauge className="ml-1 h-3.5 w-3.5 text-blue-400" />
                {[0.5, 0.75, 1].map((mult) => (
                  <button
                    key={mult}
                    type="button"
                    onClick={() => {
                      setSpeedMult(mult);
                      if (isPlaying) stopPlayback();
                    }}
                    className={`rounded-lg px-2 py-0.5 font-mono text-[11px] font-bold ${
                      speedMult === mult
                        ? 'bg-blue-600 text-white'
                        : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    {Math.round(mult * 100)}%
                  </button>
                ))}
              </div>

              {/* Capo Selector */}
              <div className="flex items-center gap-1.5 rounded-xl border border-neutral-800 bg-[#0a0a0a] px-2.5 py-1.5">
                <span className="font-mono text-[10px] font-bold uppercase text-neutral-400">Capo</span>
                <select
                  value={capo}
                  onChange={(e) => setCapo(Number(e.target.value))}
                  className="bg-transparent font-mono text-xs font-bold text-yellow-400 focus:outline-none"
                >
                  {Array.from({ length: 13 }, (_, c) => (
                    <option key={c} value={c} className="bg-neutral-900">
                      {c === 0 ? 'None' : `Fret ${c}`}
                    </option>
                  ))}
                </select>
              </div>

              {/* Timing Feel */}
              <select
                value={timingMode}
                onChange={(e) => {
                  setTimingMode(e.target.value as TimingMode);
                  if (isPlaying) stopPlayback();
                }}
                className="rounded-xl border border-neutral-800 bg-[#0a0a0a] px-2.5 py-1.5 text-xs font-medium text-neutral-200 focus:outline-none"
                title="How spacing in the ASCII tab translates to rhythm"
              >
                <option value="auto" className="bg-neutral-900">Timing: Auto Spacing</option>
                <option value="eighth" className="bg-neutral-900">Timing: Steady 8ths</option>
                <option value="sixteenth" className="bg-neutral-900">Timing: Steady 16ths</option>
                <option value="quarter" className="bg-neutral-900">Timing: Steady Quarters</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              {/* Tab Font Size S / M / L */}
              <div className="flex items-center gap-0.5 rounded-xl border border-neutral-800 bg-[#0a0a0a] p-1">
                {(['sm', 'md', 'lg'] as const).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setTabFontSize(sz)}
                    className={`rounded-lg px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                      tabFontSize === sz
                        ? 'bg-blue-600 text-white'
                        : 'text-neutral-400 hover:text-white'
                    }`}
                    title="Tab text size"
                  >
                    {sz}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setLoop(!loop)}
                className={`flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-bold ${
                  loop
                    ? 'border-blue-500 bg-blue-600/20 text-blue-200'
                    : 'border-neutral-800 bg-[#0a0a0a] text-neutral-400'
                }`}
              >
                <Repeat className="h-3.5 w-3.5" />
                <span>Loop</span>
              </button>

              <button
                type="button"
                onClick={() => setShowFretboard(!showFretboard)}
                className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-bold ${
                  showFretboard
                    ? 'border-blue-500 bg-blue-600/20 text-blue-200'
                    : 'border-neutral-800 bg-[#0a0a0a] text-neutral-400'
                }`}
              >
                {showFretboard ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                <span>{showFretboard ? 'Mini Neck: ON' : 'Show Mini Neck'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Paste / Edit Raw ASCII Tab Drawer */}
        {isEditingSource && (
          <div className="rounded-2xl border border-blue-500/60 bg-[#141414] p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-blue-300">
                Paste Raw ASCII Guitar Tab Below (e|--- B|--- G|--- D|--- A|--- E|---)
              </span>
              <button
                type="button"
                onClick={() => setIsEditingSource(false)}
                className="rounded-lg bg-yellow-400 px-3 py-1 font-bold text-neutral-950 hover:bg-yellow-300"
              >
                Parse &amp; Display Tab
              </button>
            </div>
            <textarea
              rows={12}
              value={rawText}
              onChange={(e) => {
                setRawText(e.target.value);
                setActiveStepIdx(0);
              }}
              placeholder="Paste any 6-line ASCII guitar tab here..."
              className="w-full rounded-xl border border-neutral-800 bg-[#0a0a0a] p-3 font-mono text-xs leading-relaxed text-neutral-100 focus:border-blue-500 focus:outline-none"
            />
          </div>
        )}

        {/* Optional Compact Live Synced Fretboard */}
        {showFretboard && parsed.allSteps.length > 0 && (
          <Fretboard
            tuning={tuning}
            tone={tone}
            rootPc={rootPc}
            preferFlat={preferFlat}
            maxFrets={15}
            fretWindow={[0, 15]}
            labelMode="notes"
            chordOverride={liveFretOverrides}
            compact={true}
          />
        )}

        {/* Interactive Formatted ASCII Tab Display (Syntax-Highlighted for High Readability) */}
        <div className="rounded-2xl border border-neutral-800 bg-[#141414] p-4 sm:p-5 space-y-5">
          {parsed.blocks.length === 0 ? (
            <div className="rounded-xl border border-dashed border-neutral-700 bg-[#0a0a0a] p-8 text-center space-y-3">
              <p className="text-sm font-semibold text-neutral-200">
                No 6-line guitar tab blocks detected yet.
              </p>
              <p className="text-xs text-neutral-400">
                Click <strong className="text-yellow-400">Paste / Edit Tab</strong> and paste a standard 6-string ASCII tab (with <code className="text-neutral-200">e|--- B|--- G|--- D|--- A|--- E|---</code> lines).
              </p>
              <button
                type="button"
                onClick={() => setIsEditingSource(true)}
                className="rounded-xl bg-yellow-400 px-4 py-2 text-xs font-bold text-neutral-950"
              >
                Paste ASCII Tab
              </button>
            </div>
          ) : (
            parsed.blocks.map((blk) => {
              const renderHighlightedSlice = (text: string) =>
                text.split(/([0-9]+|[hHpPsSbBrR/\\~xX<>]+)/g).map((part, idx) => {
                  if (!part) return null;
                  if (/^[0-9]+$/.test(part)) {
                    return (
                      <span key={idx} className="font-bold text-white">
                        {part}
                      </span>
                    );
                  }
                  if (/^[hHpPsSbBrR/\\~xX<>]+$/.test(part)) {
                    return (
                      <span key={idx} className="font-semibold text-blue-400">
                        {part}
                      </span>
                    );
                  }
                  return (
                    <span key={idx} className="text-neutral-600">
                      {part}
                    </span>
                  );
                });

              const fontClass =
                tabFontSize === 'lg'
                  ? 'text-base leading-7'
                  : tabFontSize === 'sm'
                  ? 'text-xs leading-5'
                  : 'text-sm leading-6';

              return (
                <div key={blk.blockIdx} className="space-y-2">
                  {blk.section && (
                    <div className="inline-block rounded-md bg-blue-600/20 px-2.5 py-0.5 font-mono text-xs font-bold text-blue-300">
                      {blk.section}
                    </div>
                  )}

                  <div className="overflow-x-auto rounded-xl border border-neutral-800 bg-[#0a0a0a] p-4">
                    <div className={`inline-block min-w-full font-mono ${fontClass}`}>
                      {blk.lines.map((line, lIdx) => {
                        const activeColInThisBlock =
                          activeStep && activeStep.blockIdx === blk.blockIdx
                            ? activeStep.charCol
                            : -1;

                        if (activeColInThisBlock >= 0 && activeColInThisBlock < line.length) {
                          const isTwoDigit =
                            /[0-9]/.test(line[activeColInThisBlock]) &&
                            activeColInThisBlock + 1 < line.length &&
                            /[0-9]/.test(line[activeColInThisBlock + 1]);
                          const spanLen = isTwoDigit ? 2 : 1;
                          const before = line.slice(0, activeColInThisBlock);
                          const activeChars = line.slice(
                            activeColInThisBlock,
                            activeColInThisBlock + spanLen
                          );
                          const after = line.slice(activeColInThisBlock + spanLen);
                          const hasFret = /[0-9]/.test(activeChars);

                          return (
                            <div key={lIdx} className="whitespace-pre">
                              {renderHighlightedSlice(before)}
                              <span
                                className={
                                  hasFret
                                    ? 'rounded bg-yellow-400 px-0.5 font-extrabold text-neutral-950'
                                    : 'bg-blue-600/35 text-blue-200'
                                }
                              >
                                {activeChars}
                              </span>
                              {renderHighlightedSlice(after)}
                            </div>
                          );
                        }

                        return (
                          <div key={lIdx} className="whitespace-pre">
                            {renderHighlightedSlice(line)}
                          </div>
                        );
                      })}
                    </div>

                    {/* Clickable Beat Scrubber Chips for this Block */}
                    {blk.columns.length > 0 && (
                      <div className="mt-3 flex flex-wrap items-center gap-1 border-t border-neutral-800/80 pt-2">
                        <span className="mr-1 font-mono text-[10px] text-neutral-500">
                          Jump to beat:
                        </span>
                        {blk.columns.map((c) => {
                          const isCurrent = c.stepIndex === activeStepIdx;
                          const label = c.notes.map((n) => n.fret).join('/');
                          return (
                            <button
                              key={c.stepIndex}
                              type="button"
                              onClick={() => {
                                setActiveStepIdx(c.stepIndex);
                                playStepAudio(c);
                              }}
                              className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold transition-colors ${
                                isCurrent
                                  ? 'bg-yellow-400 text-neutral-950'
                                  : 'bg-neutral-900 text-blue-400 hover:bg-neutral-800'
                              }`}
                            >
                              {label}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
