// Tap to record, tap to stop: the recording goes to the server's transcribe endpoint as the raw body and the words come back.
// The recording itself is not kept anywhere. When the server has voice notes switched off (404), or the browser cannot record,
// the button hides itself instead of showing an error.
import { useState } from 'react';
import { api } from '../lib/api.js';
import { toast } from './ui.jsx';
import { canRecord, useRecorder } from './useRecorder.js';

const MAX_SECONDS = 110; // the server takes up to 4 MB; under two minutes stays well inside that

// endpoint: '/v1/tech/voice-notes/transcribe' (technician) or '/v1/voice-notes/transcribe' (office).
export function MicButton({ endpoint, onText, language = 'auto', label = 'Speak', className = 'btn btn--outline btn--small', disabled = false }) {
  const [hidden, setHidden] = useState(() => !canRecord());

  const transcribe = async (blob) => {
    try {
      const out = await api(endpoint, { method: 'POST', params: { language }, body: blob });
      if (out?.heard_nothing || !out?.text?.trim()) toast("Didn't catch that, try again.", 'warn');
      else onText(out.text.trim(), out);
    } catch (error) {
      if (error.status === 404 && /^not found\.?$/i.test(String(error.message || '').trim())) setHidden(true);
      else toast(error.message, 'bad');
    }
  };
  const { state, seconds, start, stop } = useRecorder({ maxSeconds: MAX_SECONDS, onRecorded: transcribe, onProblem: toast });

  if (hidden) return null;
  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  return (
    <button
      type="button"
      className={`${className}${state === 'recording' ? ' mic-btn--listening' : ''}`}
      disabled={disabled || state === 'sending'}
      onClick={state === 'recording' ? stop : start}
      aria-pressed={state === 'recording'}
      title={state === 'recording' ? 'Tap to stop' : 'Tap and speak'}
    >
      {state === 'recording' ? `● Listening… ${clock} (tap to stop)` : state === 'sending' ? 'Writing it down…' : `🎤 ${label}`}
    </button>
  );
}
