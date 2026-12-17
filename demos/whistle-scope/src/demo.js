import { midiToFrequency } from "./analysis.js";

const MELODY = [
  { midi: 76, beats: 0.72 },
  { midi: 79, beats: 0.72 },
  { midi: 81, beats: 1.3 },
  { midi: 79, beats: 0.48 },
  { midi: 76, beats: 0.72 },
  { midi: 74, beats: 1.15 },
  { midi: 76, beats: 0.48 },
  { midi: 79, beats: 0.72 },
  { midi: 83, beats: 1.55 },
  { midi: 81, beats: 0.62 },
  { midi: 79, beats: 1.2 },
];

function seededNoise(seed) {
  let value = seed >>> 0;
  return () => {
    value = (1664525 * value + 1013904223) >>> 0;
    return value / 0xffffffff * 2 - 1;
  };
}

function synthesizeTake({ tempo = 132, preRoll = 0.45, pitchOffsets = [], drift = [], vibratoDepth = 12, seed = 1 }) {
  const sampleRate = 22050;
  const beat = 60 / tempo;
  const gap = beat * 0.16;
  const noteDurations = MELODY.map((note) => note.beats * beat);
  const duration = preRoll + noteDurations.reduce((sum, value) => sum + value + gap, 0) + 0.5;
  const samples = new Float32Array(Math.ceil(duration * sampleRate));
  const random = seededNoise(seed);
  let cursor = preRoll;
  let phase = 0;
  for (let noteIndex = 0; noteIndex < MELODY.length; noteIndex += 1) {
    const note = MELODY[noteIndex];
    const noteDuration = noteDurations[noteIndex];
    const start = Math.floor(cursor * sampleRate);
    const end = Math.min(samples.length, Math.floor((cursor + noteDuration) * sampleRate));
    const offset = pitchOffsets[noteIndex] ?? 0;
    const noteDrift = drift[noteIndex] ?? 0;
    for (let index = start; index < end; index += 1) {
      const elapsed = (index - start) / sampleRate;
      const progress = elapsed / noteDuration;
      const attack = Math.min(1, elapsed / 0.055);
      const release = Math.min(1, (noteDuration - elapsed) / 0.08);
      const envelope = Math.sin(Math.min(1, attack) * Math.PI / 2) * Math.sin(Math.min(1, release) * Math.PI / 2);
      const scoop = -34 * Math.exp(-elapsed / 0.038);
      const vibrato = Math.sin(2 * Math.PI * (5.4 + noteIndex * 0.025) * elapsed) * vibratoDepth * Math.min(1, elapsed / 0.22);
      const cents = offset + noteDrift * progress + scoop + vibrato;
      const frequency = midiToFrequency(note.midi + cents / 100);
      phase += 2 * Math.PI * frequency / sampleRate;
      const tonal = Math.sin(phase) + 0.075 * Math.sin(2 * phase + 0.3) + 0.025 * Math.sin(3 * phase);
      const breath = random() * 0.012 * (0.4 + 0.6 * attack);
      samples[index] += (tonal * 0.38 + breath) * envelope * (0.88 + 0.1 * Math.sin(noteIndex * 1.7));
    }
    cursor += noteDuration + gap;
  }
  return { samples, sampleRate };
}

export function encodeWav(samples, sampleRate) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeText = (offset, text) => {
    for (let index = 0; index < text.length; index += 1) view.setUint8(offset + index, text.charCodeAt(index));
  };
  writeText(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  writeText(8, "WAVE");
  writeText(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeText(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let index = 0; index < samples.length; index += 1) {
    const sample = Math.max(-1, Math.min(1, samples[index]));
    view.setInt16(44 + index * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
  }
  return buffer;
}

export function generateDemoFiles() {
  const reference = synthesizeTake({ tempo: 132, preRoll: 0.38, vibratoDepth: 11, seed: 13 });
  const comparison = synthesizeTake({
    tempo: 124,
    preRoll: 0.82,
    pitchOffsets: [-8, -17, -28, -12, 5, -36, -18, 8, 23, 12, -31],
    drift: [0, -8, -24, 5, 0, -18, 0, 7, -11, 0, -27],
    vibratoDepth: 21,
    seed: 29,
  });
  return {
    a: new File([encodeWav(reference.samples, reference.sampleRate)], "reference-demo.wav", { type: "audio/wav" }),
    b: new File([encodeWav(comparison.samples, comparison.sampleRate)], "comparison-demo.wav", { type: "audio/wav" }),
  };
}
