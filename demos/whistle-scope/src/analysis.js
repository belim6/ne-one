export const ALGORITHM_VERSION = "whistle-scope-dsp/0.1.0";

const NOTE_NAMES = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

export function percentile(values, fraction) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = clamp((sorted.length - 1) * fraction, 0, sorted.length - 1);
  const low = Math.floor(index);
  const high = Math.ceil(index);
  const weight = index - low;
  return sorted[low] * (1 - weight) + sorted[high] * weight;
}

export function standardDeviation(values, center = null) {
  if (!values.length) return 0;
  const mean = center ?? values.reduce((sum, value) => sum + value, 0) / values.length;
  return Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length);
}

export function frequencyToMidi(frequency) {
  return 69 + 12 * Math.log2(frequency / 440);
}

export function midiToFrequency(midi) {
  return 440 * 2 ** ((midi - 69) / 12);
}

export function midiToNoteName(midi) {
  const rounded = Math.round(midi);
  const octave = Math.floor(rounded / 12) - 1;
  return `${NOTE_NAMES[((rounded % 12) + 12) % 12]}${octave}`;
}

export function resampleLinear(input, sourceRate, targetRate = 11025) {
  if (sourceRate === targetRate) return new Float32Array(input);
  const length = Math.max(1, Math.floor(input.length * targetRate / sourceRate));
  const output = new Float32Array(length);
  const ratio = sourceRate / targetRate;
  for (let index = 0; index < length; index += 1) {
    const position = index * ratio;
    const left = Math.floor(position);
    const right = Math.min(input.length - 1, left + 1);
    const mix = position - left;
    output[index] = input[left] * (1 - mix) + input[right] * mix;
  }
  return output;
}

export function mixChannels(audioBuffer) {
  const mixed = new Float32Array(audioBuffer.length);
  for (let channel = 0; channel < audioBuffer.numberOfChannels; channel += 1) {
    const data = audioBuffer.getChannelData(channel);
    for (let index = 0; index < data.length; index += 1) mixed[index] += data[index] / audioBuffer.numberOfChannels;
  }
  return mixed;
}

export function sliceSamples(input, sampleRate, startSeconds, endSeconds) {
  const duration = input.length / sampleRate;
  const start = clamp(Number(startSeconds), 0, duration);
  const end = clamp(Number(endSeconds), 0, duration);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end - start < 0.075) {
    throw new Error("A cut must be at least 75 milliseconds long");
  }
  return input.slice(Math.floor(start * sampleRate), Math.ceil(end * sampleRate));
}

export function detectPitchYin(frame, sampleRate, options = {}) {
  const minFrequency = options.minFrequency ?? 65;
  const maxFrequency = options.maxFrequency ?? 2600;
  const threshold = options.threshold ?? 0.2;
  const tauMin = Math.max(2, Math.floor(sampleRate / maxFrequency));
  const tauMax = Math.min(Math.floor(sampleRate / minFrequency), Math.floor(frame.length / 2));
  if (tauMax <= tauMin + 2) return null;

  let mean = 0;
  for (const sample of frame) mean += sample;
  mean /= frame.length;
  const difference = new Float64Array(tauMax + 1);
  for (let tau = 1; tau <= tauMax; tau += 1) {
    let sum = 0;
    for (let index = 0; index < frame.length - tau; index += 1) {
      const delta = (frame[index] - mean) - (frame[index + tau] - mean);
      sum += delta * delta;
    }
    difference[tau] = sum;
  }

  const normalized = new Float64Array(tauMax + 1);
  normalized[0] = 1;
  let running = 0;
  for (let tau = 1; tau <= tauMax; tau += 1) {
    running += difference[tau];
    normalized[tau] = running ? difference[tau] * tau / running : 1;
  }

  let candidate = -1;
  for (let tau = tauMin; tau < tauMax; tau += 1) {
    if (normalized[tau] < threshold && normalized[tau] <= normalized[tau + 1]) {
      candidate = tau;
      break;
    }
  }
  if (candidate < 0) {
    let best = Infinity;
    for (let tau = tauMin; tau <= tauMax; tau += 1) {
      if (normalized[tau] < best) {
        best = normalized[tau];
        candidate = tau;
      }
    }
  }
  const confidence = 1 - normalized[candidate];
  if (confidence < (options.minConfidence ?? 0.62)) return null;

  const left = normalized[Math.max(tauMin, candidate - 1)];
  const center = normalized[candidate];
  const right = normalized[Math.min(tauMax, candidate + 1)];
  const denominator = 2 * (2 * center - right - left);
  const refined = denominator ? candidate + (right - left) / denominator : candidate;
  const frequency = sampleRate / refined;
  if (!Number.isFinite(frequency) || frequency < minFrequency || frequency > maxFrequency) return null;
  return { frequency, confidence };
}

function frameRms(samples, start, size) {
  let sum = 0;
  for (let index = 0; index < size; index += 1) sum += samples[start + index] ** 2;
  return Math.sqrt(sum / size);
}

function smoothPitchFrames(frames, radius = 2) {
  return frames.map((frame, index) => {
    if (frame.midi == null) return frame;
    const neighborhood = [];
    for (let offset = -radius; offset <= radius; offset += 1) {
      const value = frames[index + offset]?.midi;
      if (value != null) neighborhood.push(value);
    }
    const midi = median(neighborhood);
    return {
      ...frame,
      midi,
      frequency: midiToFrequency(midi),
      note: midiToNoteName(midi),
      cents: (midi - Math.round(midi)) * 100,
    };
  });
}

function estimateVibrato(noteFrames) {
  if (noteFrames.length < 18) return { rateHz: null, depthCents: null };
  const times = noteFrames.map((frame) => frame.time);
  const values = noteFrames.map((frame) => frame.midi * 100);
  const duration = times.at(-1) - times[0];
  if (duration < 0.42) return { rateHz: null, depthCents: null };
  const start = values[0];
  const slope = (values.at(-1) - start) / Math.max(duration, 0.001);
  const residual = values.map((value, index) => value - (start + slope * (times[index] - times[0])));
  const center = residual.reduce((sum, value) => sum + value, 0) / residual.length;
  let bestRate = null;
  let bestAmplitude = 0;
  for (let rate = 3; rate <= 9; rate += 0.1) {
    let real = 0;
    let imaginary = 0;
    for (let index = 0; index < residual.length; index += 1) {
      const angle = 2 * Math.PI * rate * (times[index] - times[0]);
      const value = residual[index] - center;
      real += value * Math.cos(angle);
      imaginary -= value * Math.sin(angle);
    }
    const amplitude = 2 * Math.hypot(real, imaginary) / residual.length;
    if (amplitude > bestAmplitude) {
      bestAmplitude = amplitude;
      bestRate = rate;
    }
  }
  if (bestAmplitude < 4) return { rateHz: null, depthCents: bestAmplitude };
  return { rateHz: bestRate, depthCents: bestAmplitude };
}

function buildNote(frames, startIndex, endIndex, hopSeconds) {
  const voiced = frames.slice(startIndex, endIndex + 1).filter((frame) => frame.midi != null);
  if (voiced.length < 3) return null;
  const midis = voiced.map((frame) => frame.midi);
  const centerMidi = median(midis);
  const attackCount = Math.max(2, Math.ceil(voiced.length * 0.2));
  const first = median(voiced.slice(0, attackCount).map((frame) => frame.midi));
  const last = median(voiced.slice(-attackCount).map((frame) => frame.midi));
  const middleStart = Math.floor(voiced.length * 0.35);
  const middleEnd = Math.max(middleStart + 1, Math.ceil(voiced.length * 0.65));
  const middle = median(voiced.slice(middleStart, middleEnd).map((frame) => frame.midi));
  const onset = frames[startIndex].time - hopSeconds / 2;
  const end = frames[endIndex].time + hopSeconds / 2;
  const vibrato = estimateVibrato(voiced);
  return {
    onset: Math.max(0, onset),
    duration: Math.max(hopSeconds, end - onset),
    end,
    midi: centerMidi,
    frequency: midiToFrequency(centerMidi),
    note: midiToNoteName(centerMidi),
    cents: (centerMidi - Math.round(centerMidi)) * 100,
    stabilityCents: standardDeviation(midis, centerMidi) * 100,
    attackCents: (first - middle) * 100,
    driftCents: (last - first) * 100,
    levelDb: median(voiced.map((frame) => frame.db)),
    purity: median(voiced.map((frame) => frame.confidence)),
    vibratoRateHz: vibrato.rateHz,
    vibratoDepthCents: vibrato.depthCents,
    frameStart: startIndex,
    frameEnd: endIndex,
  };
}

export function segmentNotes(frames, hopSeconds) {
  const notes = [];
  let start = null;
  let lastVoiced = null;
  let gap = 0;
  const gapTolerance = 2;

  const close = (endIndex) => {
    if (start == null || endIndex == null || endIndex < start) return;
    const note = buildNote(frames, start, endIndex, hopSeconds);
    if (note && note.duration >= 0.075) notes.push(note);
    start = null;
    lastVoiced = null;
    gap = 0;
  };

  for (let index = 0; index < frames.length; index += 1) {
    const frame = frames[index];
    if (frame.midi == null) {
      if (start != null) {
        gap += 1;
        if (gap > gapTolerance) close(lastVoiced);
      }
      continue;
    }
    if (start == null) {
      start = index;
      lastVoiced = index;
      gap = 0;
      continue;
    }

    const anchorFrames = frames.slice(Math.max(start, index - 10), index).filter((item) => item.midi != null);
    const anchor = median(anchorFrames.map((item) => item.midi));
    const candidate = Math.round(frame.midi);
    const persistent = [0, 1, 2]
      .map((offset) => frames[index + offset]?.midi)
      .filter((value) => value != null)
      .every((value) => Math.round(value) === candidate);
    if (anchor != null && Math.abs(frame.midi - anchor) > 0.68 && persistent) {
      close(lastVoiced);
      start = index;
    }
    lastVoiced = index;
    gap = 0;
  }
  close(lastVoiced);

  const merged = [];
  for (const note of notes) {
    const previous = merged.at(-1);
    const gapSeconds = previous ? note.onset - previous.end : Infinity;
    if (previous && Math.round(previous.midi) === Math.round(note.midi) && gapSeconds < 0.11) {
      const total = previous.duration + note.duration;
      previous.midi = (previous.midi * previous.duration + note.midi * note.duration) / total;
      previous.frequency = midiToFrequency(previous.midi);
      previous.note = midiToNoteName(previous.midi);
      previous.cents = (previous.midi - Math.round(previous.midi)) * 100;
      previous.duration = note.end - previous.onset;
      previous.end = note.end;
      previous.frameEnd = note.frameEnd;
      previous.stabilityCents = Math.max(previous.stabilityCents, note.stabilityCents);
      previous.driftCents = note.driftCents;
    } else {
      merged.push({ ...note });
    }
  }
  return merged;
}

export function summarizePerformance(frames, notes, duration) {
  const voiced = frames.filter((frame) => frame.midi != null);
  const levels = voiced.map((frame) => frame.db);
  const vibratoNotes = notes.filter((note) => note.vibratoRateHz != null);
  return {
    duration,
    noteCount: notes.length,
    voicedPercent: frames.length ? 100 * voiced.length / frames.length : 0,
    medianPitch: voiced.length ? median(voiced.map((frame) => frame.midi)) : null,
    medianStabilityCents: notes.length ? median(notes.map((note) => note.stabilityCents)) : null,
    medianAttackErrorCents: notes.length ? median(notes.map((note) => Math.abs(note.attackCents))) : null,
    medianDriftCents: notes.length ? median(notes.map((note) => note.driftCents)) : null,
    dynamicRangeDb: levels.length ? percentile(levels, 0.9) - percentile(levels, 0.1) : null,
    spectralPurityPercent: voiced.length ? 100 * median(voiced.map((frame) => frame.confidence)) : null,
    medianVibratoRateHz: vibratoNotes.length ? median(vibratoNotes.map((note) => note.vibratoRateHz)) : null,
    medianVibratoDepthCents: vibratoNotes.length ? median(vibratoNotes.map((note) => note.vibratoDepthCents)) : null,
  };
}

export function analyzeSamples(input, sourceSampleRate, options = {}) {
  const sampleRate = options.analysisSampleRate ?? 11025;
  const samples = resampleLinear(input, sourceSampleRate, sampleRate);
  const frameSize = options.frameSize ?? 1024;
  const hopSize = options.hopSize ?? 256;
  let globalEnergy = 0;
  for (const sample of samples) globalEnergy += sample * sample;
  const globalRms = Math.sqrt(globalEnergy / Math.max(1, samples.length));
  const gate = Math.max(options.absoluteGate ?? 0.0025, globalRms * (options.relativeGate ?? 0.075));
  const rawFrames = [];

  for (let start = 0; start + frameSize <= samples.length; start += hopSize) {
    const rms = frameRms(samples, start, frameSize);
    const time = (start + frameSize / 2) / sampleRate;
    if (rms < gate) {
      rawFrames.push({ time, frequency: null, midi: null, note: null, cents: null, confidence: 0, rms, db: 20 * Math.log10(rms + 1e-9) });
      continue;
    }
    const pitch = detectPitchYin(samples.subarray(start, start + frameSize), sampleRate, options);
    if (!pitch) {
      rawFrames.push({ time, frequency: null, midi: null, note: null, cents: null, confidence: 0, rms, db: 20 * Math.log10(rms + 1e-9) });
      continue;
    }
    const midi = frequencyToMidi(pitch.frequency);
    rawFrames.push({
      time,
      frequency: pitch.frequency,
      midi,
      note: midiToNoteName(midi),
      cents: (midi - Math.round(midi)) * 100,
      confidence: pitch.confidence,
      rms,
      db: 20 * Math.log10(rms + 1e-9),
    });
  }

  const frames = smoothPitchFrames(rawFrames);
  const hopSeconds = hopSize / sampleRate;
  const notes = segmentNotes(frames, hopSeconds);
  const duration = input.length / sourceSampleRate;
  return {
    algorithm: ALGORITHM_VERSION,
    sourceSampleRate,
    analysisSampleRate: sampleRate,
    frameSize,
    hopSize,
    duration,
    gate,
    frames,
    notes,
    metrics: summarizePerformance(frames, notes, duration),
  };
}

function noteMatchCost(a, b) {
  const pitch = Math.min(5, Math.abs(a.midi - b.midi));
  const duration = Math.abs(Math.log((a.duration + 0.04) / (b.duration + 0.04)));
  return pitch * 0.9 + duration * 0.45;
}

export function alignNotes(notesA, notesB) {
  const rows = notesA.length + 1;
  const columns = notesB.length + 1;
  const gapPenalty = 1.8;
  const score = Array.from({ length: rows }, () => new Float64Array(columns).fill(Infinity));
  const trace = Array.from({ length: rows }, () => new Uint8Array(columns));
  score[0][0] = 0;
  for (let row = 1; row < rows; row += 1) {
    score[row][0] = row * gapPenalty;
    trace[row][0] = 2;
  }
  for (let column = 1; column < columns; column += 1) {
    score[0][column] = column * gapPenalty;
    trace[0][column] = 3;
  }
  for (let row = 1; row < rows; row += 1) {
    for (let column = 1; column < columns; column += 1) {
      const diagonal = score[row - 1][column - 1] + noteMatchCost(notesA[row - 1], notesB[column - 1]);
      const up = score[row - 1][column] + gapPenalty;
      const left = score[row][column - 1] + gapPenalty;
      if (diagonal <= up && diagonal <= left) {
        score[row][column] = diagonal;
        trace[row][column] = 1;
      } else if (up <= left) {
        score[row][column] = up;
        trace[row][column] = 2;
      } else {
        score[row][column] = left;
        trace[row][column] = 3;
      }
    }
  }

  const matches = [];
  const gapsA = [];
  const gapsB = [];
  let row = notesA.length;
  let column = notesB.length;
  while (row > 0 || column > 0) {
    const direction = trace[row][column];
    if (direction === 1) {
      const aIndex = row - 1;
      const bIndex = column - 1;
      matches.push({ aIndex, bIndex, cost: noteMatchCost(notesA[aIndex], notesB[bIndex]) });
      row -= 1;
      column -= 1;
    } else if (direction === 2) {
      gapsB.push(row - 1);
      row -= 1;
    } else {
      gapsA.push(column - 1);
      column -= 1;
    }
  }
  matches.reverse();
  gapsA.reverse();
  gapsB.reverse();
  return { matches, gapsA, gapsB, cost: score.at(-1).at(-1) };
}

function interpolateMap(anchors, input) {
  if (!anchors.length) return input;
  if (anchors.length === 1) return input + anchors[0][1] - anchors[0][0];
  if (input <= anchors[0][0]) {
    const [x0, y0] = anchors[0];
    const [x1, y1] = anchors[1];
    return y0 + (input - x0) * (y1 - y0) / Math.max(0.001, x1 - x0);
  }
  for (let index = 1; index < anchors.length; index += 1) {
    if (input <= anchors[index][0]) {
      const [x0, y0] = anchors[index - 1];
      const [x1, y1] = anchors[index];
      return y0 + (input - x0) * (y1 - y0) / Math.max(0.001, x1 - x0);
    }
  }
  const [x0, y0] = anchors.at(-2);
  const [x1, y1] = anchors.at(-1);
  return y1 + (input - x1) * (y1 - y0) / Math.max(0.001, x1 - x0);
}

function localSlope(anchors, input) {
  if (anchors.length < 2) return 1;
  let index = anchors.findIndex(([x]) => x >= input);
  if (index <= 0) index = 1;
  if (index < 0) index = anchors.length - 1;
  const [x0, y0] = anchors[index - 1];
  const [x1, y1] = anchors[index];
  return clamp((y1 - y0) / Math.max(0.001, x1 - x0), 0.65, 1.5);
}

export function buildTimeMap(alignment, notesA, notesB, durationA, durationB) {
  const matched = alignment.matches;
  let aAnchors = [];
  let bAnchors = [];
  for (const match of matched) {
    const a = notesA[match.aIndex];
    const b = notesB[match.bIndex];
    aAnchors.push([a.onset + a.duration / 2, b.onset + b.duration / 2]);
    bAnchors.push([b.onset + b.duration / 2, a.onset + a.duration / 2]);
  }
  if (aAnchors.length < 2) {
    aAnchors = [[0, 0], [Math.max(durationA, 0.001), Math.max(durationB, 0.001)]];
    bAnchors = [[0, 0], [Math.max(durationB, 0.001), Math.max(durationA, 0.001)]];
  }
  return {
    aAnchors,
    bAnchors,
    mapAToB: (time) => clamp(interpolateMap(aAnchors, time), 0, durationB),
    mapBToA: (time) => clamp(interpolateMap(bAnchors, time), 0, durationA),
    slopeAToB: (time) => localSlope(aAnchors, time),
    slopeBToA: (time) => localSlope(bAnchors, time),
  };
}

export function compareAnalyses(a, b) {
  const alignment = alignNotes(a.notes, b.notes);
  const timeMap = buildTimeMap(alignment, a.notes, b.notes, a.duration, b.duration);
  const differences = alignment.matches.map((match) => {
    const noteA = a.notes[match.aIndex];
    const noteB = b.notes[match.bIndex];
    const pitchDeltaCents = (noteB.midi - noteA.midi) * 100;
    const durationRatio = noteB.duration / Math.max(0.001, noteA.duration);
    const mappedBOnset = timeMap.mapBToA(noteB.onset);
    const timingDeltaMs = (mappedBOnset - noteA.onset) * 1000;
    const score = Math.abs(pitchDeltaCents) / 45
      + Math.abs(Math.log(durationRatio)) * 1.4
      + Math.abs(noteB.stabilityCents - noteA.stabilityCents) / 70
      + Math.abs(noteB.attackCents - noteA.attackCents) / 90;
    return {
      ...match,
      noteA: noteA.note,
      noteB: noteB.note,
      onsetA: noteA.onset,
      onsetB: noteB.onset,
      pitchDeltaCents,
      durationRatio,
      timingDeltaMs,
      stabilityDeltaCents: noteB.stabilityCents - noteA.stabilityCents,
      attackDeltaCents: noteB.attackCents - noteA.attackCents,
      score,
    };
  });
  const pitchErrors = differences.map((difference) => Math.abs(difference.pitchDeltaCents));
  const rhythmErrors = differences.map((difference) => Math.abs(difference.durationRatio - 1) * 100);
  const coverageA = a.notes.length ? alignment.matches.length / a.notes.length : 0;
  const coverageB = b.notes.length ? alignment.matches.length / b.notes.length : 0;
  const normalizedCost = alignment.matches.length ? alignment.cost / alignment.matches.length : Infinity;
  return {
    algorithm: `${ALGORITHM_VERSION}/note-align-0.1`,
    alignment,
    timeMap,
    differences,
    rankedDifferences: [...differences].sort((left, right) => right.score - left.score),
    metrics: {
      matchedNotes: alignment.matches.length,
      coveragePercent: 100 * Math.min(coverageA, coverageB),
      meanAbsolutePitchCents: pitchErrors.length ? pitchErrors.reduce((sum, value) => sum + value, 0) / pitchErrors.length : null,
      medianAbsolutePitchCents: median(pitchErrors),
      medianDurationErrorPercent: median(rhythmErrors),
      alignmentConfidencePercent: Number.isFinite(normalizedCost) ? 100 * Math.exp(-normalizedCost / 2.2) : 0,
      tempoRatio: a.duration ? b.duration / a.duration : null,
    },
  };
}

export function fftMagnitudes(input) {
  const size = input.length;
  const real = new Float64Array(size);
  const imaginary = new Float64Array(size);
  for (let index = 0; index < size; index += 1) real[index] = input[index];
  for (let index = 1, reversed = 0; index < size; index += 1) {
    let bit = size >> 1;
    for (; reversed & bit; bit >>= 1) reversed ^= bit;
    reversed ^= bit;
    if (index < reversed) {
      [real[index], real[reversed]] = [real[reversed], real[index]];
      [imaginary[index], imaginary[reversed]] = [imaginary[reversed], imaginary[index]];
    }
  }
  for (let length = 2; length <= size; length <<= 1) {
    const angle = -2 * Math.PI / length;
    const baseReal = Math.cos(angle);
    const baseImaginary = Math.sin(angle);
    for (let start = 0; start < size; start += length) {
      let phaseReal = 1;
      let phaseImaginary = 0;
      for (let offset = 0; offset < length / 2; offset += 1) {
        const even = start + offset;
        const odd = even + length / 2;
        const oddReal = real[odd] * phaseReal - imaginary[odd] * phaseImaginary;
        const oddImaginary = real[odd] * phaseImaginary + imaginary[odd] * phaseReal;
        real[odd] = real[even] - oddReal;
        imaginary[odd] = imaginary[even] - oddImaginary;
        real[even] += oddReal;
        imaginary[even] += oddImaginary;
        const nextReal = phaseReal * baseReal - phaseImaginary * baseImaginary;
        phaseImaginary = phaseReal * baseImaginary + phaseImaginary * baseReal;
        phaseReal = nextReal;
      }
    }
  }
  const magnitudes = new Float32Array(size / 2);
  for (let index = 0; index < size / 2; index += 1) magnitudes[index] = Math.hypot(real[index], imaginary[index]);
  return magnitudes;
}

export function computeSpectrogram(input, sourceSampleRate, options = {}) {
  const sampleRate = options.sampleRate ?? 11025;
  const samples = resampleLinear(input, sourceSampleRate, sampleRate);
  const fftSize = options.fftSize ?? 512;
  const columns = Math.min(options.columns ?? 420, Math.max(1, Math.floor(samples.length / 128)));
  const minFrequency = options.minFrequency ?? 200;
  const maxFrequency = Math.min(options.maxFrequency ?? 4200, sampleRate / 2);
  const bins = options.bins ?? 96;
  const values = new Float32Array(columns * bins);
  let minDb = Infinity;
  let maxDb = -Infinity;
  for (let column = 0; column < columns; column += 1) {
    const center = columns === 1 ? 0 : Math.floor(column * (samples.length - 1) / (columns - 1));
    const start = clamp(center - Math.floor(fftSize / 2), 0, Math.max(0, samples.length - fftSize));
    const window = new Float32Array(fftSize);
    for (let index = 0; index < fftSize; index += 1) {
      const hann = 0.5 - 0.5 * Math.cos(2 * Math.PI * index / (fftSize - 1));
      window[index] = (samples[start + index] ?? 0) * hann;
    }
    const magnitudes = fftMagnitudes(window);
    for (let bin = 0; bin < bins; bin += 1) {
      const fraction = bin / Math.max(1, bins - 1);
      const frequency = minFrequency * (maxFrequency / minFrequency) ** fraction;
      const spectralIndex = clamp(Math.round(frequency * fftSize / sampleRate), 0, magnitudes.length - 1);
      const db = 20 * Math.log10(magnitudes[spectralIndex] + 1e-8);
      values[column * bins + bin] = db;
      minDb = Math.min(minDb, db);
      maxDb = Math.max(maxDb, db);
    }
  }
  return { columns, bins, values, minDb, maxDb, minFrequency, maxFrequency, duration: input.length / sourceSampleRate };
}
