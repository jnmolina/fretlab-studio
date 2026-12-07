import { useEffect, useState } from 'react';
import {
  Home,
  Music,
  Grid,
  Compass,
  BookOpen,
  Sliders,
  Search,
  Command,
  Columns,
  Dices,
  FileMusic,
  FileText,
  Radio,
} from 'lucide-react';
import { CHROMATIC_FLAT, CHROMATIC_SHARP, TUNINGS, TuningId } from './lib/theory';
import { GuitarTone } from './lib/audio';
import { BackingTrackBar, GrooveId } from './components/BackingTrackBar';
import { HomeGuidedView } from './components/HomeGuidedView';
import { LessonPlanView } from './components/LessonPlanView';
import { ScalesView } from './components/ScalesView';
import { ChordsView } from './components/ChordsView';
import { TheoryView } from './components/TheoryView';
import { ProgressionsView } from './components/ProgressionsView';
import { PracticeView } from './components/PracticeView';
import { SearchAssistantModal } from './components/SearchAssistantModal';
import { RandomPracticeModal } from './components/RandomPracticeModal';
import { TunerModal } from './components/TunerModal';
import { ClasstabMidiView } from './components/ClasstabMidiView';
import { TabReaderView } from './components/TabReaderView';
import { RandomChallenge } from './lib/randomizer';
import { TabLesson } from './lib/tabStore';

export type MainTabId =
  | 'home'
  | 'scales'
  | 'chords'
  | 'theory_prog'
  | 'tab_reader'
  | 'classtab'
  | 'roadmap';

export type LayoutVariant = 'A' | 'B' | 'C' | 'D';

const TABS: {
  id: MainTabId;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'home', label: 'Coach & Tab', shortLabel: 'Coach', icon: Home },
  { id: 'scales', label: 'Scales', shortLabel: 'Scales', icon: Music },
  { id: 'chords', label: 'Chords', shortLabel: 'Chords', icon: Grid },
  { id: 'theory_prog', label: 'Progressions', shortLabel: 'Harmony', icon: Compass },
  { id: 'tab_reader', label: 'Tab Reader', shortLabel: 'Reader', icon: FileText },
  { id: 'classtab', label: 'Classtab & MIDI', shortLabel: 'MIDI', icon: FileMusic },
  { id: 'roadmap', label: 'Roadmap & Ear', shortLabel: 'Roadmap', icon: BookOpen },
];

const TONE_OPTIONS: { id: GuitarTone; label: string }[] = [
  { id: 'classical', label: 'Nylon' },
  { id: 'acoustic', label: 'Steel' },
  { id: 'electric', label: 'Clean Elec' },
  { id: 'highgain', label: 'High-Gain' },
  { id: 'chiptune', label: '8-Bit' },
];

export function App() {
  const [activeTab, setActiveTab] = useState<MainTabId>('home');
  const [theoryBentoSplit, setTheoryBentoSplit] = useState<boolean>(true);
  const [theorySubTab, setTheorySubTab] = useState<'progressions' | 'circle'>('progressions');
  const [roadmapBentoSplit, setRoadmapBentoSplit] = useState<boolean>(true);
  const [roadmapSubTab, setRoadmapSubTab] = useState<'plan' | 'ear'>('plan');
  const [isSearchOpen, setIsSearchOpen] = useState<boolean>(false);
  const [isRandomOpen, setIsRandomOpen] = useState<boolean>(false);
  const [isTunerOpen, setIsTunerOpen] = useState<boolean>(false);
  const [externalLessonToLoad, setExternalLessonToLoad] = useState<TabLesson | null>(null);

  const [tone, setTone] = useState<GuitarTone>('classical');
  const [tuningId, setTuningId] = useState<TuningId>('standard');
  const [rootPc, setRootPc] = useState<number>(4); // E
  const [preferFlat, setPreferFlat] = useState<boolean>(false);
  const [grooveId, setGrooveId] = useState<GrooveId>('basic_rock');
  const [bpm, setBpm] = useState<number>(96);

  const tuning = TUNINGS[tuningId];
  const noteNames = preferFlat ? CHROMATIC_FLAT : CHROMATIC_SHARP;

  // Global Ctrl+K / Cmd+K shortcut to open Search & AI Coach
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleApplyPreset = (preset: {
    tone: GuitarTone;
    tuningId: TuningId;
    rootPc: number;
    grooveId: GrooveId;
  }) => {
    setTone(preset.tone);
    setTuningId(preset.tuningId);
    setRootPc(preset.rootPc);
    setGrooveId(preset.grooveId);
  };

  const handleLaunchRandomChallenge = (challenge: RandomChallenge) => {
    setTone(challenge.tone);
    setTuningId(challenge.tuningId);
    setRootPc(challenge.rootPc);
    setGrooveId(challenge.grooveId);
    setBpm(challenge.bpm);

    if (challenge.kind === 'scale') {
      setActiveTab('scales');
    } else if (challenge.kind === 'progression') {
      setActiveTab('theory_prog');
      setTheorySubTab('progressions');
    } else if (challenge.kind === 'riff' && challenge.tabLesson) {
      setExternalLessonToLoad({ ...challenge.tabLesson });
      setActiveTab('home');
    } else if (challenge.kind === 'melody') {
      setActiveTab('classtab');
    }
  };

  const handleImportMidiToTabEditor = (lesson: TabLesson) => {
    setExternalLessonToLoad(lesson);
    setActiveTab('home');
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a] pb-20 text-neutral-100 selection:bg-neutral-800 sm:pb-10">
      
      {/* 1. GLOBAL BENTO COCKPIT HEADER */}
      <div className="sticky top-0 z-30 border-b border-white/[0.07] bg-[#0a0a0a]/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1460px] flex-wrap items-center justify-between gap-2.5 px-3 py-2.5 sm:px-5">
          {/* Brand + Global View Switcher */}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setActiveTab('home')}
              className="group flex items-center gap-2 text-left focus:outline-none"
            >
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-yellow-400 font-mono text-xs font-black text-neutral-950 shadow-md transition-transform group-hover:scale-105">
                FL
              </div>
              <span className="text-sm font-extrabold tracking-tight text-white">
                FretLab
              </span>
            </button>

            <nav className="hidden items-center gap-1 rounded-2xl border border-white/[0.08] bg-[#141414] p-1 sm:flex">
              {TABS.map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-bold transition-all ${
 active ? 'bg-blue-600 text-white'
 : 'text-neutral-400 hover:bg-white/[0.04] hover:text-neutral-100'
 }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Right: Tuner + Random Practice Button + Search / Ask AI */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsTunerOpen(true)}
              className="flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-extrabold text-white transition-all hover:bg-blue-500"
              title="Open Chromatic Guitar Tuner (Mic + Reference Tones)"
            >
              <Radio className="h-3.5 w-3.5" />
              <span>Tuner</span>
            </button>

            <button
              type="button"
              onClick={() => setIsRandomOpen(true)}
              className="flex items-center gap-1.5 rounded-xl bg-yellow-400 px-3 py-1.5 text-xs font-extrabold text-neutral-950 transition-all hover:bg-yellow-300"
              title="Roll a random scale, riff, chord progression, or melody to practice"
            >
              <Dices className="h-4 w-4" />
              <span>Random</span>
            </button>

            <button
              type="button"
              onClick={() => setIsSearchOpen(true)}
              className="group flex items-center gap-2 rounded-xl border border-blue-500/60 bg-blue-600/15 px-3 py-1.5 text-xs text-blue-200 transition-all hover:border-blue-400 hover:bg-blue-600/25"
            >
              <Search className="h-3.5 w-3.5 text-blue-400" />
              <span className="hidden lg:inline">Search or ask AI...</span>
              <span className="lg:hidden font-semibold">Search / AI</span>
              <kbd className="hidden items-center gap-0.5 rounded border border-blue-500/30 bg-neutral-950 px-1.5 py-0.5 font-mono text-[10px] text-blue-300 sm:inline-flex">
                <Command className="h-2.5 w-2.5" />K
              </kbd>
            </button>
          </div>
        </div>

        {/* Dynamic Musical Control Ribbon */}
        <div className="border-t border-white/[0.05] bg-[#141414]/90">
          <div className="mx-auto flex max-w-[1460px] flex-wrap items-center justify-between gap-2.5 px-3 py-1.5 sm:px-5">
            {/* 1-Tap Chromatic Root Key Wheel */}
            <div className="flex items-center gap-1 overflow-x-auto py-0.5">
              <span className="mr-1 font-mono text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                Key:
              </span>
              {noteNames.map((n, pc) => {
                const active = rootPc === pc;
                return (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setRootPc(pc)}
                    className={`h-6 min-w-[26px] rounded-lg px-1.5 font-mono text-xs font-bold transition-all ${
 active
 ? 'bg-neutral-100 text-neutral-950 shadow-md scale-105'
 : 'bg-white/[0.04] text-neutral-300 hover:bg-white/[0.1] hover:text-white'
 }`}
                  >
                    {n}
                  </button>
                );
              })}
            </div>

            {/* 1-Tap Tone Pills + Tuning + Global Backing Bar */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 rounded-xl border border-white/[0.07] bg-[#0a0a0a] p-0.5">
                {TONE_OPTIONS.map((t) => {
                  const active = tone === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTone(t.id)}
                      className={`rounded-lg px-2 py-0.5 text-[11px] font-bold transition-all ${
 active ? 'bg-blue-600 text-white'
 : 'text-neutral-400 hover:text-neutral-200'
 }`}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#0a0a0a] px-2.5 py-1 text-xs">
                <Sliders className="h-3 w-3 text-neutral-200" />
                <select
                  value={tuningId}
                  onChange={(e) => setTuningId(e.target.value as TuningId)}
                  className="bg-transparent text-xs font-medium text-neutral-200 focus:outline-none"
                >
                  {Object.values(TUNINGS).map((tun) => (
                    <option key={tun.id} value={tun.id} className="bg-neutral-900">
                      {tun.name}
                    </option>
                  ))}
                </select>
              </div>

              {activeTab !== 'home' && activeTab !== 'classtab' && activeTab !== 'tab_reader' && (
                <BackingTrackBar
                  rootPc={rootPc}
                  preferFlat={preferFlat}
                  grooveId={grooveId}
                  setGrooveId={setGrooveId}
                  bpm={bpm}
                  setBpm={setBpm}
                />
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 2. MAIN WORKSPACE */}
      <main className="relative z-10 mx-auto max-w-[1460px] px-3 py-4 sm:px-5">
        {activeTab === 'home' && (
          <HomeGuidedView
            tuning={tuning}
            tone={tone}
            rootPc={rootPc}
            preferFlat={preferFlat}
            grooveId={grooveId}
            bpm={bpm}
            setTone={setTone}
            setRootPc={setRootPc}
            setGrooveId={setGrooveId}
            setBpm={setBpm}
            externalLessonToLoad={externalLessonToLoad}
          />
        )}

        {activeTab === 'scales' && (
          <ScalesView
            tuning={tuning}
            tone={tone}
            rootPc={rootPc}
            setRootPc={setRootPc}
            preferFlat={preferFlat}
            setPreferFlat={setPreferFlat}
          />
        )}

        {activeTab === 'chords' && (
          <ChordsView
            tuning={tuning}
            tone={tone}
            rootPc={rootPc}
            setRootPc={setRootPc}
            preferFlat={preferFlat}
          />
        )}

        {activeTab === 'tab_reader' && (
          <TabReaderView
            tuning={tuning}
            tone={tone}
            rootPc={rootPc}
            preferFlat={preferFlat}
          />
        )}

        {activeTab === 'classtab' && (
          <ClasstabMidiView
            tuning={tuning}
            tone={tone}
            rootPc={rootPc}
            preferFlat={preferFlat}
            onImportMidiToTabEditor={handleImportMidiToTabEditor}
          />
        )}

        {activeTab === 'theory_prog' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/[0.08] bg-[#141414] px-4 py-2.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setTheoryBentoSplit(false);
                    setTheorySubTab('progressions');
                  }}
                  className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition-all ${
 !theoryBentoSplit && theorySubTab === 'progressions'
 ? 'bg-neutral-100 text-neutral-950'
 : 'bg-white/[0.04] text-neutral-300 hover:bg-white/[0.08]'
 }`}
                >
                  Progressions &amp; Loops
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTheoryBentoSplit(false);
                    setTheorySubTab('circle');
                  }}
                  className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition-all ${
 !theoryBentoSplit && theorySubTab === 'circle'
 ? 'bg-neutral-100 text-neutral-950'
 : 'bg-white/[0.04] text-neutral-300 hover:bg-white/[0.08]'
 }`}
                >
                  Circle of Fifths &amp; Geometry
                </button>
              </div>

              <button
                type="button"
                onClick={() => setTheoryBentoSplit(!theoryBentoSplit)}
                className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-all ${
 theoryBentoSplit ? 'border-blue-500 bg-blue-600/20 text-blue-200'
 : 'border-white/10 bg-[#0a0a0a] text-neutral-400'
 }`}
              >
                <Columns className="h-3.5 w-3.5" />
                <span>Bento Split View: {theoryBentoSplit ? 'ON' : 'OFF'}</span>
              </button>
            </div>

            {theoryBentoSplit ? (
              <div className="grid gap-5 xl:grid-cols-12">
                <div className="rounded-2xl border border-white/[0.08] bg-[#141414]/80 p-4 xl:col-span-6">
                  <div className="mb-3 font-mono text-xs font-bold uppercase tracking-wider text-yellow-400">
                    Chord Progressions &amp; Target Scale Sequencer
                  </div>
                  <ProgressionsView tuning={tuning} tone={tone} />
                </div>
                <div className="rounded-2xl border border-white/[0.08] bg-[#141414]/80 p-4 xl:col-span-6">
                  <div className="mb-3 font-mono text-xs font-bold uppercase tracking-wider text-blue-400">
                    Circle of Fifths &amp; Secondary Dominants
                  </div>
                  <TheoryView
                    tone={tone}
                    rootPc={rootPc}
                    setRootPc={setRootPc}
                    setPreferFlat={setPreferFlat}
                    compact={true}
                  />
                </div>
              </div>
            ) : theorySubTab === 'progressions' ? (
              <ProgressionsView tuning={tuning} tone={tone} />
            ) : (
              <TheoryView
                tone={tone}
                rootPc={rootPc}
                setRootPc={setRootPc}
                setPreferFlat={setPreferFlat}
              />
            )}
          </div>
        )}

        {activeTab === 'roadmap' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/[0.08] bg-[#141414] px-4 py-2.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setRoadmapBentoSplit(false);
                    setRoadmapSubTab('plan');
                  }}
                  className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition-all ${
 !roadmapBentoSplit && roadmapSubTab === 'plan'
 ? 'bg-neutral-100 text-neutral-950'
 : 'bg-white/[0.04] text-neutral-300 hover:bg-white/[0.08]'
 }`}
                >
                  Style Customizer &amp; 12-Step Roadmap
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRoadmapBentoSplit(false);
                    setRoadmapSubTab('ear');
                  }}
                  className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition-all ${
 !roadmapBentoSplit && roadmapSubTab === 'ear'
 ? 'bg-neutral-100 text-neutral-950'
 : 'bg-white/[0.04] text-neutral-300 hover:bg-white/[0.08]'
 }`}
                >
                  Ear Training &amp; Daily Routine Timer
                </button>
              </div>

              <button
                type="button"
                onClick={() => setRoadmapBentoSplit(!roadmapBentoSplit)}
                className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-all ${
 roadmapBentoSplit ? 'border-blue-500 bg-blue-600/20 text-blue-200'
 : 'border-white/10 bg-[#0a0a0a] text-neutral-400'
 }`}
              >
                <Columns className="h-3.5 w-3.5" />
                <span>Bento Split View: {roadmapBentoSplit ? 'ON' : 'OFF'}</span>
              </button>
            </div>

            {roadmapBentoSplit ? (
              <div className="space-y-6">
                <LessonPlanView
                  onApplyPreset={handleApplyPreset}
                  onNavigateTab={(t) => {
                    if (t === 'techniques') setActiveTab('home');
                    else if (t === 'scales') setActiveTab('scales');
                    else if (t === 'chords') setActiveTab('chords');
                    else if (t === 'progressions' || t === 'theory') {
                      setActiveTab('theory_prog');
                    }
                  }}
                />
                <div className="rounded-2xl border border-white/[0.08] bg-[#141414]/80 p-4">
                  <div className="mb-3 font-mono text-xs font-bold uppercase tracking-wider text-neutral-200">
                    Ear Recognition Lab &amp; 60-Minute Daily Routine Checklist
                  </div>
                  <PracticeView tone={tone} />
                </div>
              </div>
            ) : roadmapSubTab === 'plan' ? (
              <LessonPlanView
                onApplyPreset={handleApplyPreset}
                onNavigateTab={(t) => {
                  if (t === 'techniques') setActiveTab('home');
                  else if (t === 'scales') setActiveTab('scales');
                  else if (t === 'chords') setActiveTab('chords');
                  else if (t === 'progressions' || t === 'theory') {
                    setActiveTab('theory_prog');
                  } else if (t === 'practice') {
                    setRoadmapSubTab('ear');
                  }
                }}
              />
            ) : (
              <PracticeView tone={tone} />
            )}
          </div>
        )}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 flex items-center justify-around border-t border-white/10 bg-[#0a0a0a]/95 px-1 py-1.5 backdrop-blur-md sm:hidden">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex flex-col items-center gap-0.5 rounded-lg px-2 py-1 text-[10px] font-semibold transition-colors ${
 active ? 'text-yellow-400' : 'text-neutral-400'
 }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Chromatic Guitar Tuner Modal */}
      <TunerModal
        isOpen={isTunerOpen}
        onClose={() => setIsTunerOpen(false)}
        tuning={tuning}
        tuningId={tuningId}
        onChangeTuning={setTuningId}
        tone={tone}
      />

      {/* Random Practice Generator Modal */}
      <RandomPracticeModal
        isOpen={isRandomOpen}
        onClose={() => setIsRandomOpen(false)}
        tone={tone}
        onLaunchChallenge={handleLaunchRandomChallenge}
      />

      {/* Search Command Palette + AI Guitar Coach Modal */}
      <SearchAssistantModal
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        onNavigateTab={(t) => setActiveTab(t)}
        onApplyPreset={handleApplyPreset}
        setRootPc={setRootPc}
        setGrooveId={setGrooveId}
        setTone={setTone}
      />
    </div>
  );
}

export default App;
