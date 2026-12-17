import { alignNotes, clamp, median, midiToFrequency, midiToNoteName } from "./analysis.js";

const PITCH_CLASSES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function noteObject(midi, onset, duration, extra = {}) {
  return {
    onset,
    duration,
    end: onset + duration,
    midi,
    frequency: midiToFrequency(midi),
    note: midiToNoteName(midi),
    cents: 0,
    stabilityCents: 0,
    attackCents: 0,
    driftCents: 0,
    purity: 1,
    ...extra,
  };
}

function parsePitch(token) {
  const match = token.match(/^([A-Ga-g])([#b♯♭]?)(-?\d+)$/);
  if (!match) return null;
  const letter = match[1].toUpperCase();
  const accidental = match[2] === "#" || match[2] === "♯" ? 1 : match[2] === "b" || match[2] === "♭" ? -1 : 0;
  const midi = (Number(match[3]) + 1) * 12 + PITCH_CLASSES[letter] + accidental;
  return midi >= 0 && midi <= 127 ? midi : null;
}

export function parseManualMelody(input, bpm = 120) {
  const tempo = Number(bpm);
  if (!Number.isFinite(tempo) || tempo < 20 || tempo > 300) throw new Error("Tempo must be between 20 and 300 BPM");
  const tokens = String(input).trim().split(/[\s,|]+/).filter(Boolean);
  if (!tokens.length) throw new Error("Enter at least one note, for example E5:1 G5:1 A5:2");
  const secondsPerBeat = 60 / tempo;
  const notes = [];
  let cursor = 0;
  for (const token of tokens) {
    const parts = token.split(":");
    if (parts.length > 2) throw new Error(`Could not read “${token}”`);
    const beats = parts[1] == null ? 1 : Number(parts[1]);
    if (!Number.isFinite(beats) || beats <= 0 || beats > 64) throw new Error(`Invalid duration in “${token}”`);
    const duration = beats * secondsPerBeat;
    if (/^(r|rest)$/i.test(parts[0])) {
      cursor += duration;
      continue;
    }
    const midi = parsePitch(parts[0]);
    if (midi == null) throw new Error(`Could not read note “${parts[0]}”`);
    notes.push(noteObject(midi, cursor, duration, { beats }));
    cursor += duration;
  }
  if (!notes.length) throw new Error("The melody contains rests but no notes");
  return {
    kind: "manual",
    name: "Manual melody",
    bpm: tempo,
    duration: cursor,
    notes,
  };
}

function readAscii(bytes, start, length) {
  return String.fromCharCode(...bytes.subarray(start, start + length));
}

function readUint32(bytes, offset) {
  return ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
}

function readVlq(bytes, cursor, end) {
  let value = 0;
  let count = 0;
  while (cursor.position < end && count < 4) {
    const byte = bytes[cursor.position++];
    value = (value << 7) | (byte & 0x7f);
    count += 1;
    if (!(byte & 0x80)) return value;
  }
  throw new Error("Malformed MIDI variable-length value");
}

function parseTrack(bytes, start, end, index) {
  const cursor = { position: start };
  const active = new Map();
  const rawNotes = [];
  const tempos = [];
  let tick = 0;
  let runningStatus = null;
  let name = `Track ${index + 1}`;

  while (cursor.position < end) {
    tick += readVlq(bytes, cursor, end);
    if (cursor.position >= end) break;
    let status = bytes[cursor.position++];
    let firstData = null;
    if (status < 0x80) {
      if (runningStatus == null) throw new Error("MIDI running status appeared before a channel event");
      firstData = status;
      status = runningStatus;
    }
    if (status === 0xff) {
      runningStatus = null;
      const type = bytes[cursor.position++];
      const length = readVlq(bytes, cursor, end);
      if (cursor.position + length > end) throw new Error("MIDI meta event exceeds its track");
      if (type === 0x03) name = new TextDecoder().decode(bytes.subarray(cursor.position, cursor.position + length)) || name;
      if (type === 0x51 && length === 3) {
        const microseconds = (bytes[cursor.position] << 16) | (bytes[cursor.position + 1] << 8) | bytes[cursor.position + 2];
        tempos.push({ tick, microseconds });
      }
      cursor.position += length;
      if (type === 0x2f) break;
      continue;
    }
    if (status === 0xf0 || status === 0xf7) {
      runningStatus = null;
      const length = readVlq(bytes, cursor, end);
      cursor.position += length;
      if (cursor.position > end) throw new Error("MIDI SysEx event exceeds its track");
      continue;
    }
    if (status >= 0xf0) throw new Error(`Unsupported MIDI system event 0x${status.toString(16)}`);
    runningStatus = status;
    const command = status & 0xf0;
    const channel = status & 0x0f;
    const dataLength = command === 0xc0 || command === 0xd0 ? 1 : 2;
    const data1 = firstData ?? bytes[cursor.position++];
    const data2 = dataLength === 2 ? bytes[cursor.position++] : 0;
    if (cursor.position > end) throw new Error("MIDI channel event exceeds its track");
    if (channel === 9 || (command !== 0x80 && command !== 0x90)) continue;
    const key = `${channel}:${data1}`;
    if (command === 0x90 && data2 > 0) {
      const stack = active.get(key) || [];
      stack.push({ tick, midi: data1, velocity: data2, channel });
      active.set(key, stack);
    } else {
      const stack = active.get(key);
      const opened = stack?.shift();
      if (opened && tick > opened.tick) rawNotes.push({ ...opened, endTick: tick, durationTicks: tick - opened.tick });
      if (stack && !stack.length) active.delete(key);
    }
  }
  return { index, name, rawNotes, tempos };
}

function tempoTimeline(tracks, ticksPerBeat) {
  const events = tracks.flatMap((track) => track.tempos).sort((a, b) => a.tick - b.tick);
  const collapsed = [{ tick: 0, microseconds: 500000 }];
  for (const event of events) {
    if (collapsed.at(-1).tick === event.tick) collapsed[collapsed.length - 1] = event;
    else collapsed.push(event);
  }
  let seconds = 0;
  for (let index = 0; index < collapsed.length; index += 1) {
    if (index) {
      const previous = collapsed[index - 1];
      seconds += (collapsed[index].tick - previous.tick) * previous.microseconds / 1_000_000 / ticksPerBeat;
    }
    collapsed[index].seconds = seconds;
  }
  const toSeconds = (tick) => {
    let event = collapsed[0];
    for (let index = 1; index < collapsed.length && collapsed[index].tick <= tick; index += 1) event = collapsed[index];
    return event.seconds + (tick - event.tick) * event.microseconds / 1_000_000 / ticksPerBeat;
  };
  return { events: collapsed, toSeconds };
}

function monophonicMelody(rawNotes, toSeconds) {
  const sorted = [...rawNotes].sort((a, b) => a.tick - b.tick || b.midi - a.midi || a.endTick - b.endTick);
  const chosen = [];
  for (let index = 0; index < sorted.length;) {
    let end = index + 1;
    while (end < sorted.length && sorted[end].tick === sorted[index].tick) end += 1;
    chosen.push(sorted[index]);
    index = end;
  }
  return chosen.map((raw, index) => {
    const onset = toSeconds(raw.tick);
    const nextOnset = index + 1 < chosen.length ? toSeconds(chosen[index + 1].tick) : Infinity;
    const rawEnd = toSeconds(raw.endTick);
    const end = Math.max(onset + 0.001, Math.min(rawEnd, nextOnset));
    return noteObject(raw.midi, onset, end - onset, { velocity: raw.velocity, channel: raw.channel, tick: raw.tick, endTick: raw.endTick });
  });
}

export function parseMidi(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length < 14 || readAscii(bytes, 0, 4) !== "MThd") throw new Error("Not a Standard MIDI File");
  const headerLength = readUint32(bytes, 4);
  if (headerLength < 6 || bytes.length < 8 + headerLength) throw new Error("Malformed MIDI header");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const format = view.getUint16(8, false);
  const trackCount = view.getUint16(10, false);
  const division = view.getUint16(12, false);
  if (division & 0x8000) throw new Error("SMPTE-timed MIDI files are not supported");
  if (!division || !trackCount) throw new Error("MIDI file has no musical tracks");
  let position = 8 + headerLength;
  const parsedTracks = [];
  for (let index = 0; index < trackCount; index += 1) {
    if (position + 8 > bytes.length || readAscii(bytes, position, 4) !== "MTrk") throw new Error("Missing MIDI track chunk");
    const length = readUint32(bytes, position + 4);
    const start = position + 8;
    const end = start + length;
    if (end > bytes.length) throw new Error("MIDI track exceeds the file length");
    parsedTracks.push(parseTrack(bytes, start, end, index));
    position = end;
  }
  const timeline = tempoTimeline(parsedTracks, division);
  const tracks = parsedTracks.map((track) => ({
    index: track.index,
    name: track.name,
    notes: monophonicMelody(track.rawNotes, timeline.toSeconds),
    rawNoteCount: track.rawNotes.length,
  }));
  const usableTracks = tracks.filter((track) => track.notes.length);
  if (!usableTracks.length) throw new Error("No pitched note events were found in this MIDI file");
  const recommendedTrackIndex = [...usableTracks].sort((a, b) => b.notes.length - a.notes.length)[0].index;
  return { format, ticksPerBeat: division, tempoEvents: timeline.events, tracks, recommendedTrackIndex };
}

export function targetFromMidiTrack(midi, trackIndex, fileName = "MIDI melody") {
  const track = midi.tracks.find((candidate) => candidate.index === Number(trackIndex));
  if (!track?.notes.length) throw new Error("Choose a MIDI track containing notes");
  return {
    kind: "midi",
    name: `${fileName} · ${track.name}`,
    trackIndex: track.index,
    duration: Math.max(...track.notes.map((note) => note.end)),
    notes: track.notes.map((note) => ({ ...note })),
    midi: { format: midi.format, ticksPerBeat: midi.ticksPerBeat },
  };
}

function fitGlobalTiming(matches, performanceNotes, targetNotes) {
  if (!matches.length) return { offset: 0, scale: 1 };
  const points = matches.map(({ performanceIndex, targetIndex }) => ({
    target: targetNotes[targetIndex].onset + targetNotes[targetIndex].duration / 2,
    performance: performanceNotes[performanceIndex].onset + performanceNotes[performanceIndex].duration / 2,
  }));
  if (points.length === 1) return { offset: points[0].performance - points[0].target, scale: 1 };
  const targetMean = points.reduce((sum, point) => sum + point.target, 0) / points.length;
  const performanceMean = points.reduce((sum, point) => sum + point.performance, 0) / points.length;
  const numerator = points.reduce((sum, point) => sum + (point.target - targetMean) * (point.performance - performanceMean), 0);
  const denominator = points.reduce((sum, point) => sum + (point.target - targetMean) ** 2, 0);
  const scale = clamp(denominator ? numerator / denominator : 1, 0.25, 4);
  return { scale, offset: performanceMean - scale * targetMean };
}

export function scorePerformance(performance, target, toleranceCents = 25) {
  if (!performance?.notes?.length) throw new Error("The recording has no detected notes to score");
  if (!target?.notes?.length) throw new Error("The intended melody has no notes");
  const aligned = alignNotes(target.notes, performance.notes);
  const matches = aligned.matches.map((match) => ({ targetIndex: match.aIndex, performanceIndex: match.bIndex, cost: match.cost }));
  const timing = fitGlobalTiming(matches, performance.notes, target.notes);
  const differences = matches.map((match) => {
    const intended = target.notes[match.targetIndex];
    const performed = performance.notes[match.performanceIndex];
    const pitchErrorCents = (performed.midi - intended.midi) * 100;
    const expectedOnset = timing.offset + timing.scale * intended.onset;
    const timingErrorMs = (performed.onset - expectedOnset) * 1000;
    const expectedDuration = Math.max(0.001, timing.scale * intended.duration);
    const durationErrorPercent = (performed.duration / expectedDuration - 1) * 100;
    const severity = Math.abs(pitchErrorCents) / 25 + Math.abs(timingErrorMs) / 120 + Math.abs(durationErrorPercent) / 35;
    return {
      ...match,
      intendedNote: intended.note,
      performedNote: performed.note,
      intendedOnset: intended.onset,
      performedOnset: performed.onset,
      expectedOnset,
      pitchErrorCents,
      timingErrorMs,
      durationErrorPercent,
      withinTolerance: Math.abs(pitchErrorCents) <= toleranceCents,
      severity,
    };
  });
  const pitchErrors = differences.map((item) => Math.abs(item.pitchErrorCents));
  const timingErrors = differences.map((item) => Math.abs(item.timingErrorMs));
  const durationErrors = differences.map((item) => Math.abs(item.durationErrorPercent));
  const coveragePercent = 100 * matches.length / target.notes.length;
  const withinTolerancePercent = differences.length
    ? 100 * differences.filter((item) => item.withinTolerance).length / differences.length
    : 0;
  const targetToPerformance = (time) => timing.offset + timing.scale * time;
  const performanceToTarget = (time) => (time - timing.offset) / Math.max(0.001, timing.scale);
  return {
    algorithm: "whistle-scope/intended-score-0.1",
    toleranceCents,
    alignment: {
      matches,
      missedTargetIndices: aligned.gapsB,
      extraPerformanceIndices: aligned.gapsA,
      cost: aligned.cost,
    },
    timing: { ...timing, targetToPerformance, performanceToTarget },
    differences,
    rankedDifferences: [...differences].sort((left, right) => right.severity - left.severity),
    metrics: {
      matchedNotes: matches.length,
      intendedNotes: target.notes.length,
      performedNotes: performance.notes.length,
      coveragePercent,
      withinTolerancePercent,
      meanAbsolutePitchCents: pitchErrors.length ? pitchErrors.reduce((sum, value) => sum + value, 0) / pitchErrors.length : null,
      medianAbsolutePitchCents: median(pitchErrors),
      medianAbsoluteTimingMs: median(timingErrors),
      medianDurationErrorPercent: median(durationErrors),
      tempoScale: timing.scale,
      startOffsetSeconds: timing.offset,
    },
  };
}
