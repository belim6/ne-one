export function bindRecorder({ pause, loadFile, ensureAudioContext }) {
  const start = document.getElementById("mic-start");
  const stop = document.getElementById("mic-stop");
  const track = document.getElementById("mic-track");
  const status = document.getElementById("mic-status");
  const controls = document.querySelectorAll(".deck-toolbar, .operation-bar, .intended-panel, .track-grid, .trim-grid, .transport");
  let session;

  function lock(active) {
    start.disabled = active;
    track.disabled = active;
    for (const control of controls) control.inert = active;
    stop.hidden = !active;
  }

  function release(current) {
    clearInterval(current.timer);
    current.stream?.getTracks().forEach(input => input.stop());
  }

  function finish(current, message) {
    release(current);
    if (current !== session) return;
    session = null;
    lock(false);
    status.textContent = message;
  }

  function stopCapture() {
    if (!session) return;
    const { recorder } = session;
    if (!recorder) return finish(session, "Recording cancelled.");
    if (recorder.state === "recording") {
      recorder.stop();
      release(session);
      stop.disabled = true;
      status.textContent = "Transcribing your take…";
    }
  }

  start.addEventListener("click", async () => {
    if (session) return;
    if (document.querySelector('.track-slot[aria-busy="true"]')) {
      status.textContent = "Wait for the current take to finish loading, then record.";
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      status.textContent = "Open the localhost app in a browser with microphone recording support.";
      return;
    }
    const current = { key: track.value };
    session = current;
    pause();
    lock(true);
    stop.disabled = false;
    stop.textContent = "Cancel";
    status.textContent = "Waiting for microphone access…";
    try {
      ensureAudioContext();
      current.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      if (session !== current) return release(current);
      const recorder = new MediaRecorder(current.stream);
      current.recorder = recorder;
      const chunks = [];
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => finish(current, "Microphone recording failed. Try again or load a file.");
      recorder.onstop = async () => {
        release(current);
        if (session !== current) return;
        stop.disabled = true;
        status.textContent = "Transcribing your take…";
        try {
          const type = recorder.mimeType || chunks[0]?.type || "audio/webm";
          const extension = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
          const file = new File(chunks, "Microphone-" + current.key.toUpperCase() + "." + extension, { type });
          const loaded = await loadFile(current.key, file);
          finish(current, loaded ? "Take ready. See Melody transcription below." : "Couldn’t analyze this take. Try a longer, clearer phrase.");
        } catch {
          finish(current, "Couldn’t read this recording. Please try again.");
        }
      };
      recorder.start(1000);
      const started = Date.now();
      stop.textContent = "■ Stop recording";
      function tick() {
        const seconds = Math.floor((Date.now() - started) / 1000);
        status.textContent = "Recording track " + current.key.toUpperCase() + " · " + Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
        if (seconds >= 1199) stopCapture();
      }
      tick();
      current.timer = setInterval(tick, 500);
    } catch (error) {
      finish(current, error.name === "NotAllowedError" ? "Microphone access was denied. Allow it in your browser and try again." : "Microphone unavailable. Check your input device and try again.");
    }
  });
  stop.addEventListener("click", stopCapture);
  window.addEventListener("pagehide", () => {
    if (session) finish(session, "Recording ended.");
  });
}
