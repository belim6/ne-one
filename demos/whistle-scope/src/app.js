import {
  ALGORITHM_VERSION,
  analyzeSamples,
  compareAnalyses,
  computeSpectrogram,
  mixChannels,
  sliceSamples,
} from "./analysis.js";
import { encodeWav, generateDemoFiles } from "./demo.js";
import { bindRecorder } from "./recorder.js";
import { parseManualMelody, parseMidi, scorePerformance, targetFromMidiTrack } from "./score.js";
import {
  drawPianoRoll,
  drawPitch,
  drawSpectrogram,
  fromReferenceTime,
  hitTestNote,
  toReferenceTime,
} from "./render.js";

const elementIds = [
  "demo-button", "export-button", "engine-status", "operation-description", "operation-controls", "intended-panel",
  "target-status", "manual-notes", "manual-bpm", "apply-notes-button", "midi-file", "midi-track-select", "target-error",
  "play-button", "play-icon", "stop-button", "current-time", "total-time", "scrubber", "mode-controls", "reference-controls",
  "pitch-canvas", "pitch-empty", "pitch-empty-copy", "cursor-readout", "spectrogram-canvas", "piano-canvas", "note-count",
  "metric-pitch", "metric-rhythm", "metric-coverage", "metric-alignment", "metric-stability", "metric-stability-label",
  "metric-pitch-label", "metric-pitch-detail", "metric-rhythm-label", "metric-rhythm-detail", "metric-coverage-label",
  "metric-coverage-detail", "metric-alignment-label", "metric-alignment-detail", "selected-source", "selected-note",
  "selected-cents", "selected-time", "detail-duration", "detail-stability", "detail-attack", "detail-drift", "detail-vibrato",
  "detail-purity", "divergence-list", "divergence-title", "divergence-unit", "legend-a", "legend-b", "kicker-a", "kicker-b",
];
for (const key of ["a", "b"]) {
  elementIds.push(
    `trim-panel-${key}`, `trim-${key}-label`, `trim-${key}-in-range`, `trim-${key}-out-range`,
    `trim-${key}-in`, `trim-${key}-out`, `trim-${key}-apply`, `trim-${key}-reset`, `trim-${key}-download`,
  );
}
const elements = Object.fromEntries(elementIds.map((id) => [id, document.getElementById(id)]));

const state = {
  audioContext: null,
  tracks: { a: null, b: null },
  comparison: null,
  operationMode: "recording",
  intended: null,
  score: null,
  midi: null,
  reference: "a",
  mode: "dual",
  playhead: 0,
  playing: false,
  animationFrame: null,
  selected: null,
  pitchLayout: null,
  noteBoxes: [],
};

function setStatus(message, kind = "normal") {
  elements["engine-status"].textContent = message;
  elements["engine-status"].style.color = kind === "error" ? "#ff6868" : kind === "busy" ? "#ffbd4a" : "";
}

function formatTime(seconds) {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const minutes = Math.floor(safe / 60).toString().padStart(2, "0");
  const remainder = (safe % 60).toFixed(3).padStart(6, "0");
  return `${minutes}:${remainder}`;
}

function signed(value, digits = 0, suffix = "") {
  if (value == null || !Number.isFinite(value)) return "—";
  return `${value > 0 ? "+" : ""}${value.toFixed(digits)}${suffix}`;
}

function absolute(value, digits = 0, suffix = "") {
  return value == null || !Number.isFinite(value) ? "—" : `${Math.abs(value).toFixed(digits)}${suffix}`;
}

function currentDuration() {
  if (state.operationMode === "score") return state.tracks.a?.analysis?.duration || state.intended?.duration || 0;
  return state.tracks[state.reference]?.analysis?.duration
    || state.tracks.a?.analysis?.duration
    || state.tracks.b?.analysis?.duration
    || 0;
}

function model() {
  return {
    tracks: state.tracks,
    comparison: state.operationMode === "recording" ? state.comparison : null,
    operationMode: state.operationMode,
    intended: state.intended,
    score: state.score,
    reference: state.operationMode === "score" ? "a" : state.reference,
    playhead: state.playhead,
    selected: state.selected,
  };
}

function ensureAudioContext() {
  if (!state.audioContext) state.audioContext = new AudioContext();
  return state.audioContext;
}

function trimControls(key) {
  return {
    label: elements[`trim-${key}-label`],
    inRange: elements[`trim-${key}-in-range`],
    outRange: elements[`trim-${key}-out-range`],
    inNumber: elements[`trim-${key}-in`],
    outNumber: elements[`trim-${key}-out`],
    apply: elements[`trim-${key}-apply`],
    reset: elements[`trim-${key}-reset`],
    download: elements[`trim-${key}-download`],
  };
}

function updateTrimUi(key) {
  const controls = trimControls(key);
  const track = state.tracks[key];
  const disabled = !track;
  const duration = track?.source.duration || 0;
  const start = track?.trim.start || 0;
  const end = track?.trim.end || 0;
  for (const input of [controls.inRange, controls.outRange, controls.inNumber, controls.outNumber]) {
    input.disabled = disabled;
    input.max = String(duration);
  }
  controls.inRange.value = String(start);
  controls.outRange.value = String(end);
  controls.inNumber.value = start.toFixed(2);
  controls.outNumber.value = end.toFixed(2);
  controls.label.textContent = `${formatTime(start)} → ${formatTime(end)}`;
  controls.apply.disabled = disabled;
  controls.reset.disabled = disabled || !track.trim.active;
  controls.download.disabled = disabled || !track.trim.active;
}

function updateTrackUi(key, phase = null, error = null) {
  const slot = document.getElementById(`drop-${key}`);
  slot.setAttribute("aria-busy", String(Boolean(phase)));
  const track = state.tracks[key];
  slot.classList.toggle("ready", Boolean(track));
  slot.classList.toggle("error", Boolean(error));
  document.getElementById(`name-${key}`).textContent = error || track?.file.name || (key === "a" ? "Drop or choose a recording" : "Drop or choose a second take");
  document.getElementById(`state-${key}`).textContent = error ? "ERROR" : phase || (track ? track.trim.active ? "CUT" : "READY" : "EMPTY");
  document.getElementById(`meta-${key}`).textContent = track
    ? `${track.analysis.notes.length} NOTES · ${formatTime(track.analysis.duration)}${track.trim.active ? ` · SOURCE ${formatTime(track.source.duration)}` : ""}`
    : key === "a" ? "WAV · MP3 · M4A" : "OPTIONAL";
  if (!phase) updateTrimUi(key);
}

function disposeTrack(key) {
  const track = state.tracks[key];
  if (!track) return;
  track.audio.pause();
  URL.revokeObjectURL(track.url);
  state.tracks[key] = null;
}

async function analyzeSegment(source, start, end, key) {
  const samples = sliceSamples(source.samples, source.sampleRate, start, end);
  setStatus(`TRACK ${key.toUpperCase()} · EXTRACTING PITCH`, "busy");
  await new Promise((resolve) => requestAnimationFrame(resolve));
  const analysis = analyzeSamples(samples, source.sampleRate);
  if (!analysis.frames.some((frame) => frame.midi != null)) throw new Error("No stable monophonic pitch was detected in this segment");
  setStatus(`TRACK ${key.toUpperCase()} · BUILDING SPECTRUM`, "busy");
  await new Promise((resolve) => requestAnimationFrame(resolve));
  const spectrogram = computeSpectrogram(samples, source.sampleRate);
  return { samples, analysis, spectrogram };
}

async function installSegment(key, source, start, end, deferComparison = false) {
  updateTrackUi(key, "ANALYZING");
  const analyzed = await analyzeSegment(source, start, end, key);
  const active = start > 0.0005 || end < source.duration - 0.0005;
  const audioBlob = active
    ? new Blob([encodeWav(analyzed.samples, source.sampleRate)], { type: "audio/wav" })
    : source.file;
  const url = URL.createObjectURL(audioBlob);
  const audio = new Audio(url);
  audio.preload = "auto";
  audio.preservesPitch = true;
  audio.addEventListener("ended", handleMediaEnded);
  disposeTrack(key);
  state.tracks[key] = {
    key,
    file: source.file,
    source,
    trim: { start, end, active },
    url,
    audio,
    ...analyzed,
  };
  updateTrackUi(key);
  if (!state.selected || state.selected.track === key) state.selected = { track: key, noteIndex: 0 };
  if (!deferComparison) recomputeComparison();
}

async function loadFile(key, file, deferComparison = false) {
  if (!file) return;
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (!file.type.startsWith("audio/") && !["wav", "mp3", "m4a", "aac", "ogg", "flac"].includes(extension)) {
    updateTrackUi(key, null, "Unsupported file type");
    return;
  }
  updateTrackUi(key, "DECODING");
  setStatus(`DECODING TRACK ${key.toUpperCase()}`, "busy");
  try {
    const context = ensureAudioContext();
    const bytes = await file.arrayBuffer();
    const decoded = await context.decodeAudioData(bytes.slice(0));
    if (decoded.duration > 20 * 60) throw new Error("Analysis is capped at 20 minutes per recording");
    const samples = mixChannels(decoded);
    const source = { file, samples, sampleRate: decoded.sampleRate, duration: samples.length / decoded.sampleRate };
    await installSegment(key, source, 0, source.duration, deferComparison);
    return true;
  } catch (error) {
    console.error(error);
    updateTrackUi(key, null, error.message || "Could not decode audio");
    setStatus(`TRACK ${key.toUpperCase()} FAILED · ${error.message}`, "error");
  }
}

function recomputeComparison() {
  pauseAll();
  state.playhead = 0;
  if (state.operationMode === "score") {
    state.comparison = null;
    state.mode = "a";
    state.reference = "a";
    if (state.tracks.a && state.intended) {
      try {
        state.score = scorePerformance(state.tracks.a.analysis, state.intended);
        const worst = state.score.rankedDifferences[0];
        if (worst) state.selected = { track: "a", noteIndex: worst.performanceIndex };
        setStatus(`${state.score.metrics.matchedNotes}/${state.score.metrics.intendedNotes} INTENDED NOTES LINKED · READY`);
      } catch (error) {
        state.score = null;
        setStatus(`SCORING FAILED · ${error.message}`, "error");
      }
    } else {
      state.score = null;
      if (state.tracks.a) setStatus("PERFORMANCE READY · ADD INTENDED NOTES");
      else if (state.intended) setStatus("INTENDED MELODY READY · ADD PERFORMANCE");
      else setStatus("WAITING FOR PERFORMANCE + INTENDED NOTES");
    }
    renderAll();
    return;
  }

  state.score = null;
  if (state.tracks.a && state.tracks.b) {
    setStatus("ALIGNING NOTE SEQUENCES", "busy");
    state.comparison = compareAnalyses(state.tracks.a.analysis, state.tracks.b.analysis);
    const worst = state.comparison.rankedDifferences[0];
    if (worst) state.selected = { track: state.reference === "a" ? "b" : "a", noteIndex: state.reference === "a" ? worst.bIndex : worst.aIndex };
    setStatus(`${state.comparison.metrics.matchedNotes} NOTES LINKED · READY`);
  } else {
    state.comparison = null;
    const available = state.tracks.a ? "a" : state.tracks.b ? "b" : null;
    if (available) {
      state.reference = available;
      state.mode = available;
      setStatus(`TRACK ${available.toUpperCase()} ANALYZED · READY`);
    } else {
      setStatus("WAITING FOR SIGNAL");
    }
  }
  renderAll();
}

async function loadDemo() {
  pauseAll();
  state.operationMode = "recording";
  setStatus("SYNTHESIZING TWO WHISTLE TAKES", "busy");
  elements["demo-button"].disabled = true;
  try {
    const files = generateDemoFiles();
    await Promise.all([loadFile("a", files.a, true), loadFile("b", files.b, true)]);
    state.reference = "a";
    state.mode = "dual";
    recomputeComparison();
  } finally {
    elements["demo-button"].disabled = false;
  }
}

function setMetricCopy(scoreMode) {
  const copy = scoreMode ? {
    "metric-pitch-label": "PITCH ERROR", "metric-pitch-detail": "median absolute cents",
    "metric-rhythm-label": "TIMING ERROR", "metric-rhythm-detail": "median after global tempo fit",
    "metric-coverage-label": "WITHIN ±25¢", "metric-coverage-detail": "of matched intended notes",
    "metric-alignment-label": "NOTE MATCH", "metric-alignment-detail": "intended melody coverage",
  } : {
    "metric-pitch-label": "PITCH Δ", "metric-pitch-detail": "median absolute cents",
    "metric-rhythm-label": "RHYTHM Δ", "metric-rhythm-detail": "median duration error",
    "metric-coverage-label": "NOTE MATCH", "metric-coverage-detail": "aligned coverage",
    "metric-alignment-label": "ALIGNMENT", "metric-alignment-detail": "sequence confidence",
  };
  for (const [id, value] of Object.entries(copy)) elements[id].textContent = value;
}

function renderMetrics() {
  const scoreMode = state.operationMode === "score";
  setMetricCopy(scoreMode);
  const reference = scoreMode ? state.tracks.a : state.tracks[state.reference];
  if (scoreMode && state.score) {
    elements["metric-pitch"].textContent = absolute(state.score.metrics.medianAbsolutePitchCents, 0, "¢");
    elements["metric-rhythm"].textContent = absolute(state.score.metrics.medianAbsoluteTimingMs, 0, " ms");
    elements["metric-coverage"].textContent = absolute(state.score.metrics.withinTolerancePercent, 0, "%");
    elements["metric-alignment"].textContent = absolute(state.score.metrics.coveragePercent, 0, "%");
  } else if (!scoreMode && state.comparison) {
    elements["metric-pitch"].textContent = absolute(state.comparison.metrics.medianAbsolutePitchCents, 0, "¢");
    elements["metric-rhythm"].textContent = absolute(state.comparison.metrics.medianDurationErrorPercent, 0, "%");
    elements["metric-coverage"].textContent = absolute(state.comparison.metrics.coveragePercent, 0, "%");
    elements["metric-alignment"].textContent = absolute(state.comparison.metrics.alignmentConfidencePercent, 0, "%");
  } else if (reference) {
    elements["metric-pitch"].textContent = `${reference.analysis.notes.length}`;
    elements["metric-rhythm"].textContent = "—";
    elements["metric-coverage"].textContent = absolute(reference.analysis.metrics.voicedPercent, 0, "%");
    elements["metric-alignment"].textContent = scoreMode ? "ADD NOTES" : "1 TAKE";
  } else {
    for (const id of ["metric-pitch", "metric-rhythm", "metric-coverage", "metric-alignment"]) elements[id].textContent = "—";
  }
  elements["metric-stability"].textContent = reference ? absolute(reference.analysis.metrics.medianStabilityCents, 0, "¢") : "—";
  elements["metric-stability-label"].textContent = reference ? scoreMode ? "performance median" : `track ${state.reference.toUpperCase()} median` : "selected recording";
}

function selectedScoreDifference() {
  if (!state.score || !state.selected) return null;
  return state.score.differences.find((difference) => state.selected.track === "target"
    ? difference.targetIndex === state.selected.noteIndex
    : difference.performanceIndex === state.selected.noteIndex) || null;
}

function selectedRecordingDifference() {
  if (!state.comparison || !state.selected) return null;
  return state.comparison.differences.find((difference) => state.selected.track === "a"
    ? difference.aIndex === state.selected.noteIndex
    : difference.bIndex === state.selected.noteIndex) || null;
}

function renderInspector() {
  const selected = state.selected;
  const targetSelected = selected?.track === "target";
  const note = targetSelected
    ? state.intended?.notes[selected.noteIndex]
    : selected ? state.tracks[selected.track]?.analysis?.notes[selected.noteIndex] : null;
  if (!note) {
    elements["selected-source"].textContent = "SELECT AN EVENT";
    elements["selected-note"].textContent = "—";
    elements["selected-cents"].textContent = "Select a note block";
    elements["selected-time"].textContent = state.operationMode === "score" ? "load a recording and intended melody" : "or load the demo";
    for (const id of ["detail-duration", "detail-stability", "detail-attack", "detail-drift", "detail-vibrato", "detail-purity"]) elements[id].textContent = "—";
    return;
  }

  if (state.operationMode === "score") {
    const difference = selectedScoreDifference();
    elements["selected-source"].textContent = targetSelected ? `INTENDED · EVENT ${selected.noteIndex + 1}` : `PERFORMANCE · EVENT ${selected.noteIndex + 1}`;
    elements["selected-note"].textContent = note.note;
    elements["selected-cents"].textContent = difference
      ? targetSelected
        ? `${difference.performedNote} performed · ${signed(difference.pitchErrorCents, 0, "¢")}`
        : `${signed(difference.pitchErrorCents, 0, "¢")} vs ${difference.intendedNote} intended`
      : targetSelected ? "intended target · no matched performance" : `${signed(note.cents, 0, "¢")} from nearest semitone`;
    elements["selected-time"].textContent = targetSelected
      ? `${formatTime(note.onset)} → ${formatTime(note.end)} in intended melody`
      : `${formatTime(note.onset)} → ${formatTime(note.end)} in recording`;
    elements["detail-duration"].textContent = `${note.duration.toFixed(2)} s`;
    elements["detail-stability"].textContent = targetSelected ? "intended" : `${note.stabilityCents.toFixed(0)} ¢`;
    elements["detail-attack"].textContent = targetSelected ? "—" : signed(note.attackCents, 0, " ¢");
    elements["detail-drift"].textContent = difference ? `${signed(difference.timingErrorMs, 0, " ms")} timing` : targetSelected ? "—" : signed(note.driftCents, 0, " ¢");
    elements["detail-vibrato"].textContent = targetSelected ? "—" : note.vibratoRateHz == null ? "not resolved" : `${note.vibratoRateHz.toFixed(1)} Hz · ±${note.vibratoDepthCents.toFixed(0)}¢`;
    elements["detail-purity"].textContent = targetSelected ? "—" : `${(note.purity * 100).toFixed(0)}%`;
    return;
  }

  const difference = selectedRecordingDifference();
  elements["selected-source"].textContent = `TRACK ${selected.track.toUpperCase()} · EVENT ${selected.noteIndex + 1}`;
  elements["selected-note"].textContent = note.note;
  const relative = difference ? (selected.track === "b" ? difference.pitchDeltaCents : -difference.pitchDeltaCents) : null;
  elements["selected-cents"].textContent = difference
    ? `${signed(note.cents, 0, "¢")} from note center · ${signed(relative, 0, "¢")} vs pair`
    : `${signed(note.cents, 0, "¢")} from nearest semitone`;
  elements["selected-time"].textContent = `${formatTime(note.onset)} → ${formatTime(note.end)}`;
  elements["detail-duration"].textContent = `${note.duration.toFixed(2)} s`;
  elements["detail-stability"].textContent = `${note.stabilityCents.toFixed(0)} ¢`;
  elements["detail-attack"].textContent = signed(note.attackCents, 0, " ¢");
  elements["detail-drift"].textContent = signed(note.driftCents, 0, " ¢");
  elements["detail-vibrato"].textContent = note.vibratoRateHz == null ? "not resolved" : `${note.vibratoRateHz.toFixed(1)} Hz · ±${note.vibratoDepthCents.toFixed(0)}¢`;
  elements["detail-purity"].textContent = `${(note.purity * 100).toFixed(0)}%`;
}

function renderDivergences() {
  const list = elements["divergence-list"];
  list.replaceChildren();
  if (state.operationMode === "score") {
    elements["divergence-title"].textContent = "Practice targets";
    elements["divergence-unit"].textContent = "measured against intended notes";
    if (!state.score?.rankedDifferences.length) {
      const empty = document.createElement("div");
      empty.className = "list-empty";
      empty.textContent = "A recording plus intended notes reveals pitch, timing, and duration targets.";
      list.append(empty);
      return;
    }
    state.score.rankedDifferences.slice(0, 6).forEach((difference, index) => {
      const row = document.createElement("button");
      row.type = "button";
      row.className = "divergence-row";
      row.innerHTML = `
        <span class="divergence-rank">${String(index + 1).padStart(2, "0")}</span>
        <span class="divergence-note">${difference.performedNote}<small>aim ${difference.intendedNote}</small></span>
        <span class="delta-block"><span>pitch</span><b>${signed(difference.pitchErrorCents, 0, "¢")}</b></span>
        <span class="delta-block"><span>timing</span><b>${signed(difference.timingErrorMs, 0, "ms")}</b></span>
        <span class="severity"><i style="width:${Math.min(100, difference.severity * 24)}%"></i></span>`;
      row.addEventListener("click", () => {
        state.selected = { track: "a", noteIndex: difference.performanceIndex };
        seek(state.tracks.a.analysis.notes[difference.performanceIndex].onset);
      });
      list.append(row);
    });
    return;
  }

  elements["divergence-title"].textContent = "Largest divergences";
  elements["divergence-unit"].textContent = "relative, not a score";
  if (!state.comparison?.rankedDifferences.length) {
    const empty = document.createElement("div");
    empty.className = "list-empty";
    empty.textContent = "Two analyzed tracks reveal the highest-leverage differences.";
    list.append(empty);
    return;
  }
  const takeKey = state.reference === "a" ? "b" : "a";
  state.comparison.rankedDifferences.slice(0, 6).forEach((difference, index) => {
    const pitch = state.reference === "a" ? difference.pitchDeltaCents : -difference.pitchDeltaCents;
    const durationRatio = state.reference === "a" ? difference.durationRatio : 1 / difference.durationRatio;
    const row = document.createElement("button");
    row.type = "button";
    row.className = "divergence-row";
    row.innerHTML = `
      <span class="divergence-rank">${String(index + 1).padStart(2, "0")}</span>
      <span class="divergence-note">${state.reference === "a" ? difference.noteB : difference.noteA}<small>vs ${state.reference === "a" ? difference.noteA : difference.noteB}</small></span>
      <span class="delta-block"><span>pitch</span><b>${signed(pitch, 0, "¢")}</b></span>
      <span class="delta-block"><span>length</span><b>${signed((durationRatio - 1) * 100, 0, "%")}</b></span>
      <span class="severity"><i style="width:${Math.min(100, difference.score * 32)}%"></i></span>`;
    row.addEventListener("click", () => {
      state.selected = { track: takeKey, noteIndex: takeKey === "b" ? difference.bIndex : difference.aIndex };
      const note = state.tracks[takeKey].analysis.notes[state.selected.noteIndex];
      seek(toReferenceTime(model(), takeKey, note.onset));
    });
    list.append(row);
  });
}

function updateControls() {
  const scoreMode = state.operationMode === "score";
  const hasAny = scoreMode ? Boolean(state.tracks.a) : Boolean(state.tracks.a || state.tracks.b);
  const duration = currentDuration();
  elements["play-button"].disabled = !hasAny;
  elements["stop-button"].disabled = !hasAny;
  elements.scrubber.disabled = !hasAny;
  elements["export-button"].disabled = !hasAny;
  elements["play-icon"].textContent = state.playing ? "Ⅱ" : "▶";
  elements["play-button"].classList.toggle("active", state.playing);
  elements["current-time"].textContent = formatTime(state.playhead);
  elements["total-time"].textContent = formatTime(duration);
  elements.scrubber.value = duration ? String(Math.round(state.playhead / duration * 1000)) : "0";
  document.body.dataset.operation = state.operationMode;
  elements["intended-panel"].hidden = !scoreMode;
  const micTrack = document.getElementById("mic-track");
  micTrack.options[1].disabled = scoreMode;
  if (scoreMode) micTrack.value = "a";
  elements["operation-description"].textContent = scoreMode
    ? "One performance measured against notes you explicitly provide."
    : "One performance relative to another; neither is assumed correct.";
  document.querySelectorAll("[data-operation]").forEach((button) => button.classList.toggle("active", button.dataset.operation === state.operationMode));
  elements["kicker-a"].textContent = scoreMode ? "PERFORMANCE INPUT" : "REFERENCE INPUT";
  elements["legend-a"].textContent = scoreMode ? "Performance" : "Track A";
  elements["legend-b"].textContent = scoreMode ? "Intended notes · globally aligned" : "Track B · time-aligned";
  elements["pitch-empty-copy"].textContent = scoreMode ? "Load a performance and intended melody" : "Load one or two recordings to begin analysis";
  elements["reference-controls"].closest(".mode-cluster").hidden = scoreMode;
  document.querySelectorAll("[data-mode]").forEach((button) => {
    const selectedMode = scoreMode ? "a" : state.mode;
    button.classList.toggle("active", button.dataset.mode === selectedMode);
    button.disabled = scoreMode
      ? button.dataset.mode !== "a" || !state.tracks.a
      : button.dataset.mode === "a" ? !state.tracks.a : button.dataset.mode === "b" ? !state.tracks.b : !hasAny;
  });
  document.querySelectorAll("[data-reference]").forEach((button) => {
    button.classList.toggle("active", button.dataset.reference === state.reference);
    button.disabled = scoreMode || !state.tracks[button.dataset.reference];
  });
}

function renderAll() {
  renderTranscription();
  const view = model();
  state.pitchLayout = drawPitch(elements["pitch-canvas"], view);
  drawSpectrogram(elements["spectrogram-canvas"], view);
  state.noteBoxes = drawPianoRoll(elements["piano-canvas"], view);
  const hasVisual = state.operationMode === "score" ? Boolean(state.tracks.a || state.intended) : Boolean(state.tracks.a || state.tracks.b);
  elements["pitch-empty"].hidden = hasVisual;
  const count = state.operationMode === "score"
    ? (state.tracks.a?.analysis.notes.length || 0) + (state.intended?.notes.length || 0)
    : (state.tracks.a?.analysis.notes.length || 0) + (state.tracks.b?.analysis.notes.length || 0);
  elements["note-count"].textContent = `${count} events`;
  renderMetrics();
  renderInspector();
  renderDivergences();
  updateControls();
}

function activeKeys() {
  if (state.operationMode === "score") return state.tracks.a ? ["a"] : [];
  if (state.mode === "dual") return ["a", "b"].filter((key) => state.tracks[key]);
  if (state.tracks[state.mode]) return [state.mode];
  return ["a", "b"].filter((key) => state.tracks[key]).slice(0, 1);
}

function safeMediaTime(track, time) {
  if (!track) return;
  const capped = Math.max(0, Math.min(track.analysis.duration - 0.001, time));
  if (Number.isFinite(capped)) track.audio.currentTime = capped;
}

function applyPlaybackRate(key, referenceTime) {
  const track = state.tracks[key];
  if (!track) return;
  if (state.operationMode === "score" || !state.comparison || key === state.reference) {
    track.audio.playbackRate = 1;
  } else if (state.reference === "a" && key === "b") {
    track.audio.playbackRate = state.comparison.timeMap.slopeAToB(referenceTime);
  } else {
    track.audio.playbackRate = state.comparison.timeMap.slopeBToA(referenceTime);
  }
}

function synchronizeToPlayhead(keys = ["a", "b"]) {
  const view = model();
  for (const key of keys) {
    const track = state.tracks[key];
    if (!track) continue;
    safeMediaTime(track, fromReferenceTime(view, key, state.playhead));
    applyPlaybackRate(key, state.playhead);
  }
}

function pauseAll() {
  for (const key of ["a", "b"]) state.tracks[key]?.audio.pause();
  state.playing = false;
  if (state.animationFrame) cancelAnimationFrame(state.animationFrame);
  state.animationFrame = null;
}

async function togglePlay() {
  if (state.playing) {
    pauseAll();
    renderAll();
    return;
  }
  const keys = activeKeys();
  if (!keys.length) return;
  if (state.playhead >= currentDuration() - 0.02) state.playhead = 0;
  synchronizeToPlayhead(keys);
  try {
    await Promise.all(keys.map((key) => state.tracks[key].audio.play()));
    state.playing = true;
    tick();
  } catch (error) {
    setStatus(`PLAYBACK BLOCKED · ${error.message}`, "error");
  }
  updateControls();
}

function handleMediaEnded() {
  const keys = activeKeys();
  if (keys.every((key) => state.tracks[key].audio.ended || state.tracks[key].audio.paused)) {
    pauseAll();
    state.playhead = currentDuration();
    renderAll();
  }
}

function tick() {
  if (!state.playing) return;
  const keys = activeKeys();
  const effectiveReference = state.operationMode === "score" ? "a" : state.reference;
  const sourceKey = keys.includes(effectiveReference) ? effectiveReference : keys[0];
  const source = state.tracks[sourceKey];
  if (!source) return;
  state.playhead = sourceKey === effectiveReference
    ? source.audio.currentTime
    : toReferenceTime(model(), sourceKey, source.audio.currentTime);
  if (keys.length > 1) {
    for (const key of keys) {
      if (key === sourceKey) continue;
      const track = state.tracks[key];
      const target = fromReferenceTime(model(), key, state.playhead);
      if (Math.abs(track.audio.currentTime - target) > 0.1) safeMediaTime(track, target);
      applyPlaybackRate(key, state.playhead);
    }
  }
  if (state.playhead >= currentDuration() - 0.01) {
    pauseAll();
    state.playhead = currentDuration();
    renderAll();
    return;
  }
  const view = model();
  state.pitchLayout = drawPitch(elements["pitch-canvas"], view);
  drawSpectrogram(elements["spectrogram-canvas"], view);
  state.noteBoxes = drawPianoRoll(elements["piano-canvas"], view);
  updateControls();
  state.animationFrame = requestAnimationFrame(tick);
}

function seek(time) {
  state.playhead = Math.max(0, Math.min(currentDuration(), time));
  synchronizeToPlayhead(activeKeys());
  renderAll();
}

function setMode(mode) {
  if (state.operationMode === "score" && mode !== "a") return;
  if (mode === "a" && !state.tracks.a || mode === "b" && !state.tracks.b) return;
  const wasPlaying = state.playing;
  pauseAll();
  state.mode = mode;
  renderAll();
  if (wasPlaying) togglePlay();
}

function setReference(reference) {
  if (state.operationMode === "score" || !state.tracks[reference] || reference === state.reference) return;
  const wasPlaying = state.playing;
  pauseAll();
  if (state.comparison) {
    state.playhead = state.reference === "a"
      ? state.comparison.timeMap.mapAToB(state.playhead)
      : state.comparison.timeMap.mapBToA(state.playhead);
  }
  state.reference = reference;
  const worst = state.comparison?.rankedDifferences[0];
  if (worst) state.selected = { track: reference === "a" ? "b" : "a", noteIndex: reference === "a" ? worst.bIndex : worst.aIndex };
  renderAll();
  if (wasPlaying) togglePlay();
}

function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.hidden = true;
  document.body.append(link);
  link.click();
  setTimeout(() => {
    link.remove();
    URL.revokeObjectURL(url);
  }, 1000);
}

function serializableScore() {
  if (!state.score) return null;
  return {
    algorithm: state.score.algorithm,
    toleranceCents: state.score.toleranceCents,
    alignment: state.score.alignment,
    timing: { offset: state.score.timing.offset, scale: state.score.timing.scale },
    differences: state.score.differences,
    rankedDifferences: state.score.rankedDifferences,
    metrics: state.score.metrics,
  };
}

function exportAnalysis() {
  const tracks = {};
  for (const key of ["a", "b"]) {
    const track = state.tracks[key];
    if (!track || state.operationMode === "score" && key === "b") continue;
    tracks[key] = {
      file: { name: track.file.name, size: track.file.size, type: track.file.type, lastModified: track.file.lastModified },
      cut: { ...track.trim, sourceDuration: track.source.duration },
      analysis: track.analysis,
    };
  }
  const comparison = state.comparison ? {
    algorithm: state.comparison.algorithm,
    alignment: state.comparison.alignment,
    differences: state.comparison.differences,
    rankedDifferences: state.comparison.rankedDifferences,
    metrics: state.comparison.metrics,
    timeMap: { aAnchors: state.comparison.timeMap.aAnchors, bAnchors: state.comparison.timeMap.bAnchors },
  } : null;
  const payload = {
    product: "WHISTLE.SCOPE",
    exportedAt: new Date().toISOString(),
    algorithm: ALGORITHM_VERSION,
    operationMode: state.operationMode,
    reference: state.operationMode === "recording" ? state.reference : "intended-notes",
    intended: state.operationMode === "score" ? state.intended : null,
    tracks,
    comparison,
    score: serializableScore(),
    caveat: state.operationMode === "score"
      ? "Monophonic machine analysis scored only against the user-supplied intended notes."
      : "Monophonic machine analysis. A selected recording reference is not necessarily musically correct.",
  };
  downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }), `whistle-scope-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
}

function nearestFrame(track, time) {
  if (!track?.analysis.frames.length) return null;
  const frames = track.analysis.frames;
  const hop = track.analysis.hopSize / track.analysis.analysisSampleRate;
  const guess = Math.round((time - track.analysis.frameSize / 2 / track.analysis.analysisSampleRate) / hop);
  for (let radius = 0; radius < 5; radius += 1) {
    for (const index of [guess - radius, guess + radius]) if (frames[index]?.midi != null) return frames[index];
  }
  return null;
}

function pitchPointer(event) {
  if (!state.pitchLayout || !currentDuration()) return;
  const rect = elements["pitch-canvas"].getBoundingClientRect();
  const x = event.clientX - rect.left;
  const bounds = state.pitchLayout.bounds;
  const fraction = Math.max(0, Math.min(1, (x - bounds.left) / (bounds.right - bounds.left)));
  const time = fraction * currentDuration();
  if (event.type === "click") {
    seek(time);
    return;
  }
  const parts = [];
  const trackKeys = state.operationMode === "score" ? ["a"] : ["a", "b"];
  for (const key of trackKeys) {
    const track = state.tracks[key];
    if (!track) continue;
    const frame = nearestFrame(track, fromReferenceTime(model(), key, time));
    if (frame) parts.push(`${state.operationMode === "score" ? "PERF" : key.toUpperCase()} ${frame.note} ${signed(frame.cents, 0, "¢")}`);
  }
  if (state.operationMode === "score" && state.intended) {
    const targetTime = state.score?.timing.performanceToTarget ? state.score.timing.performanceToTarget(time) : time;
    const targetNote = state.intended.notes.find((note) => targetTime >= note.onset && targetTime <= note.end);
    if (targetNote) parts.push(`AIM ${targetNote.note}`);
  }
  if (!parts.length) {
    elements["cursor-readout"].hidden = true;
    return;
  }
  elements["cursor-readout"].hidden = false;
  elements["cursor-readout"].textContent = `${formatTime(time)} · ${parts.join(" · ")}`;
  elements["cursor-readout"].style.left = `${Math.min(rect.width - 230, Math.max(8, x + 12))}px`;
}

function bindFileSlot(key) {
  const slot = document.getElementById(`drop-${key}`);
  const input = document.getElementById(`file-${key}`);
  slot.addEventListener("click", (event) => { if (event.target !== input) input.click(); });
  input.addEventListener("change", () => loadFile(key, input.files[0]));
  for (const eventName of ["dragenter", "dragover"]) {
    slot.addEventListener(eventName, (event) => {
      event.preventDefault();
      slot.classList.add("dragging");
    });
  }
  for (const eventName of ["dragleave", "drop"]) {
    slot.addEventListener(eventName, (event) => {
      event.preventDefault();
      slot.classList.remove("dragging");
    });
  }
  slot.addEventListener("drop", (event) => loadFile(key, event.dataTransfer.files[0]));
}

function setTargetError(message = "") {
  elements["target-error"].hidden = !message;
  elements["target-error"].textContent = message;
}

function setIntended(target) {
  state.intended = target;
  elements["target-status"].textContent = `${target.name.toUpperCase()} · ${target.notes.length} NOTES · ${formatTime(target.duration)}`;
  setTargetError();
  if (state.operationMode !== "score") state.operationMode = "score";
  state.selected = { track: "target", noteIndex: 0 };
  recomputeComparison();
}

function applyManualNotes() {
  try {
    setIntended(parseManualMelody(elements["manual-notes"].value, elements["manual-bpm"].value));
  } catch (error) {
    setTargetError(error.message);
    setStatus(`INTENDED NOTES FAILED · ${error.message}`, "error");
  }
}

async function loadMidiFile(file) {
  if (!file) return;
  try {
    const parsed = parseMidi(await file.arrayBuffer());
    state.midi = { parsed, fileName: file.name };
    const select = elements["midi-track-select"];
    select.replaceChildren();
    for (const track of parsed.tracks.filter((item) => item.notes.length)) {
      const option = document.createElement("option");
      option.value = String(track.index);
      option.textContent = `${track.name} · ${track.notes.length} notes`;
      select.append(option);
    }
    select.disabled = false;
    select.value = String(parsed.recommendedTrackIndex);
    setIntended(targetFromMidiTrack(parsed, parsed.recommendedTrackIndex, file.name));
  } catch (error) {
    setTargetError(error.message);
    setStatus(`MIDI FAILED · ${error.message}`, "error");
  }
}

function setOperation(operation) {
  if (!['score', 'recording'].includes(operation) || operation === state.operationMode) return;
  pauseAll();
  state.operationMode = operation;
  state.playhead = 0;
  if (operation === "score") {
    state.reference = "a";
    state.mode = "a";
    state.selected = state.tracks.a ? { track: "a", noteIndex: 0 } : state.intended ? { track: "target", noteIndex: 0 } : null;
  } else {
    const available = state.tracks.a ? "a" : state.tracks.b ? "b" : "a";
    state.reference = state.tracks[available] ? available : "a";
    state.mode = state.tracks.a && state.tracks.b ? "dual" : available;
    state.selected = state.tracks[available] ? { track: available, noteIndex: 0 } : null;
  }
  recomputeComparison();
}

function readTrimValues(key) {
  const controls = trimControls(key);
  return { start: Number(controls.inNumber.value), end: Number(controls.outNumber.value) };
}

function previewTrim(key, changed) {
  const track = state.tracks[key];
  if (!track) return;
  const controls = trimControls(key);
  const duration = track.source.duration;
  let start = Number(changed === "in-range" ? controls.inRange.value : controls.inNumber.value);
  let end = Number(changed === "out-range" ? controls.outRange.value : controls.outNumber.value);
  start = Math.max(0, Math.min(duration - 0.075, Number.isFinite(start) ? start : 0));
  end = Math.max(0.075, Math.min(duration, Number.isFinite(end) ? end : duration));
  if (changed.startsWith("in") && start > end - 0.075) start = end - 0.075;
  if (changed.startsWith("out") && end < start + 0.075) end = start + 0.075;
  controls.inRange.value = String(start);
  controls.outRange.value = String(end);
  controls.inNumber.value = start.toFixed(2);
  controls.outNumber.value = end.toFixed(2);
  controls.label.textContent = `${formatTime(start)} → ${formatTime(end)}`;
}

async function applyTrim(key) {
  const track = state.tracks[key];
  if (!track) return;
  const { start, end } = readTrimValues(key);
  try {
    await installSegment(key, track.source, start, end);
  } catch (error) {
    console.error(error);
    setStatus(`CUT ${key.toUpperCase()} FAILED · ${error.message}`, "error");
    updateTrackUi(key, null, error.message);
  }
}

async function resetTrim(key) {
  const track = state.tracks[key];
  if (!track) return;
  try {
    await installSegment(key, track.source, 0, track.source.duration);
  } catch (error) {
    console.error(error);
    setStatus(`RESET ${key.toUpperCase()} FAILED · ${error.message}`, "error");
  }
}

function downloadCut(key) {
  const track = state.tracks[key];
  if (!track?.trim.active) return;
  const base = track.file.name.replace(/\.[^.]+$/, "") || `track-${key}`;
  const name = `${base}-cut-${track.trim.start.toFixed(2)}-${track.trim.end.toFixed(2)}.wav`;
  downloadBlob(new Blob([encodeWav(track.samples, track.source.sampleRate)], { type: "audio/wav" }), name);
}

function bindTrim(key) {
  const controls = trimControls(key);
  controls.inRange.addEventListener("input", () => previewTrim(key, "in-range"));
  controls.outRange.addEventListener("input", () => previewTrim(key, "out-range"));
  controls.inNumber.addEventListener("change", () => previewTrim(key, "in-number"));
  controls.outNumber.addEventListener("change", () => previewTrim(key, "out-number"));
  controls.apply.addEventListener("click", () => applyTrim(key));
  controls.reset.addEventListener("click", () => resetTrim(key));
  controls.download.addEventListener("click", () => downloadCut(key));
  updateTrimUi(key);
}

elements["demo-button"].addEventListener("click", loadDemo);
elements["export-button"].addEventListener("click", exportAnalysis);
elements["operation-controls"].addEventListener("click", (event) => event.target.dataset.operation && setOperation(event.target.dataset.operation));
elements["apply-notes-button"].addEventListener("click", applyManualNotes);
elements["midi-file"].addEventListener("change", () => loadMidiFile(elements["midi-file"].files[0]));
elements["midi-track-select"].addEventListener("change", () => {
  if (state.midi) setIntended(targetFromMidiTrack(state.midi.parsed, elements["midi-track-select"].value, state.midi.fileName));
});
elements["play-button"].addEventListener("click", togglePlay);
elements["stop-button"].addEventListener("click", () => { pauseAll(); seek(0); });
elements.scrubber.addEventListener("input", () => seek(Number(elements.scrubber.value) / 1000 * currentDuration()));
elements["mode-controls"].addEventListener("click", (event) => event.target.dataset.mode && setMode(event.target.dataset.mode));
elements["reference-controls"].addEventListener("click", (event) => event.target.dataset.reference && setReference(event.target.dataset.reference));
elements["pitch-canvas"].addEventListener("click", pitchPointer);
elements["pitch-canvas"].addEventListener("pointermove", pitchPointer);
elements["pitch-canvas"].addEventListener("pointerleave", () => { elements["cursor-readout"].hidden = true; });
elements["piano-canvas"].addEventListener("click", (event) => {
  const rect = elements["piano-canvas"].getBoundingClientRect();
  const hit = hitTestNote(state.noteBoxes, event.clientX - rect.left, event.clientY - rect.top);
  if (!hit) return;
  state.selected = { track: hit.track, noteIndex: hit.noteIndex };
  if (hit.track === "target") {
    const note = state.intended.notes[hit.noteIndex];
    seek(state.score?.timing.targetToPerformance ? state.score.timing.targetToPerformance(note.onset) : note.onset);
  } else {
    const note = state.tracks[hit.track].analysis.notes[hit.noteIndex];
    seek(toReferenceTime(model(), hit.track, note.onset));
  }
});

let transcriptInputs = [];
function renderTranscription() {
  const takes = [state.tracks.a, state.operationMode === "recording" ? state.tracks.b : null];
  if (takes.every((take, index) => take === transcriptInputs[index])) return;
  transcriptInputs = takes;
  const panel = document.getElementById("transcribed-notes");
  panel.replaceChildren();
  for (const take of takes.filter(Boolean)) {
    const notes = take.analysis.notes;
    const title = document.createElement("p");
    title.textContent = "Track " + take.key.toUpperCase() + " · " + (notes.slice(0, 32).map(note => note.note).join("  ") || "No distinct notes detected") + (notes.length > 32 ? " …" : "");
    panel.append(title);
    if (!notes.length) continue;
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = "Show " + notes.length + " notes with timing";
    const events = document.createElement("ol");
    for (const note of notes) {
      const event = document.createElement("li");
      event.textContent = note.note + " · " + note.onset.toFixed(2) + " s · held " + note.duration.toFixed(2) + " s";
      events.append(event);
    }
    details.append(summary, events);
    panel.append(details);
  }
  if (!panel.childElementCount) panel.textContent = "Record or load a take to see its notes.";
}

bindFileSlot("a");
bindFileSlot("b");
bindTrim("a");
bindTrim("b");
bindRecorder({
  pause() { pauseAll(); renderAll(); },
  loadFile,
  ensureAudioContext,
});

const resizeObserver = new ResizeObserver(() => renderAll());
for (const canvas of [elements["pitch-canvas"], elements["spectrogram-canvas"], elements["piano-canvas"]]) resizeObserver.observe(canvas);

window.__WHISTLE_SCOPE__ = {
  state,
  loadDemo,
  setOperation,
  applyManualNotes,
  applyTrim,
  resetTrim,
  snapshot: () => ({
    status: elements["engine-status"].textContent,
    operationMode: state.operationMode,
    reference: state.reference,
    monitor: state.mode,
    target: state.intended ? { name: state.intended.name, notes: state.intended.notes.length, duration: state.intended.duration } : null,
    tracks: Object.fromEntries(["a", "b"].filter((key) => state.tracks[key]).map((key) => [key, {
      metrics: state.tracks[key].analysis.metrics,
      trim: state.tracks[key].trim,
    }])),
    comparison: state.comparison?.metrics || null,
    score: state.score?.metrics || null,
  }),
};

renderAll();
