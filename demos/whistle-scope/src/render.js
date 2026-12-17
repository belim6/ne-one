import { clamp, midiToNoteName } from "./analysis.js";

const COLORS = {
  grid: "#1b2425",
  gridStrong: "#2a3536",
  text: "#687675",
  a: "#58e5f2",
  b: "#ff5a9f",
  cursor: "#b6ff4d",
  selected: "#ffbd4a",
  intended: "#ff5a9f",
};

function prepareCanvas(canvas) {
  const ratio = Math.max(1, window.devicePixelRatio || 1);
  const width = Math.max(1, canvas.clientWidth);
  const height = Math.max(1, canvas.clientHeight);
  const targetWidth = Math.round(width * ratio);
  const targetHeight = Math.round(height * ratio);
  if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
    canvas.width = targetWidth;
    canvas.height = targetHeight;
  }
  const context = canvas.getContext("2d");
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, width, height);
  return { context, width, height };
}

function referenceDuration(model) {
  if (model.operationMode === "score") return model.tracks.a?.analysis?.duration || model.intended?.duration || 1;
  return model.tracks[model.reference]?.analysis?.duration || model.tracks.a?.analysis?.duration || model.tracks.b?.analysis?.duration || 1;
}

export function toReferenceTime(model, track, time) {
  if (!model.comparison || track === model.reference) return time;
  if (model.reference === "a" && track === "b") return model.comparison.timeMap.mapBToA(time);
  if (model.reference === "b" && track === "a") return model.comparison.timeMap.mapAToB(time);
  return time;
}

export function fromReferenceTime(model, track, time) {
  if (!model.comparison || track === model.reference) return time;
  if (model.reference === "a" && track === "b") return model.comparison.timeMap.mapAToB(time);
  if (model.reference === "b" && track === "a") return model.comparison.timeMap.mapBToA(time);
  return time;
}

function visibleMidiRange(model) {
  let minimum = Infinity;
  let maximum = -Infinity;
  for (const track of [model.tracks.a, model.tracks.b]) {
    if (model.operationMode === "score" && track === model.tracks.b) continue;
    if (!track?.analysis) continue;
    for (const frame of track.analysis.frames) {
      if (frame.midi == null) continue;
      minimum = Math.min(minimum, frame.midi);
      maximum = Math.max(maximum, frame.midi);
    }
  }
  if (model.operationMode === "score") {
    for (const note of model.intended?.notes || []) {
      minimum = Math.min(minimum, note.midi);
      maximum = Math.max(maximum, note.midi);
    }
  }
  if (!Number.isFinite(minimum)) return [60, 84];
  return [Math.floor(minimum) - 1, Math.ceil(maximum) + 1];
}

function drawWaveform(context, track, trackKey, model, bounds, duration, color, lane) {
  if (!track?.samples?.length || !track.analysis) return;
  const { left, right, bottom, top } = bounds;
  const width = right - left;
  const laneHeight = (bottom - top) * 0.13;
  const baseline = bottom - 7 - lane * (laneHeight + 4);
  context.beginPath();
  for (let pixel = 0; pixel < width; pixel += 2) {
    const referenceTime = pixel / width * duration;
    const trackTime = fromReferenceTime(model, trackKey, referenceTime);
    const center = Math.floor(trackTime / track.analysis.duration * track.samples.length);
    const radius = Math.max(1, Math.floor(track.samples.length / width));
    let peak = 0;
    for (let index = Math.max(0, center - radius); index < Math.min(track.samples.length, center + radius); index += 1) {
      peak = Math.max(peak, Math.abs(track.samples[index]));
    }
    const x = left + pixel;
    const y = baseline - peak * laneHeight;
    if (pixel === 0) context.moveTo(x, y); else context.lineTo(x, y);
  }
  context.strokeStyle = color;
  context.globalAlpha = 0.15;
  context.lineWidth = 1;
  context.stroke();
  context.globalAlpha = 1;
}

function drawPitchLine(context, track, trackKey, model, bounds, duration, midiMin, midiMax, color) {
  if (!track?.analysis) return;
  const { left, right, top, bottom } = bounds;
  let drawing = false;
  context.beginPath();
  for (const frame of track.analysis.frames) {
    if (frame.midi == null) {
      drawing = false;
      continue;
    }
    const time = toReferenceTime(model, trackKey, frame.time);
    if (time < 0 || time > duration) continue;
    const x = left + time / duration * (right - left);
    const y = bottom - (frame.midi - midiMin) / (midiMax - midiMin) * (bottom - top);
    if (!drawing) context.moveTo(x, y); else context.lineTo(x, y);
    drawing = true;
  }
  context.strokeStyle = color;
  context.lineWidth = 1.6;
  context.shadowColor = color;
  context.shadowBlur = 5;
  context.stroke();
  context.shadowBlur = 0;
}

function intendedTime(model, time) {
  return model.score?.timing?.targetToPerformance ? model.score.timing.targetToPerformance(time) : time;
}

function drawIntendedPitch(context, model, bounds, duration, midiMin, midiMax) {
  if (model.operationMode !== "score" || !model.intended?.notes?.length) return;
  const { left, right, top, bottom } = bounds;
  context.beginPath();
  for (const note of model.intended.notes) {
    const onset = intendedTime(model, note.onset);
    const end = intendedTime(model, note.end);
    const x0 = left + onset / duration * (right - left);
    const x1 = left + end / duration * (right - left);
    const y = bottom - (note.midi - midiMin) / (midiMax - midiMin) * (bottom - top);
    context.moveTo(x0, y);
    context.lineTo(x1, y);
  }
  context.strokeStyle = COLORS.intended;
  context.lineWidth = 2;
  context.setLineDash([7, 4]);
  context.shadowColor = COLORS.intended;
  context.shadowBlur = 4;
  context.stroke();
  context.setLineDash([]);
  context.shadowBlur = 0;
}

export function drawPitch(canvas, model) {
  const { context, width, height } = prepareCanvas(canvas);
  const bounds = { left: 55, right: width - 14, top: 16, bottom: height - 28 };
  const duration = referenceDuration(model);
  const [midiMin, midiMax] = visibleMidiRange(model);
  context.fillStyle = "#070b0c";
  context.fillRect(0, 0, width, height);

  context.font = "8px SFMono-Regular, monospace";
  context.textBaseline = "middle";
  for (let midi = midiMin; midi <= midiMax; midi += 1) {
    const y = bounds.bottom - (midi - midiMin) / (midiMax - midiMin) * (bounds.bottom - bounds.top);
    context.beginPath();
    context.moveTo(bounds.left, y);
    context.lineTo(bounds.right, y);
    context.strokeStyle = midi % 12 === 0 ? COLORS.gridStrong : COLORS.grid;
    context.stroke();
    context.fillStyle = COLORS.text;
    context.fillText(midiToNoteName(midi), 10, y);
  }
  const timeSteps = Math.max(4, Math.min(12, Math.round(duration / 1.2)));
  for (let index = 0; index <= timeSteps; index += 1) {
    const x = bounds.left + index / timeSteps * (bounds.right - bounds.left);
    context.beginPath(); context.moveTo(x, bounds.top); context.lineTo(x, bounds.bottom);
    context.strokeStyle = COLORS.grid; context.stroke();
    context.fillStyle = COLORS.text;
    context.textAlign = index === 0 ? "left" : index === timeSteps ? "right" : "center";
    context.fillText(`${(index / timeSteps * duration).toFixed(1)}s`, x, height - 11);
  }
  context.textAlign = "left";
  drawWaveform(context, model.tracks.a, "a", model, bounds, duration, COLORS.a, 1);
  if (model.operationMode !== "score") drawWaveform(context, model.tracks.b, "b", model, bounds, duration, COLORS.b, 0);
  drawPitchLine(context, model.tracks.a, "a", model, bounds, duration, midiMin, midiMax, COLORS.a);
  if (model.operationMode !== "score") drawPitchLine(context, model.tracks.b, "b", model, bounds, duration, midiMin, midiMax, COLORS.b);
  drawIntendedPitch(context, model, bounds, duration, midiMin, midiMax);

  if (model.selected?.track && model.selected.noteIndex != null) {
    const note = model.tracks[model.selected.track]?.analysis?.notes[model.selected.noteIndex];
    if (note) {
      const onset = toReferenceTime(model, model.selected.track, note.onset);
      const end = toReferenceTime(model, model.selected.track, note.end);
      const x0 = bounds.left + onset / duration * (bounds.right - bounds.left);
      const x1 = bounds.left + end / duration * (bounds.right - bounds.left);
      context.fillStyle = "rgba(255,189,74,.08)";
      context.fillRect(x0, bounds.top, Math.max(2, x1 - x0), bounds.bottom - bounds.top);
      context.strokeStyle = COLORS.selected;
      context.strokeRect(x0, bounds.top, Math.max(2, x1 - x0), bounds.bottom - bounds.top);
    }
  }

  const cursorX = bounds.left + clamp(model.playhead / duration, 0, 1) * (bounds.right - bounds.left);
  context.beginPath(); context.moveTo(cursorX, bounds.top); context.lineTo(cursorX, bounds.bottom);
  context.strokeStyle = COLORS.cursor; context.lineWidth = 1; context.stroke();
  context.fillStyle = COLORS.cursor; context.fillRect(cursorX - 2, bounds.top, 4, 4);
  return { bounds, duration, midiMin, midiMax };
}

function spectrogramColor(value) {
  const t = clamp(value, 0, 1);
  const stops = [
    [5, 9, 10],
    [13, 35, 39],
    [19, 89, 96],
    [50, 184, 191],
    [182, 255, 77],
    [255, 224, 142],
  ];
  const position = t * (stops.length - 1);
  const low = Math.floor(position);
  const high = Math.min(stops.length - 1, low + 1);
  const mix = position - low;
  return stops[low].map((component, index) => Math.round(component * (1 - mix) + stops[high][index] * mix));
}

function paintSpectrogram(context, spectrogram, x, y, width, height) {
  if (!spectrogram) {
    context.fillStyle = "#111718";
    context.fillRect(x, y, width, height);
    return;
  }
  const offscreen = document.createElement("canvas");
  offscreen.width = spectrogram.columns;
  offscreen.height = spectrogram.bins;
  const offscreenContext = offscreen.getContext("2d");
  const image = offscreenContext.createImageData(offscreen.width, offscreen.height);
  const floor = spectrogram.maxDb - 72;
  for (let column = 0; column < spectrogram.columns; column += 1) {
    for (let bin = 0; bin < spectrogram.bins; bin += 1) {
      const db = spectrogram.values[column * spectrogram.bins + bin];
      const intensity = clamp((db - floor) / 72, 0, 1) ** 1.15;
      const [red, green, blue] = spectrogramColor(intensity);
      const row = spectrogram.bins - 1 - bin;
      const pixel = (row * spectrogram.columns + column) * 4;
      image.data[pixel] = red;
      image.data[pixel + 1] = green;
      image.data[pixel + 2] = blue;
      image.data[pixel + 3] = 255;
    }
  }
  offscreenContext.putImageData(image, 0, 0);
  context.imageSmoothingEnabled = true;
  context.drawImage(offscreen, x, y, width, height);
}

export function drawSpectrogram(canvas, model) {
  const { context, width, height } = prepareCanvas(canvas);
  context.fillStyle = "#070b0c";
  context.fillRect(0, 0, width, height);
  const trackKeys = model.operationMode === "score" ? ["a"] : ["a", "b"];
  const tracks = trackKeys.filter((key) => model.tracks[key]?.spectrogram);
  const rows = Math.max(1, tracks.length);
  const left = 31;
  const right = width - 8;
  tracks.forEach((key, index) => {
    const y = index / rows * height;
    const rowHeight = height / rows;
    paintSpectrogram(context, model.tracks[key].spectrogram, left, y, right - left, rowHeight - 1);
    context.fillStyle = key === "a" ? COLORS.a : COLORS.b;
    context.font = "700 9px SFMono-Regular, monospace";
    context.fillText(key.toUpperCase(), 11, y + 15);
    const trackTime = fromReferenceTime(model, key, model.playhead);
    const duration = model.tracks[key].analysis.duration;
    const cursorX = left + clamp(trackTime / duration, 0, 1) * (right - left);
    context.beginPath(); context.moveTo(cursorX, y); context.lineTo(cursorX, y + rowHeight);
    context.strokeStyle = COLORS.cursor; context.stroke();
  });
  if (!tracks.length) {
    context.fillStyle = COLORS.text;
    context.font = "9px SFMono-Regular, monospace";
    context.textAlign = "center";
    context.fillText("SPECTRAL ENERGY WILL APPEAR HERE", width / 2, height / 2);
  }
}

export function drawPianoRoll(canvas, model) {
  const { context, width, height } = prepareCanvas(canvas);
  context.fillStyle = "#070b0c";
  context.fillRect(0, 0, width, height);
  const duration = referenceDuration(model);
  const [midiMin, midiMax] = visibleMidiRange(model);
  const bounds = { left: 42, right: width - 9, top: 9, bottom: height - 20 };
  const noteHeight = (bounds.bottom - bounds.top) / Math.max(1, midiMax - midiMin + 1);
  const boxes = [];
  for (let midi = midiMin; midi <= midiMax; midi += 1) {
    const y = bounds.bottom - (midi - midiMin + 1) * noteHeight;
    context.fillStyle = midi % 12 === 0 ? "rgba(255,255,255,.025)" : "transparent";
    context.fillRect(bounds.left, y, bounds.right - bounds.left, noteHeight);
    context.strokeStyle = COLORS.grid;
    context.beginPath(); context.moveTo(bounds.left, y); context.lineTo(bounds.right, y); context.stroke();
    if ((midi - midiMin) % 2 === 0) {
      context.fillStyle = COLORS.text;
      context.font = "7px SFMono-Regular, monospace";
      context.fillText(midiToNoteName(midi), 7, y + noteHeight * 0.7);
    }
  }
  const trackKeys = model.operationMode === "score" ? ["a"] : ["a", "b"];
  for (const key of trackKeys) {
    const track = model.tracks[key];
    if (!track?.analysis) continue;
    track.analysis.notes.forEach((note, noteIndex) => {
      const onset = toReferenceTime(model, key, note.onset);
      const end = toReferenceTime(model, key, note.end);
      const x = bounds.left + onset / duration * (bounds.right - bounds.left);
      const blockWidth = Math.max(3, (end - onset) / duration * (bounds.right - bounds.left));
      const row = Math.round(note.midi) - midiMin;
      const yBase = bounds.bottom - (row + 1) * noteHeight;
      const half = Math.max(3, noteHeight * 0.43);
      const y = key === "a" ? yBase + 1 : yBase + noteHeight - half - 1;
      const selected = model.selected?.track === key && model.selected.noteIndex === noteIndex;
      context.fillStyle = selected ? COLORS.selected : key === "a" ? COLORS.a : COLORS.b;
      context.globalAlpha = selected ? 1 : 0.74;
      context.fillRect(x, y, blockWidth, half);
      context.globalAlpha = 1;
      if (selected) {
        context.strokeStyle = "#fff1c5";
        context.strokeRect(x - 1, y - 1, blockWidth + 2, half + 2);
      }
      boxes.push({ x, y, width: blockWidth, height: half, track: key, noteIndex });
    });
  }
  if (model.operationMode === "score" && model.intended?.notes?.length) {
    model.intended.notes.forEach((note, noteIndex) => {
      const onset = intendedTime(model, note.onset);
      const end = intendedTime(model, note.end);
      const x = bounds.left + onset / duration * (bounds.right - bounds.left);
      const blockWidth = Math.max(3, (end - onset) / duration * (bounds.right - bounds.left));
      const row = Math.round(note.midi) - midiMin;
      const yBase = bounds.bottom - (row + 1) * noteHeight;
      const half = Math.max(3, noteHeight * 0.43);
      const y = yBase + noteHeight - half - 1;
      const selected = model.selected?.track === "target" && model.selected.noteIndex === noteIndex;
      context.fillStyle = selected ? COLORS.selected : COLORS.intended;
      context.globalAlpha = selected ? 1 : 0.72;
      context.fillRect(x, y, blockWidth, half);
      context.globalAlpha = 1;
      if (selected) {
        context.strokeStyle = "#fff1c5";
        context.strokeRect(x - 1, y - 1, blockWidth + 2, half + 2);
      }
      boxes.push({ x, y, width: blockWidth, height: half, track: "target", noteIndex });
    });
  }
  const cursorX = bounds.left + clamp(model.playhead / duration, 0, 1) * (bounds.right - bounds.left);
  context.beginPath(); context.moveTo(cursorX, bounds.top); context.lineTo(cursorX, bounds.bottom);
  context.strokeStyle = COLORS.cursor; context.stroke();
  return boxes;
}

export function hitTestNote(boxes, x, y) {
  return boxes.find((box) => x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height) || null;
}
