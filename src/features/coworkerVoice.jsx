// Shared live-voice session for the AI coworker (technician and office consoles): same LiveKit
// wiring as pages/call.jsx (connect, publish the mic, play the agent's audio track, read
// `lk.agent.state`), but the agent here talks over a JSON event stream on its own topic instead of
// the plain-text `lk.transcription` topic, per the backend's voice-to-voice contract:
//   ready  { thread_id }                                    -> session is live, greeting plays
//   heard  { text }                                          -> what the person said
//   answer { text, thread_id, confirmation?, call? }         -> the coworker's reply
//   ended  { reason: 'silence' | 'time limit' | 'left' }     -> the backend closed the session
// One session per person: starting again replaces the old one. A 404 on usage (or on start) means
// the voice switch is off for this account - Talk and the minutes line hide quietly, no error toast.
import { useEffect, useRef, useState } from 'react';
import { Room, RoomEvent, Track } from 'livekit-client';
import { api } from '../lib/api.js';
import { Badge, Button, Dialog, Note } from '../components/index.js';

const AGENT_STATE_ATTR = 'lk.agent.state';
const STATE_LABEL = { connecting: 'Connecting…', initializing: 'Starting…', listening: 'Listening — talk anytime', thinking: 'Thinking…', speaking: 'Speaking', ended: 'Call ended' };
const STATE_TONE = { connecting: 'neutral', initializing: 'neutral', listening: 'good', thinking: 'info', speaking: 'info', ended: 'neutral' };
const ENDED_TEXT = { silence: 'No speech for a while.', 'time limit': 'Time limit reached.', left: 'Call ended.' };

let bubbleCounter = 0;

function formatMinutes(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Number.isInteger(n) ? String(n) : String(n);
}

// GET usage and session start both return allowance(): used_minutes, remaining_minutes, included_minutes.
// included_minutes is null when the plan has no monthly cap.
function voiceMinutesLine(usage) {
  if (!usage || usage.used_minutes == null) return '';
  const used = formatMinutes(usage.used_minutes);
  if (used == null) return '';
  let line;
  if (usage.included_minutes == null) {
    line = `Voice minutes used: ${used}. No monthly limit.`;
  } else {
    const included = formatMinutes(usage.included_minutes);
    const left = usage.remaining_minutes != null ? ` · ${formatMinutes(usage.remaining_minutes)} left` : '';
    line = `Voice minutes used: ${used} of ${included}${left}.`;
  }
  if (usage.allowed === false && usage.message) line = `${line} ${usage.message}`;
  return line;
}

function dialogMinutesLine(usage) {
  if (!usage) return '';
  if (usage.remaining_minutes != null) return `${formatMinutes(usage.remaining_minutes)} min left this month`;
  if (usage.included_minutes == null) return 'No monthly limit';
  return '';
}

function CoworkerVoiceDialog({ startPath, stopPath, threadId, onThreadId, renderConfirmation, renderCall, onClose, onUnavailable }) {
  const [phase, setPhase] = useState('connecting');
  const [bubbles, setBubbles] = useState([]);
  const [usage, setUsage] = useState(null);
  const [error, setError] = useState('');
  const roomRef = useRef(null);
  const stoppedRef = useRef(false);

  const addBubble = (role, text, extra) => {
    bubbleCounter += 1;
    setBubbles((prev) => [...prev, { id: bubbleCounter, role, text, ...extra }]);
  };

  // Idempotent: safe to call from the End button, from an 'ended' event, and from unmount cleanup.
  const stop = (deleteSession) => {
    if (stoppedRef.current) return;
    stoppedRef.current = true;
    const room = roomRef.current;
    roomRef.current = null;
    if (room) room.disconnect().catch(() => {});
    document.querySelectorAll('audio[data-coworker-voice-audio]').forEach((node) => node.remove());
    if (deleteSession) api(stopPath, { method: 'DELETE' }).catch(() => {});
  };

  const handleEvent = (event) => {
    if (!event || typeof event !== 'object') return;
    if (event.type === 'ready') {
      setPhase('listening');
      if (event.thread_id) onThreadId?.(event.thread_id);
    } else if (event.type === 'heard') {
      addBubble('user', event.text || '');
    } else if (event.type === 'answer') {
      addBubble('assistant', event.text || '', { confirmation: event.confirmation, call: event.call });
      if (event.thread_id) onThreadId?.(event.thread_id);
    } else if (event.type === 'ended') {
      setPhase('ended');
      addBubble('ended', ENDED_TEXT[event.reason] || 'Call ended.');
      stop(false); // the backend already closed this session; no need to ask it to close again
    }
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let data;
      try {
        data = await api(startPath, { method: 'POST', body: { thread_id: threadId || undefined } });
      } catch (err) {
        if (cancelled) return;
        if (err.status === 404) onUnavailable();
        else setError(err.message);
        return;
      }
      // Closed while the start was still on its way: the DELETE sent on close may have reached the server before the session
      // existed, which would leave it open (and its minutes counted) until its silence timeout. End it now that it does exist.
      if (cancelled) { api(stopPath, { method: 'DELETE' }).catch(() => {}); return; }
      setUsage(data.usage || null);
      if (data.thread_id) onThreadId?.(data.thread_id);

      const room = new Room();
      room.on(RoomEvent.TrackSubscribed, (track) => {
        if (room !== roomRef.current || track.kind !== Track.Kind.Audio) return;
        const audio = track.attach();
        audio.dataset.coworkerVoiceAudio = 'true';
        document.body.appendChild(audio);
      });
      room.on(RoomEvent.TrackUnsubscribed, (track) => {
        track.detach().forEach((node) => node.remove());
      });
      room.on(RoomEvent.ParticipantAttributesChanged, (changed, participant) => {
        if (room !== roomRef.current || participant.isLocal) return;
        if (AGENT_STATE_ATTR in changed) setPhase(changed[AGENT_STATE_ATTR]);
      });
      room.on(RoomEvent.Disconnected, () => {
        if (room === roomRef.current) roomRef.current = null;
      });
      room.registerTextStreamHandler(data.events_topic || 'coworker-voice', async (reader) => {
        let text = '';
        for await (const chunk of reader) text += chunk;
        if (room !== roomRef.current) return;
        try { handleEvent(JSON.parse(text)); } catch { /* not a JSON event; ignore */ }
      });

      try {
        await room.connect(data.url, data.token);
        if (cancelled) { room.disconnect().catch(() => {}); return; }
        // Set before enabling the mic so a denied mic permission can still be cleaned up below.
        roomRef.current = room;
        await room.localParticipant.setMicrophoneEnabled(true);
        setPhase('initializing');
      } catch (err) {
        roomRef.current = null;
        room.disconnect().catch(() => {});
        if (!cancelled) setError(err.message || 'Could not reach the microphone.');
      }
    })();
    return () => { cancelled = true; stop(true); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const close = (deleteSession) => { stop(deleteSession); onClose(); };
  const minutes = dialogMinutesLine(usage);

  return (
    <Dialog title="Talk to the AI coworker" onClose={() => close(true)}>
      <div className="stack">
        {error ? <Note tone="bad" text={error} /> : (
          <div className="row" style={{ alignItems: 'center', gap: 8 }}>
            <Badge text={STATE_LABEL[phase] || phase} tone={STATE_TONE[phase] || 'neutral'} />
            {minutes ? <small className="muted">{minutes}</small> : null}
          </div>
        )}
        <div className="coworker-conversation" aria-live="polite" style={{ maxHeight: 360, overflowY: 'auto' }}>
          {bubbles.map((b) => b.role === 'ended' ? (
            <Note key={b.id} tone="neutral" text={b.text} />
          ) : (
            <div key={b.id} className={`agent-banner coworker-turn coworker-turn--${b.role}`}>
              <strong>{b.role === 'user' ? 'You' : 'Assistant'}: </strong>
              <span>{b.text}</span>
              {b.call ? <div style={{ marginTop: 6 }}>{renderCall ? renderCall(b.call) : <a className="btn btn--outline btn--small" href={`tel:${b.call.phone}`}>{b.call.label || 'Call'}</a>}</div> : null}
              {b.confirmation ? <div style={{ marginTop: 6 }}>{renderConfirmation?.(b.confirmation)}</div> : null}
            </div>
          ))}
        </div>
        <div className="right">
          <Button className="btn btn--outline" onClick={() => close(phase !== 'ended')}>End</Button>
        </div>
      </div>
    </Dialog>
  );
}

// <CoworkerVoiceButton startPath="/v1/tech/coworker/voice/session" stopPath="/v1/tech/coworker/voice/session"
//   usagePath="/v1/tech/coworker/voice/usage"
//   threadId={thread} onThreadId={setThread}
//   renderConfirmation={(c) => <MyConfirmCard confirmation={c} />}
//   renderCall={(call) => <a className="btn btn--outline btn--small" href={`tel:${call.phone}`}>{call.label}</a>} />
export function CoworkerVoiceButton({ startPath, stopPath, usagePath, threadId, onThreadId, renderConfirmation, renderCall, label = 'Talk', className = 'btn btn--outline btn--small' }) {
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [usage, setUsage] = useState(null);
  const usageSeq = useRef(0);

  const loadUsage = () => {
    if (!usagePath) return;
    usageSeq.current += 1;
    const mine = usageSeq.current;
    api(usagePath)
      .then((data) => {
        if (mine !== usageSeq.current) return;
        setUsage(data || null);
      })
      .catch((err) => {
        if (mine !== usageSeq.current) return;
        if (err.status === 404) {
          setHidden(true);
          setOpen(false);
          setUsage(null);
        }
      });
  };

  useEffect(() => {
    loadUsage();
    return () => { usageSeq.current += 1; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usagePath]);

  if (hidden) return null;

  const line = voiceMinutesLine(usage);

  return (
    <div className="stack" style={{ gap: 4, alignItems: 'flex-start' }}>
      <Button className={className} onClick={() => setOpen(true)}>🎙️ {label}</Button>
      {line ? <small className="muted">{line}</small> : null}
      {open ? (
        <CoworkerVoiceDialog
          startPath={startPath}
          stopPath={stopPath}
          threadId={threadId}
          onThreadId={onThreadId}
          renderConfirmation={renderConfirmation}
          renderCall={renderCall}
          onClose={() => { setOpen(false); loadUsage(); }}
          onUnavailable={() => { setHidden(true); setOpen(false); setUsage(null); }}
        />
      ) : null}
    </div>
  );
}
