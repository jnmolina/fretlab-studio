import React, { useEffect, useState } from 'react';
import {
  Dices,
  X,
  Volume2,
  ArrowRight,
  Music,
  Zap,
  Repeat,
  FileMusic,
  Sparkles,
} from 'lucide-react';
import {
  generateRandomChallenge,
  RandomChallenge,
  RandomChallengeKind,
} from '../lib/randomizer';
import { audio, GuitarTone } from '../lib/audio';
import { getNoteName, TuningId } from '../lib/theory';
import { GrooveId } from './BackingTrackBar';

interface RandomPracticeModalProps {
  isOpen: boolean;
  onClose: () => void;
  tone: GuitarTone;
  onLaunchChallenge: (challenge: RandomChallenge) => void;
}

const FILTERS: {
  id: 'all' | RandomChallengeKind;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'all', label: 'Surprise Me', icon: Sparkles },
  { id: 'scale', label: 'Scale', icon: Music },
  { id: 'riff', label: 'Riff', icon: Zap },
  { id: 'progression', label: 'Progression', icon: Repeat },
  { id: 'melody', label: 'Melody', icon: FileMusic },
];

export const RandomPracticeModal: React.FC<RandomPracticeModalProps> = ({
  isOpen,
  onClose,
  tone,
  onLaunchChallenge,
}) => {
  const [filter, setFilter] = useState<'all' | RandomChallengeKind>('all');
  const [challenge, setChallenge] = useState<RandomChallenge>(() =>
    generateRandomChallenge('all')
  );

  useEffect(() => {
    if (isOpen) {
      setChallenge(generateRandomChallenge(filter));
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleRoll = (nextFilter: 'all' | RandomChallengeKind = filter) => {
    setFilter(nextFilter);
    setChallenge(generateRandomChallenge(nextFilter));
  };

  const handleAudition = () => {
    const midis = challenge.previewMidis;
    if (!midis || midis.length === 0) return;
    if (challenge.kind === 'progression') {
      audio.playChord(midis, challenge.tone || tone, 55, 2.0);
    } else {
      midis.forEach((m, idx) => {
        audio.playNote(m, challenge.tone || tone, 0.7, idx * 0.2, 0.85);
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-amber-500/40 bg-[#10131d] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] bg-gradient-to-r from-amber-500/15 via-[#131724] to-cyan-500/15 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20">
              <Dices className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-white">
                Random Practice Generator
              </h2>
              <p className="text-[11px] text-slate-400">
                Roll a random scale, riff, chord progression, or melody to practice now
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Category Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-white/[0.06] bg-[#0b0d14] px-5 py-3">
          {FILTERS.map((f) => {
            const Icon = f.icon;
            const active = filter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => handleRoll(f.id)}
                className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-all ${
                  active
                    ? 'bg-cyan-400 text-slate-950 shadow-sm'
                    : 'border border-white/[0.08] bg-white/[0.03] text-slate-300 hover:border-white/20'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{f.label}</span>
              </button>
            );
          })}
        </div>

        {/* Rolled Challenge Card */}
        <div className="p-5 space-y-4">
          <div className="rounded-2xl border border-white/[0.09] bg-[#080a10] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="rounded-lg bg-amber-500/20 px-2.5 py-1 font-mono text-[11px] font-bold uppercase tracking-wider text-amber-300">
                {challenge.badge}
              </span>
              <div className="flex items-center gap-2 font-mono text-[11px] text-slate-400">
                <span className="rounded bg-white/[0.05] px-2 py-0.5 text-cyan-300">
                  Key: {getNoteName(challenge.rootPc, false)}
                </span>
                <span className="rounded bg-white/[0.05] px-2 py-0.5 text-amber-300">
                  {challenge.bpm} BPM
                </span>
                <span className="rounded bg-white/[0.05] px-2 py-0.5 uppercase">
                  {challenge.tone}
                </span>
              </div>
            </div>

            <div>
              <h3 className="text-lg font-extrabold text-white leading-snug">
                {challenge.title}
              </h3>
              <p className="mt-0.5 font-mono text-xs text-cyan-300">
                {challenge.subtitle}
              </p>
            </div>

            <p className="text-xs leading-relaxed text-slate-300">
              {challenge.tip}
            </p>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleRoll(filter)}
                className="flex items-center gap-1.5 rounded-xl border border-amber-500/50 bg-amber-500/15 px-4 py-2 text-xs font-bold text-amber-200 transition-all hover:bg-amber-500 hover:text-slate-950"
              >
                <Dices className="h-4 w-4" />
                <span>Roll Again</span>
              </button>

              <button
                type="button"
                onClick={handleAudition}
                className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-3.5 py-2 text-xs font-bold text-slate-200 hover:border-cyan-400 hover:text-cyan-200"
              >
                <Volume2 className="h-4 w-4 text-cyan-400" />
                <span>Preview Sound</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                onLaunchChallenge(challenge);
                onClose();
              }}
              className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-400 to-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950 shadow-lg transition-all hover:brightness-110"
            >
              <span>Load &amp; Practice Now</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// Re-export type helpers used by App
export type { RandomChallenge, TuningId, GrooveId };
