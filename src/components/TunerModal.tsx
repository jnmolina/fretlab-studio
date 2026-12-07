import { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Volume2, X, CheckCircle2, ArrowUp, ArrowDown, Radio, Sliders } from 'lucide-react';
import { CHROMATIC_SHARP, TUNINGS, Tuning, TuningId } from '../lib/theory';
import { GuitarTone, audio } from '../lib/audio';

interface TunerModalProps {
  isOpen: boolean;
  onClose: () => void;
  tuning: Tuning;
  tuningId: TuningId;
  onChangeTuning: (id: TuningId) => void;
  tone: GuitarTone;
}

interface PitchReading {
  frequency: number;
  midi: number;
  noteName: string;
  octave: number;
  cents: number;
  rms: number;
}

/**
 * Autocorrelation pitch detector with parabolic interpolation,
 * tuned for guitar fundamentals (55 Hz - 1100 Hz).
 */
function detectPitch(buffer: Float32Array, sampleRate: number): { freq: number; rms: number } | null {
  const size = buffer.length;
  let rmsSum = 0;
  for (let i = 0; i < size; i++) {
    rmsSum += buffer[i] * buffer[i];
  }
  const rms = Math.sqrt(rmsSum / size);
  if (rms < 0.01) {
    return null;
  }

  // Trim quiet edges to reduce phase artifacts
  let r1 = 0;
  let r2 = size - 1;
  const threshold = 0.08 * rms;
  for (let i = 0; i < size / 2; i++) {
    if (Math.abs(buffer[i]) > threshold) {
      r1 = i;
      break;
    }
  }
  for (let i = 1; i < size / 2; i++) {
    if (Math.abs(buffer[size - i]) > threshold) {
      r2 = size - i;
      break;
    }
  }

  const trimmed = buffer.subarray(r1, r2);
  const len = trimmed.length;
  if (len < 256) return null;

  // Guitar lag bounds: ~55 Hz (A1) to ~1100 Hz
  const minLag = Math.max(16, Math.floor(sampleRate / 1100));
  const maxLag = Math.min(Math.floor(len / 2), Math.floor(sampleRate / 55));
  if (maxLag <= minLag) return null;

  const corr = new Float32Array(maxLag + 1);
  for (let lag = 0; lag <= maxLag; lag++) {
    let sum = 0;
    const limit = len - lag;
    for (let i = 0; i < limit; i++) {
      sum += trimmed[i] * trimmed[i + lag];
    }
    corr[lag] = sum;
  }

  // Find first dip after lag 0 so we don't pick lag 0
  let startLag = minLag;
  while (startLag < maxLag && corr[startLag] > corr[startLag + 1]) {
    startLag++;
  }

  // Find peak correlation in [startLag, maxLag]
  let bestLag = -1;
  let bestVal = -Infinity;
  for (let lag = startLag; lag <= maxLag; lag++) {
    if (corr[lag] > bestVal) {
      bestVal = corr[lag];
      bestLag = lag;
    }
  }

  if (bestLag <= 0 || corr[0] <= 0) return null;
  const clarity = bestVal / corr[0];
  if (clarity < 0.35) return null;

  // Parabolic interpolation around bestLag for sub-sample accuracy
  let refinedLag = bestLag;
  if (bestLag > 0 && bestLag < maxLag) {
    const y1 = corr[bestLag - 1];
    const y2 = corr[bestLag];
    const y3 = corr[bestLag + 1];
    const denom = 2 * y2 - y1 - y3;
    if (Math.abs(denom) > 1e-6) {
      const shift = (y3 - y1) / (2 * denom);
      if (Math.abs(shift) < 1) {
        refinedLag = bestLag + shift;
      }
    }
  }

  const freq = sampleRate / refinedLag;
  if (!Number.isFinite(freq) || freq < 55 || freq > 1100) return null;
  return { freq, rms };
}

function midiToFreqWithA4(midi: number, a4: number): number {
  return a4 * Math.pow(2, (midi - 69) / 12);
}

function midiToLabel(midi: number): { noteName: string; octave: number } {
  const pc = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;
  return { noteName: CHROMATIC_SHARP[pc], octave };
}

export function TunerModal({
  isOpen,
  onClose,
  tuning,
  tuningId,
  onChangeTuning,
  tone,
}: TunerModalProps) {
  const [isListening, setIsListening] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [reading, setReading] = useState<PitchReading | null>(null);
  const [inputLevel, setInputLevel] = useState(0);
  const [a4Freq, setA4Freq] = useState<440 | 432>(440);
  const [lockedStringIdx, setLockedStringIdx] = useState<number | null>(null); // 0 = low string 6, 5 = high string 1
  const [activeRefIdx, setActiveRefIdx] = useState<number | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const freqHistoryRef = useRef<number[]>([]);
  const lastValidTimeRef = useRef<number>(0);

  const stopMic = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
    freqHistoryRef.current = [];
    setIsListening(false);
    setInputLevel(0);
  }, []);

  // Clean up mic on close or unmount
  useEffect(() => {
    if (!isOpen) {
      stopMic();
      setReading(null);
      setMicError(null);
    }
  }, [isOpen, stopMic]);

  useEffect(() => {
    return () => {
      stopMic();
    };
  }, [stopMic]);

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const startMic = async () => {
    setMicError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setMicError('Microphone access is not available in this browser/context.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });

      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 4096;
      analyser.smoothingTimeConstant = 0;
      source.connect(analyser);

      audioCtxRef.current = ctx;
      streamRef.current = stream;
      analyserRef.current = analyser;
      freqHistoryRef.current = [];
      setIsListening(true);

      const buffer = new Float32Array(analyser.fftSize);

      const tick = () => {
        if (!analyserRef.current || !audioCtxRef.current) return;
        analyserRef.current.getFloatTimeDomainData(buffer);

        // Compute live level for meter bar
        let sumSq = 0;
        for (let i = 0; i < buffer.length; i++) sumSq += buffer[i] * buffer[i];
        const rms = Math.sqrt(sumSq / buffer.length);
        setInputLevel(Math.min(100, Math.round(rms * 550)));

        const detected = detectPitch(buffer, audioCtxRef.current.sampleRate);
        const now = performance.now();

        if (detected) {
          lastValidTimeRef.current = now;
          const hist = freqHistoryRef.current;
          // Reset history if jump is > 1.5 semitones (user plucked a new string)
          if (hist.length > 0) {
            const last = hist[hist.length - 1];
            const ratio = detected.freq / last;
            if (ratio > 1.09 || ratio < 0.917) {
              hist.length = 0;
            }
          }
          hist.push(detected.freq);
          if (hist.length > 5) hist.shift();

          // Median filter to kill octave glitches
          const sorted = [...hist].sort((a, b) => a - b);
          const smoothFreq = sorted[Math.floor(sorted.length / 2)];

          const midiFloat = 69 + 12 * Math.log2(smoothFreq / a4Freq);
          const nearestMidi = Math.round(midiFloat);
          const cents = Math.round((midiFloat - nearestMidi) * 100);
          const { noteName, octave } = midiToLabel(nearestMidi);

          setReading({
            frequency: smoothFreq,
            midi: nearestMidi,
            noteName,
            octave,
            cents,
            rms: detected.rms,
          });
        } else if (now - lastValidTimeRef.current > 1200) {
          // Gently clear stale reading after 1.2s of silence
          setReading(null);
          freqHistoryRef.current = [];
        }

        rafRef.current = requestAnimationFrame(tick);
      };

      rafRef.current = requestAnimationFrame(tick);
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Microphone permission denied. Allow mic access in your browser/OS settings, or use the Reference Tone pegs below to tune by ear.'
          : 'Could not access microphone. Make sure a mic is connected, or use the Reference Tone pegs below.';
      setMicError(msg);
      stopMic();
    }
  };

  // Re-evaluate target cents when user locks a specific string or changes A4
  const targetStringMidi = lockedStringIdx !== null ? tuning.notes[lockedStringIdx] : null;
  const targetStringLabel =
    targetStringMidi !== null ? midiToLabel(targetStringMidi) : null;
  const targetStringFreq =
    targetStringMidi !== null ? midiToFreqWithA4(targetStringMidi, a4Freq) : null;

  let displayCents = 0;
  if (reading) {
    if (targetStringFreq !== null) {
      displayCents = Math.round(1200 * Math.log2(reading.frequency / targetStringFreq));
    } else {
      displayCents = reading.cents;
    }
  }

  const clampedCents = Math.max(-50, Math.min(50, displayCents));
  const needlePercent = 50 + clampedCents; // 0% (-50c) to 100% (+50c)
  const isInTune = reading !== null && Math.abs(displayCents) <= 5;
  const isClose = reading !== null && Math.abs(displayCents) > 5 && Math.abs(displayCents) <= 15;

  // Find closest string in current tuning for auto-highlight
  const closestStringIdx = (() => {
    if (lockedStringIdx !== null) return lockedStringIdx;
    if (!reading) return null;
    let bestIdx = 0;
    let bestDiff = Infinity;
    tuning.notes.forEach((m, idx) => {
      const d = Math.abs(m - reading.midi);
      if (d < bestDiff) {
        bestDiff = d;
        bestIdx = idx;
      }
    });
    return bestDiff <= 2 ? bestIdx : null;
  })();

  const playReferenceString = (idx: number) => {
    const midi = tuning.notes[idx];
    // Adjust slightly if A4=432Hz is selected (approx -31.8 cents -> playNote uses 440, so play clean guitar reference)
    audio.playNote(midi, tone, 3.2);
    setActiveRefIdx(idx);
    setTimeout(() => {
      setActiveRefIdx((curr) => (curr === idx ? null : curr));
    }, 1200);
  };

  const playAllStrings = () => {
    tuning.notes.forEach((midi, idx) => {
      setTimeout(() => {
        audio.playNote(midi, tone, 2.4);
        setActiveRefIdx(idx);
        setTimeout(() => {
          setActiveRefIdx((curr) => (curr === idx ? null : curr));
        }, 500);
      }, idx * 420);
    });
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-white/[0.1] bg-[#141414] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] bg-[#0a0a0a] px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-600 text-white">
              <Radio className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-white">Chromatic Guitar Tuner</h2>
              <p className="text-[11px] text-neutral-400">
                Live microphone pitch detection + reference string tones
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-neutral-400 transition-colors hover:bg-white/[0.06] hover:text-white"
            aria-label="Close tuner"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-4 sm:p-5">
          {/* Top Controls: Mic Start/Stop + Tuning Selector + A4 Calibration */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={isListening ? stopMic : startMic}
              className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold transition-all ${
                isListening
                  ? 'bg-red-500 text-white hover:bg-red-600'
                  : 'bg-yellow-400 text-neutral-950 hover:bg-yellow-300'
              }`}
            >
              {isListening ? (
                <>
                  <MicOff className="h-4 w-4" />
                  <span>Stop Mic</span>
                </>
              ) : (
                <>
                  <Mic className="h-4 w-4" />
                  <span>Start Mic Tuner</span>
                </>
              )}
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#0a0a0a] px-2.5 py-1.5 text-xs">
                <Sliders className="h-3.5 w-3.5 text-blue-400" />
                <select
                  value={tuningId}
                  onChange={(e) => {
                    onChangeTuning(e.target.value as TuningId);
                    setLockedStringIdx(null);
                  }}
                  className="bg-transparent text-xs font-semibold text-neutral-200 focus:outline-none"
                >
                  {Object.values(TUNINGS).map((t) => (
                    <option key={t.id} value={t.id} className="bg-[#141414] text-neutral-100">
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center rounded-xl border border-white/[0.08] bg-[#0a0a0a] p-0.5 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setA4Freq(440)}
                  className={`rounded-lg px-2 py-1 transition-colors ${
                    a4Freq === 440 ? 'bg-blue-600 text-white' : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  440Hz
                </button>
                <button
                  type="button"
                  onClick={() => setA4Freq(432)}
                  className={`rounded-lg px-2 py-1 transition-colors ${
                    a4Freq === 432 ? 'bg-blue-600 text-white' : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  432Hz
                </button>
              </div>
            </div>
          </div>

          {micError && (
            <div className="rounded-xl border border-yellow-400/40 bg-yellow-400/10 px-3 py-2 text-xs text-yellow-200">
              {micError}
            </div>
          )}

          {/* Main Pitch Display & Tuning Meter */}
          <div className="rounded-2xl border border-white/[0.08] bg-[#0a0a0a] p-5">
            {/* Target Mode Pill */}
            <div className="mb-3 flex items-center justify-between text-[11px]">
              <span className="font-mono uppercase tracking-wider text-neutral-400">
                {lockedStringIdx !== null && targetStringLabel
                  ? `Locked Target: String ${6 - lockedStringIdx} (${targetStringLabel.noteName}${targetStringLabel.octave} · ${targetStringFreq?.toFixed(1)} Hz)`
                  : 'Mode: Auto Chromatic'}
              </span>
              {lockedStringIdx !== null && (
                <button
                  type="button"
                  onClick={() => setLockedStringIdx(null)}
                  className="font-semibold text-blue-400 hover:text-blue-300"
                >
                  Unlock Auto
                </button>
              )}
            </div>

            {/* Big Note Readout */}
            <div className="flex flex-col items-center justify-center py-2">
              <div className="flex items-baseline gap-1">
                <span
                  className={`font-mono text-6xl font-black tracking-tight transition-colors ${
                    !reading
                      ? 'text-neutral-700'
                      : isInTune
                        ? 'text-emerald-400'
                        : isClose
                          ? 'text-yellow-400'
                          : 'text-white'
                  }`}
                >
                  {reading ? reading.noteName : '--'}
                </span>
                {reading && (
                  <span className="font-mono text-2xl font-bold text-neutral-400">
                    {reading.octave}
                  </span>
                )}
              </div>

              <div className="mt-1.5 flex items-center gap-3 font-mono text-xs">
                <span className="text-neutral-400">
                  {reading ? `${reading.frequency.toFixed(1)} Hz` : isListening ? 'Pluck a string...' : 'Mic off'}
                </span>
                {reading && (
                  <span
                    className={`rounded-md px-2 py-0.5 font-bold ${
                      isInTune
                        ? 'bg-emerald-500/20 text-emerald-400'
                        : isClose
                          ? 'bg-yellow-400/20 text-yellow-300'
                          : 'bg-blue-600/20 text-blue-300'
                    }`}
                  >
                    {displayCents > 0 ? `+${displayCents}` : displayCents} ¢
                  </span>
                )}
              </div>

              {/* Guidance Badge */}
              <div className="mt-3 h-6">
                {reading ? (
                  isInTune ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-3 py-0.5 text-xs font-extrabold text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      IN TUNE
                    </span>
                  ) : displayCents < 0 ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-yellow-400/15 px-3 py-0.5 text-xs font-bold text-yellow-300">
                      <ArrowUp className="h-3.5 w-3.5" />
                      FLAT — Tune Up
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-blue-500/20 px-3 py-0.5 text-xs font-bold text-blue-300">
                      <ArrowDown className="h-3.5 w-3.5" />
                      SHARP — Tune Down
                    </span>
                  )
                ) : (
                  <span className="text-xs text-neutral-500">
                    {isListening
                      ? 'Listening on microphone — let each open string ring clearly'
                      : 'Click "Start Mic Tuner" or tap any string peg below to tune by ear'}
                  </span>
                )}
              </div>
            </div>

            {/* Flat Precision Meter Bar (-50¢ to +50¢) */}
            <div className="mt-4">
              <div className="relative h-8 rounded-xl border border-white/[0.08] bg-[#141414]">
                {/* In-tune center zone (±5 cents = 45% to 55%) */}
                <div
                  className={`absolute bottom-0 top-0 left-[45%] w-[10%] border-x border-white/[0.08] transition-colors ${
                    isInTune ? 'bg-emerald-500/25' : 'bg-white/[0.03]'
                  }`}
                />
                {/* Center 0¢ line */}
                <div className="absolute bottom-0 top-0 left-1/2 w-[2px] -translate-x-1/2 bg-white/30" />
                {/* Quarter tick lines (-25¢ and +25¢) */}
                <div className="absolute bottom-2 top-2 left-[25%] w-[1px] bg-white/15" />
                <div className="absolute bottom-2 top-2 left-[75%] w-[1px] bg-white/15" />

                {/* Active Needle */}
                {reading && (
                  <div
                    className={`absolute top-1 bottom-1 w-3 -translate-x-1/2 rounded-md transition-all duration-75 ${
                      isInTune
                        ? 'bg-emerald-400'
                        : isClose
                          ? 'bg-yellow-400'
                          : 'bg-blue-500'
                    }`}
                    style={{ left: `${needlePercent}%` }}
                  />
                )}
              </div>

              <div className="mt-1.5 flex justify-between font-mono text-[10px] text-neutral-500">
                <span>-50¢ Flat</span>
                <span>-25¢</span>
                <span className="font-bold text-neutral-300">0¢</span>
                <span>+25¢</span>
                <span>+50¢ Sharp</span>
              </div>
            </div>

            {/* Mic Input Signal Bar */}
            {isListening && (
              <div className="mt-3 flex items-center gap-2">
                <span className="font-mono text-[10px] uppercase text-neutral-500">Signal</span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-neutral-800">
                  <div
                    className="h-full bg-blue-500 transition-all duration-75"
                    style={{ width: `${inputLevel}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Reference Pitch String Pegs (6 -> 1) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                Strings · Tap to hear reference pitch (right-click or toggle Lock)
              </span>
              <button
                type="button"
                onClick={playAllStrings}
                className="flex items-center gap-1 rounded-lg border border-white/[0.1] bg-[#0a0a0a] px-2.5 py-1 text-[11px] font-bold text-neutral-200 transition-colors hover:border-blue-500/60 hover:text-white"
              >
                <Volume2 className="h-3.5 w-3.5 text-blue-400" />
                <span>Play All 6</span>
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {tuning.notes.map((midi, idx) => {
                const stringNum = 6 - idx;
                const { noteName, octave } = midiToLabel(midi);
                const freq = midiToFreqWithA4(midi, a4Freq);
                const isLocked = lockedStringIdx === idx;
                const isDetected = closestStringIdx === idx && reading !== null;
                const isPlayingRef = activeRefIdx === idx;

                return (
                  <div key={`${tuning.id}-${idx}`} className="flex flex-col gap-1">
                    <button
                      type="button"
                      onClick={() => playReferenceString(idx)}
                      className={`flex flex-col items-center justify-center rounded-xl border px-2 py-2.5 transition-all ${
                        isPlayingRef
                          ? 'border-yellow-300 bg-yellow-400 text-neutral-950'
                          : isDetected && isInTune
                            ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                            : isDetected
                              ? 'border-blue-400 bg-blue-600/25 text-white'
                              : isLocked
                                ? 'border-yellow-400 bg-[#0a0a0a] text-yellow-300'
                                : 'border-white/[0.08] bg-[#0a0a0a] text-neutral-200 hover:border-blue-500/60 hover:bg-white/[0.04]'
                      }`}
                    >
                      <span
                        className={`font-mono text-[10px] font-bold ${
                          isPlayingRef ? 'text-neutral-800' : 'text-neutral-500'
                        }`}
                      >
                        STR {stringNum}
                      </span>
                      <span className="mt-0.5 font-mono text-lg font-black">
                        {noteName}
                        <span className="text-xs font-bold opacity-75">{octave}</span>
                      </span>
                      <span
                        className={`font-mono text-[10px] ${
                          isPlayingRef ? 'text-neutral-900' : 'text-neutral-500'
                        }`}
                      >
                        {freq.toFixed(1)}Hz
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setLockedStringIdx((prev) => (prev === idx ? null : idx))
                      }
                      className={`rounded-lg py-0.5 font-mono text-[10px] font-bold transition-colors ${
                        isLocked
                          ? 'bg-blue-600 text-white'
                          : 'bg-white/[0.04] text-neutral-500 hover:bg-white/[0.08] hover:text-neutral-200'
                      }`}
                    >
                      {isLocked ? 'Locked' : 'Target'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
