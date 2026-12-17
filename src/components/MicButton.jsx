// Tap to record, tap to stop: the recording goes to the server's transcribe endpoint as the raw body and the words come back.
// The recording itself is not kept anywhere. When the server has voice notes switched off (404), or the browser cannot record,
// the button hides itself instead of showing an error.
import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { toast } from './ui.jsx';

const MAX_SECONDS = 110; // the server takes up to 4 MB; under two minutes stays well inside that
const MAX_BYTES = 4 * 1024 * 1024;

const canRecord = () => typeof window !== 'undefined' && !!window.MediaRecorder && !!navigator.mediaDevices?.getUserMedia;

// endpoint: '/v1/tech/voice-notes/transcribe' (technician) or '/v1/voice-notes/transcribe' (office).
export function MicButton({ endpoint, onText, language = 'auto', label = 'Speak', className = 'btn btn--outline btn--small', disabled = false }) {
  const [state, setState] = useState('idle'); // idle | listening | sending
  const [seconds, setSeconds] = useState(0);
  const [hidden, setHidden] = useState(() => !canRecord());
  const recorder = useRef(null);
  const chunks = useRef([]);
  const timer = useRef(null);
  const mounted = useRef(true);

  const stopTracks = () => recorder.current?.stream?.getTracks?.().forEach((t) => t.stop());

  useEffect(() => () => {
    mounted.current = false;
    clearInterval(timer.current);
    try { if (recorder.current?.state === 'recording') recorder.current.stop(); } catch { /* already stopped */ }
    stopTracks();
  }, []);

  const send = async (blob) => {
    if (!blob.size) { toast("Didn't catch that, try again.", 'warn'); setState('idle'); return; }
    if (blob.size > MAX_BYTES) { toast('That recording is too long. Keep it under a minute or two.', 'bad'); setState('idle'); return; }
    setState('sending');
    try {
      const out = await api(endpoint, { method: 'POST', params: { language }, body: blob });
      if (!mounted.current) return;
      if (out?.heard_nothing || !out?.text?.trim()) toast("Didn't catch that, try again.", 'warn');
      else onText(out.text.trim(), out);
    } catch (error) {
      if (!mounted.current) return;
      if (error.status === 404 && /^not found\.?$/i.test(String(error.message || '').trim())) setHidden(true);
      else toast(error.message, 'bad');
    } finally {
      if (mounted.current) setState('idle');
    }
  };

  const start = async () => {
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      toast('Allow the microphone for this site to speak instead of typing.', 'bad');
      return;
    }
    const rec = new MediaRecorder(stream);
    chunks.current = [];
    rec.ondataavailable = (e) => { if (e.data?.size) chunks.current.push(e.data); };
    rec.onstop = () => {
      clearInterval(timer.current);
      stream.getTracks().forEach((t) => t.stop());
      const type = rec.mimeType || chunks.current[0]?.type || 'audio/webm';
      send(new Blob(chunks.current, { type: type.split(';')[0] }));
    };
    recorder.current = rec;
    rec.start();
    setSeconds(0);
    setState('listening');
    timer.current = setInterval(() => {
      setSeconds((s) => {
        if (s + 1 >= MAX_SECONDS && rec.state === 'recording') rec.stop();
        return s + 1;
      });
    }, 1000);
  };

  const stop = () => { if (recorder.current?.state === 'recording') recorder.current.stop(); };

  if (hidden) return null;
  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  return (
    <button
      type="button"
      className={`${className}${state === 'listening' ? ' mic-btn--listening' : ''}`}
      disabled={disabled || state === 'sending'}
      onClick={state === 'listening' ? stop : start}
      aria-pressed={state === 'listening'}
      title={state === 'listening' ? 'Tap to stop' : 'Tap and speak'}
    >
      {state === 'listening' ? `● Listening… ${clock} (tap to stop)` : state === 'sending' ? 'Writing it down…' : `🎤 ${label}`}
    </button>
  );
}
