// Recording from the microphone for both voice buttons (components/MicButton.jsx and MicButton in ui.jsx): tap to
// start, tap to stop, stopped by itself after maxSeconds. The finished recording goes to onRecorded(blob) while state
// is 'sending'; an empty or too-big recording, a refused microphone or a browser that cannot record goes to
// onProblem(message, tone) instead. The microphone is always released: on stop, on unmount, and when recording
// cannot start.
import { useEffect, useRef, useState } from 'react';

export const MAX_RECORDING_BYTES = 4 * 1024 * 1024; // what the transcribe endpoints accept
const MIME_CANDIDATES = ['audio/webm', 'audio/mp4', 'audio/ogg'];

export const canRecord = () => typeof window !== 'undefined' && !!window.MediaRecorder && !!navigator.mediaDevices?.getUserMedia;

export function useRecorder({ maxSeconds, onRecorded, onProblem }) {
  const [state, setState] = useState('idle'); // idle | recording | sending
  const [seconds, setSeconds] = useState(0);
  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);
  const mountedRef = useRef(true);
  const startingRef = useRef(false); // a second tap while the browser asks for the microphone does nothing
  const handlers = useRef({ onRecorded, onProblem });
  handlers.current = { onRecorded, onProblem };

  const stopTimer = () => { clearInterval(timerRef.current); timerRef.current = null; };
  const releaseStream = () => { streamRef.current?.getTracks().forEach((t) => t.stop()); streamRef.current = null; };

  // Works only through refs, never through `state`: the auto-stop timer is set up while state still reads 'idle'.
  const stop = () => {
    stopTimer();
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop(); // onstop releases the mic and sends
    else releaseStream();
  };

  const deliver = async (blob) => {
    const { onRecorded: send, onProblem: problem } = handlers.current;
    if (!blob.size) { problem("Didn't catch that, try again.", 'warn'); setState('idle'); return; }
    if (blob.size > MAX_RECORDING_BYTES) { problem('That recording is too long. Keep it under a minute or two.', 'bad'); setState('idle'); return; }
    setState('sending');
    try {
      await send(blob);
    } finally {
      if (mountedRef.current) setState('idle');
    }
  };

  const start = async () => {
    if (startingRef.current || recorderRef.current?.state === 'recording') return;
    let stream;
    startingRef.current = true;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      handlers.current.onProblem('Allow the microphone for this site to speak instead of typing.', 'bad');
      return;
    } finally {
      startingRef.current = false;
    }
    streamRef.current = stream;
    if (!mountedRef.current) { releaseStream(); return; }
    let recorder;
    try {
      const mime = MIME_CANDIDATES.find((t) => window.MediaRecorder.isTypeSupported?.(t)) || '';
      recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    } catch {
      releaseStream(); // never leave the microphone on when the recorder could not be made
      handlers.current.onProblem('This browser cannot record here. Type instead.', 'bad');
      return;
    }
    chunksRef.current = [];
    recorder.ondataavailable = (e) => { if (e.data?.size) chunksRef.current.push(e.data); };
    recorder.onstop = () => {
      stopTimer();
      releaseStream();
      if (!mountedRef.current) return;
      const type = (recorder.mimeType || chunksRef.current[0]?.type || 'audio/webm').split(';')[0];
      deliver(new Blob(chunksRef.current, { type }));
    };
    recorderRef.current = recorder;
    recorder.start();
    setSeconds(0);
    setState('recording');
    let elapsed = 0;
    timerRef.current = setInterval(() => {
      elapsed += 1;
      setSeconds(elapsed);
      if (elapsed >= maxSeconds) stop();
    }, 1000);
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopTimer();
      try { if (recorderRef.current?.state === 'recording') recorderRef.current.stop(); } catch { /* already stopped */ }
      releaseStream();
    };
  }, []);

  return { state, seconds, start, stop };
}
