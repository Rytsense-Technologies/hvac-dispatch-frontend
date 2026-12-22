// Technician portal (/tech): the signed-in technician's own day, from the technician-only APIs
// (/v1/tech/*). These never see another technician's jobs - a wrong id just 404s.
import { useState, useEffect, useRef } from 'react';
import { api, setCsrf } from '../lib/api.js';
import { session } from '../lib/session.js';
import { formatDateTime, formatTime, formatDateOnly, leaveRangeText, summarizeLeaveResult, customLinesForSave } from '../lib/format.js';
import { toast, Dialog, Button, ActionButton, Spinner, Note, MicButton, VoiceComposer, Tabs } from '../components/index.js';
import { CoworkerVoiceButton } from './coworkerVoice.jsx';

const PHOTO_KINDS = ['before', 'after', 'other'];
const PHOTO_KIND_LABEL = { before: 'Before', after: 'After', other: 'Other' };
const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
const PHOTO_RETRY_MS = 30 * 1000; // how often photos waiting for a connection are tried again

const EMPTY_LEAVE_FORM = { date: '', from_time: '', to_time: '', reason: '' };

// AI coworker chat (typed) - quick chips that just fill the box and send; there is no
// suggestions endpoint on the technician side, so these are fixed, local text.
const COWORKER_SUGGESTIONS = ['My day', 'Next job', 'On my way', 'Running late', 'Job sheet'];
let coworkerBubbleSeq = 0;

const ACTION_LABELS = {
  en_route: 'On the way',
  arrived: 'Arrived',
  in_progress: 'Start job',
  completed: 'Mark complete',
};

const STATUS_BADGE_TONE = {
  completed: 'completed',
  cancelled: 'completed',
  in_progress: 'progress',
  en_route: 'progress',
  arrived: 'progress',
};

function actionCode(action) {
  if (typeof action === 'string') return action;
  return action?.code || action?.event || action?.action || action?.id || '';
}

function actionLabel(action) {
  if (action && typeof action === 'object' && action.label) return action.label;
  const code = actionCode(action);
  return ACTION_LABELS[code] || String(code).replaceAll('_', ' ');
}

// Which before/after-photo step this action is, if any - read from the actual progress event the
// action's own request carries (action.request.body.event), falling back to the action's id. Never
// compare actionCode()'s own code/label guess against 'in_progress'/'completed' - those aren't ids.
function photoStepKind(action) {
  const event = action?.request?.body?.event;
  if (event === 'in_progress') return 'before';
  if (event === 'completed') return 'after';
  const id = action?.id;
  if (id === 'start_work') return 'before';
  if (id === 'complete') return 'after';
  return null;
}

// These three actions each need their own typed field (not the single shared "Add a note" box) -
// detected by the request path the backend itself gave us, not by guessing the action's id/code.
function isServiceNotesAction(action) {
  return /\/service-notes(\?|$)/.test(action?.request?.path || '');
}
function isBlockerAction(action) {
  return /\/blocker(\?|$)/.test(action?.request?.path || '');
}
function isExtensionAction(action) {
  return /\/extension(\?|$)/.test(action?.request?.path || '');
}

function jobWindowText(job) {
  if (job.when) return job.when;
  if (job.window_start && job.window_end) return `${formatDateTime(job.window_start)} – ${formatTime(job.window_end)}`;
  if (job.scheduled_at) return formatDateTime(job.scheduled_at);
  return 'Time not set';
}

// priority is {code, label} from the API (occasionally a plain string in older data).
function priorityCode(priority) {
  if (!priority) return '';
  if (typeof priority === 'object') return priority.code || '';
  return String(priority);
}

function priorityText(priority) {
  if (!priority) return '';
  if (typeof priority === 'object') return priority.label || priority.text || priority.code || '';
  return String(priority);
}

function isUrgentPriority(priority) {
  return /urgent|emergency/i.test(priorityCode(priority));
}

function priorityLabel(priority) {
  const text = priorityText(priority).replaceAll('_', ' ');
  if (!text) return 'Standard priority';
  if (/priority/i.test(text)) return text;
  return `${text.charAt(0).toUpperCase()}${text.slice(1)} priority`;
}

function blockerText(value) {
  if (!value) return '';
  if (typeof value === 'string') return value;
  return value.reason || value.text || value.note || JSON.stringify(value);
}

function voiceActionTypeLabel(type) {
  return ACTION_LABELS[type] || String(type || '').replaceAll('_', ' ');
}

function featureOff(error) {
  return error?.status === 404 || error?.status === 403;
}

function coworkerTurnFromHistory(message) {
  coworkerBubbleSeq += 1;
  const data = message?.data && typeof message.data === 'object' ? message.data : {};
  return {
    id: coworkerBubbleSeq,
    role: message?.role === 'user' ? 'user' : 'assistant',
    text: message?.content || message?.text || '',
    confirmation: data.confirmation,
    tech_call: data.tech_call,
  };
}

function segmentClock(segment) {
  if (segment?.start && segment?.end) return `${formatTime(segment.start)} – ${formatTime(segment.end)}`;
  return segment?.text || '';
}


// An unverified job's latitude/longitude are only an approximate stand-in - no pin or route from
// them until the address is confirmed. Text-address search is always safe to show instead.
function mapsHref(job) {
  const addressVerified = !job.address_check || job.address_check.status === 'confirmed';
  if (addressVerified && job.latitude != null && job.longitude != null) {
    return `https://maps.google.com/?q=${job.latitude},${job.longitude}`;
  }
  if (job.address) return `https://maps.google.com/?q=${encodeURIComponent(job.address)}`;
  return null;
}

// Best-effort, short-timeout location for a progress update. Resolves to null rather than
// rejecting, so a denied/unavailable location never blocks sending the progress event itself.
function getPositionQuick() {
  return new Promise((resolve) => {
    if (!('geolocation' in navigator)) { resolve(null); return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy_meters: pos.coords.accuracy }),
      () => resolve(null),
      { enableHighAccuracy: true, maximumAge: 15000, timeout: 5000 }
    );
  });
}

// Shared between typed chat and live voice: `tech_call` (chat) and `call` (voice) are the same
// shape {job_id?, name, phone, label} - no job_id means "call the office".
function CoworkerCallButton({ call }) {
  if (!call?.phone) return null;
  return (
    <a href={`tel:${call.phone}`} className="btn btn--outline btn--small" style={{ textDecoration: 'none' }}>
      {call.label || `Call ${call.name || ''}`}
    </a>
  );
}

function UpcomingWeek({ schedule, onPickDay, onOpenJob, onRetry }) {
  const data = schedule.data;
  const days = data?.days || [];
  const segments = data?.segments || [];
  const noShift = !segments.length || (segments.length === 1 && /no shift this day/i.test(segments[0]?.label || data?.working_hours_text || ''));

  if (schedule.status === 'loading' && !data) return <Spinner />;
  if (schedule.status === 'error') {
    return (
      <div className="tech-widget-card">
        <Note tone="bad" text={schedule.error.message} />
        <Button className="btn btn--primary btn--small" onClick={onRetry}>Retry</Button>
      </div>
    );
  }

  return (
    <div>
      <div className="row wrap" style={{ gap: 8, marginBottom: 12 }}>
        {days.map((day) => (
          <button
            key={day.date}
            type="button"
            className={`btn btn--small ${day.selected ? 'btn--primary' : 'btn--outline'}`}
            onClick={() => onPickDay(day.date)}
          >
            {day.text || day.date}
            {day.jobs ? ` · ${day.jobs}` : ''}
          </button>
        ))}
      </div>
      {schedule.status === 'loading' ? <Spinner /> : null}
      {noShift ? (
        <p className="muted">{data?.working_hours_text || 'No shift this day'}</p>
      ) : (
        <>
      {data?.working_hours_text ? (
        <p className="muted small" style={{ margin: '0 0 12px 0' }}>{data.working_hours_text}</p>
      ) : null}
        {segments.map((segment, index) => {
          const booked = segment.kind === 'booked' && segment.job?.id;
          const body = (
            <>
              <div className="tech-job-eyebrow">{segmentClock(segment) || segment.label}</div>
              <div className="tech-job-title">{segment.title || segment.label}</div>
              {segment.detail ? <div className="tech-job-customer">{segment.detail}</div> : null}
              {segment.job?.customer_name ? <div className="tech-job-address">{segment.job.customer_name}</div> : null}
            </>
          );
          if (booked) {
            return (
              <button
                key={`${segment.job.id}-${index}`}
                type="button"
                className="tech-job-card"
                onClick={() => onOpenJob(segment.job)}
                style={{ display: 'block', width: '100%', textAlign: 'left', cursor: 'pointer' }}
              >
                {body}
              </button>
            );
          }
          return (
            <div key={`${segment.kind}-${index}`} className="tech-job-card">
              {body}
            </div>
          );
        })}
        </>
      )}
    </div>
  );
}

// Shared between typed chat and live voice: `confirmation` (chat) and `confirmation` (voice) are the
// same shape {action_id, kind, title, summary, approval, requires_tap} - a generic preview card is
// enough since every kind carries its own title/summary from the backend.
function CoworkerConfirmCard({ confirmation }) {
  const [done, setDone] = useState(false);
  if (!confirmation) return null;
  if (done) return <Note tone="good" text="Confirmed." />;
  return (
    <div style={{ padding: 10, border: '1px solid #e2e8f0', borderRadius: 6, background: '#f8fafc' }}>
      <div style={{ fontWeight: 600, fontSize: '0.85rem', color: '#0f172a', marginBottom: 4 }}>
        {confirmation.title || 'Confirm this action'}
      </div>
      {confirmation.summary ? (
        <p style={{ margin: '0 0 8px 0', fontSize: '0.82rem', color: '#475569' }}>{confirmation.summary}</p>
      ) : null}
      <ActionButton
        className="btn btn--primary btn--small"
        action={async () => {
          await api(`/v1/tech/coworker/actions/${confirmation.action_id}/confirm`, { method: 'POST' });
          setDone(true);
        }}
      >
        Confirm
      </ActionButton>
    </div>
  );
}

export default function TechPortal() {
  const [today, setToday] = useState({ status: 'loading', data: null, error: null });
  const [onDuty, setOnDuty] = useState(null);
  const [workStatus, setWorkStatus] = useState(null);
  // Why this phone's location is not reaching the office (null = it is, or not asked yet): the tech is told instead of it failing silently.
  const [locationProblem, setLocationProblem] = useState(null);
  const [locationTry, setLocationTry] = useState(0);

  const [activeJobId, setActiveJobId] = useState(null);
  const [jobDetail, setJobDetail] = useState({ status: 'idle' });
  const [noteInput, setNoteInput] = useState('');
  const [addressInput, setAddressInput] = useState('');
  const [actionBusy, setActionBusy] = useState(null);
  const detailSeq = useRef(0);

  const [notesEditOpen, setNotesEditOpen] = useState(false);
  const [notesEditText, setNotesEditText] = useState('');
  const [blockerEditOpen, setBlockerEditOpen] = useState(false);
  const [blockerEditText, setBlockerEditText] = useState('');
  const [extensionOpen, setExtensionOpen] = useState(false);
  const [extensionMinutes, setExtensionMinutes] = useState(15);
  const [extensionReason, setExtensionReason] = useState('');

  const [jobPhotos, setJobPhotos] = useState({ status: 'idle' });
  const [uploadingKind, setUploadingKind] = useState(null);
  const [uploadCaption, setUploadCaption] = useState('');
  const [photoReasonFor, setPhotoReasonFor] = useState(null);
  const [photoReasonText, setPhotoReasonText] = useState('');
  const [pendingPhotoCount, setPendingPhotoCount] = useState(0);
  const fileInputRef = useRef(null);
  // Which kind the file picker was opened for - set only while the picker is open, so a cancelled
  // picker (no 'change' event, or one with no file) never leaves uploadingKind stuck on 'Uploading…'.
  const chosenKindRef = useRef(null);
  // Set when "Take a before/after photo" opens the picker for a gated step, so a successful upload
  // (immediate, or later via the offline queue) can go on to send that same step automatically.
  const pendingStepActionRef = useRef(null);
  // Uploads that failed for lack of a connection, kept in memory only (a reload loses them, so leaving the page
  // asks first). Retried when the browser reports 'online', when the app comes back into view, and every
  // PHOTO_RETRY_MS: on a weak signal the phone may never report itself offline at all.
  const pendingUploadsRef = useRef([]);
  const flushingRef = useRef(false); // one retry pass at a time, so no photo is sent twice
  const syncPendingPhotoCount = () => setPendingPhotoCount(pendingUploadsRef.current.length);

  // Voice actions card (Part 2): a proposal (from /voice-actions) waiting to be ticked through and
  // confirmed, and the results of the last confirm.
  const [voiceProposal, setVoiceProposal] = useState(null);
  const [voiceResults, setVoiceResults] = useState(null);
  const [voiceConfirmBusy, setVoiceConfirmBusy] = useState(false);

  // Job sheet (Parts 3-5): the sheet itself, the editable item/custom-line lists (seeded from the
  // sheet's own lines on load, then added to from the price book, by voice, or by hand - PUT replaces
  // the whole list, so these two arrays together are always the full, current set of lines).
  const [jobSheet, setJobSheet] = useState({ status: 'idle' });
  const [sheetItems, setSheetItems] = useState([]);
  const [sheetCustomLines, setSheetCustomLines] = useState([]);
  const [sheetNoCharge, setSheetNoCharge] = useState(false);
  const [sheetNoChargeReason, setSheetNoChargeReason] = useState('');
  const [sheetNote, setSheetNote] = useState('');
  const [sheetSaving, setSheetSaving] = useState(false);
  const [priceBookQuery, setPriceBookQuery] = useState('');
  const [priceBookResults, setPriceBookResults] = useState([]);
  const [sheetVoiceProposal, setSheetVoiceProposal] = useState(null);
  const [customerViewOpen, setCustomerViewOpen] = useState(false);
  const [approveName, setApproveName] = useState('');
  const [approveBusy, setApproveBusy] = useState(false);
  const [submitOfficeBusy, setSubmitOfficeBusy] = useState(false);
  const [submitReasonOpen, setSubmitReasonOpen] = useState(false);
  const [submitReason, setSubmitReason] = useState('');

  const [contactOpen, setContactOpen] = useState(false);
  const [officeMsg, setOfficeMsg] = useState('');

  const [pwOpen, setPwOpen] = useState(false);
  const [pwCurrent, setPwCurrent] = useState('');
  const [pwNext, setPwNext] = useState('');
  const [pwConfirm, setPwConfirm] = useState('');
  const [pwText, setPwText] = useState('');
  const [pwBusy, setPwBusy] = useState(false);

  const [leave, setLeave] = useState([]);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaveForm, setLeaveForm] = useState(EMPTY_LEAVE_FORM);
  const [leaveSubmitting, setLeaveSubmitting] = useState(false);

  // AI coworker (typed chat + live voice share this thread, so switching modes keeps one
  // conversation). Hidden on load when GET /threads answers 404 or 403, and again if a later
  // call does - the coworker is switched off, or this account isn't a technician.
  const [coworkerHidden, setCoworkerHidden] = useState(true);
  const [talkHidden, setTalkHidden] = useState(true);
  const [coworkerOpen, setCoworkerOpen] = useState(false);
  const [threadId, setThreadId] = useState(null);
  const threadIdRef = useRef(null);
  const [coworkerMessages, setCoworkerMessages] = useState([]);
  const [coworkerInput, setCoworkerInput] = useState('');
  const [coworkerBusy, setCoworkerBusy] = useState(false);
  const [coworkerThreads, setCoworkerThreads] = useState([]);
  const [coworkerHistoryError, setCoworkerHistoryError] = useState(null);
  const coworkerOpenSeq = useRef(0);

  const [dayTab, setDayTab] = useState('today');
  const [scheduleDate, setScheduleDate] = useState(null);
  const [schedule, setSchedule] = useState({ status: 'idle', data: null, error: null });
  const scheduleSeq = useRef(0);

  // Voice actions and job-sheet Find items have no GET the page can read. They stay until a
  // real call 404s, then the leftover typed composer hides with the mic.
  const [voiceActionsHidden, setVoiceActionsHidden] = useState(false);
  const [sheetFindHidden, setSheetFindHidden] = useState(false);

  const loadToday = async () => {
    setToday((s) => ({ ...s, status: 'loading' }));
    try {
      const data = await api('/v1/tech/today');
      setToday({ status: 'ready', data, error: null });
      if (typeof data?.on_duty === 'boolean') setOnDuty(data.on_duty);
      if (data?.work_status) setWorkStatus(data.work_status);
    } catch (error) {
      setToday({ status: 'error', data: null, error });
    }
  };

  useEffect(() => {
    loadToday();
  }, []);

  const loadLeave = async () => {
    try {
      const res = await api('/v1/tech/leave');
      setLeave(Array.isArray(res?.leave) ? res.leave : []);
    } catch {
      // Leave not available yet; list just stays empty.
    }
  };

  useEffect(() => {
    loadLeave();
  }, []);

  const hideCoworker = () => {
    setCoworkerHidden(true);
    setTalkHidden(true);
    setCoworkerOpen(false);
    setCoworkerThreads([]);
  };

  const setThread = (id) => {
    threadIdRef.current = id;
    setThreadId(id);
  };

  const loadCoworkerThreads = async () => {
    try {
      const data = await api('/v1/tech/coworker/threads');
      setCoworkerHidden(false);
      setCoworkerThreads(Array.isArray(data?.threads) ? data.threads : []);
      setCoworkerHistoryError(null);
      try {
        await api('/v1/tech/coworker/voice/usage');
        setTalkHidden(false);
      } catch (error) {
        setTalkHidden(featureOff(error));
      }
    } catch (error) {
      if (featureOff(error)) hideCoworker();
      else {
        setCoworkerHidden(false);
        setTalkHidden(false);
        setCoworkerHistoryError(error);
      }
    }
  };

  useEffect(() => {
    loadCoworkerThreads();
  }, []);

  const loadSchedule = async (date) => {
    const mine = (scheduleSeq.current += 1);
    setSchedule((s) => ({ ...s, status: 'loading', error: null }));
    try {
      const data = await api('/v1/tech/schedule', { params: date ? { date } : undefined });
      if (mine !== scheduleSeq.current) return;
      setSchedule({ status: 'ready', data, error: null });
      if (data?.date) setScheduleDate(data.date);
    } catch (error) {
      if (mine === scheduleSeq.current) setSchedule({ status: 'error', data: null, error });
    }
  };

  useEffect(() => {
    if (dayTab === 'upcoming') loadSchedule(scheduleDate);
    return () => { scheduleSeq.current += 1; };
    // scheduleDate is applied by the day-strip click; this effect only opens Upcoming.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayTab]);

  // Report live location while actually working, so the office map shows where this technician is.
  const isWorkingNow = workStatus ? workStatus.working_now : !!onDuty;
  useEffect(() => {
    if (!isWorkingNow) {
      setLocationProblem(null);
      return undefined;
    }
    if (!window.isSecureContext) {
      setLocationProblem('insecure');
      return undefined;
    }
    if (!navigator.geolocation || typeof navigator.geolocation.getCurrentPosition !== 'function') {
      setLocationProblem('unsupported');
      return undefined;
    }

    let cancelled = false;
    const sendPosition = () => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (cancelled) return;
          setLocationProblem(null);
          api('/v1/tech/position', {
            method: 'POST',
            body: {
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
              accuracy_meters: pos.coords.accuracy,
            },
          }).catch(() => {
            // Office map will just show this technician as stale; nothing to show the tech here.
          });
        },
        (err) => {
          // Keep trying on the next tick, but tell the technician why the office cannot see them.
          if (cancelled) return;
          setLocationProblem(err && err.code === 1 ? 'denied' : 'unavailable');
        },
        { enableHighAccuracy: true, maximumAge: 15000, timeout: 10000 }
      );
    };

    sendPosition();
    const interval = setInterval(sendPosition, 20000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [isWorkingNow, locationTry]);

  const LOCATION_PROBLEM_TEXT = {
    denied: 'Location is blocked for this page, so the office and the customer cannot see you on the way. Allow location for this site in your browser settings, then tap Try again.',
    unavailable: 'Your phone could not find your location. Turn on Location (GPS) on your phone, then tap Try again.',
    unsupported: 'This browser cannot share location. Open the technician app in Chrome or Safari, then tap Try again.',
    insecure: 'Location only works when the technician app is opened with a secure (https) link. Ask the office for the right link.',
  };

  const toggleDuty = async () => {
    const next = !onDuty;
    try {
      const res = await api('/v1/tech/duty', { method: 'POST', body: { on_duty: next } });
      setOnDuty(typeof res?.on_duty === 'boolean' ? res.on_duty : next);
      if (res?.work_status) setWorkStatus(res.work_status);
      toast(`Status: ${next ? 'On duty' : 'Off duty'}`);
    } catch (error) {
      toast(error.message, 'bad');
    }
  };

  const fetchJobDetail = async (id) => {
    const mine = (detailSeq.current += 1);
    setJobDetail({ status: 'loading' });
    try {
      const data = await api(`/v1/tech/jobs/${id}`);
      if (mine === detailSeq.current) {
        setJobDetail({ status: 'ready', data });
        setAddressInput(data?.address || '');
      }
    } catch (error) {
      if (mine === detailSeq.current) setJobDetail({ status: 'error', error });
    }
  };

  const fetchJobPhotos = async (id) => {
    setJobPhotos({ status: 'loading' });
    try {
      const data = await api(`/v1/tech/jobs/${id}/photos`);
      setJobPhotos({ status: 'ready', photos: Array.isArray(data) ? data : (data?.photos || []) });
    } catch (error) {
      setJobPhotos({ status: 'error', error });
    }
  };

  // Hidden quietly on a 404 - JOB_SHEETS_ENABLED is off for this company.
  const fetchJobSheet = async (id) => {
    setJobSheet({ status: 'loading' });
    try {
      const sheet = await api(`/v1/tech/jobs/${id}/sheet`);
      setJobSheet({ status: 'ready', data: sheet });
      setSheetNote(sheet.note || '');
      setSheetNoCharge(!!sheet.no_charge);
      setSheetNoChargeReason(sheet.no_charge_reason || '');
      setSheetItems((sheet.lines || []).filter((l) => !l.custom).map((l) => ({
        item_id: l.item_id, code: l.code, description: l.description, unit: l.unit, quantity: String(l.quantity), unit_price_minor: l.unit_price_minor,
      })));
      setSheetCustomLines((sheet.lines || []).filter((l) => l.custom).map((l) => ({
        description: l.description, quantity: String(l.quantity), price: (l.unit_price_minor / 100).toFixed(2),
      })));
    } catch (error) {
      if (error.status === 404) setJobSheet({ status: 'hidden' });
      else setJobSheet({ status: 'error', error });
    }
  };

  const openJob = (job) => {
    setNoteInput('');
    setAddressInput(job.address || '');
    setActiveJobId(job.id);
    setPhotoReasonFor(null);
    setPhotoReasonText('');
    setNotesEditOpen(false);
    setBlockerEditOpen(false);
    setExtensionOpen(false);
    setExtensionReason('');
    setVoiceProposal(null);
    setVoiceResults(null);
    setPriceBookQuery('');
    setPriceBookResults([]);
    setSheetVoiceProposal(null);
    setCustomerViewOpen(false);
    setApproveName('');
    setSubmitReasonOpen(false);
    setSubmitReason('');
    // Re-fetch fresh every time a job is opened, not just the first time - a signed S3 photo url
    // is only good for 5 minutes, so a stale cached list could show links that no longer work.
    fetchJobDetail(job.id);
    fetchJobPhotos(job.id);
    fetchJobSheet(job.id);
  };

  const closeJobDialog = () => {
    setActiveJobId(null);
    setJobDetail({ status: 'idle' });
    setJobPhotos({ status: 'idle' });
    setNoteInput('');
    setAddressInput('');
    setPhotoReasonFor(null);
    setPhotoReasonText('');
    setUploadingKind(null);
    setNotesEditOpen(false);
    setBlockerEditOpen(false);
    setExtensionOpen(false);
    setExtensionReason('');
    chosenKindRef.current = null;
    pendingStepActionRef.current = null;
    setVoiceProposal(null);
    setVoiceResults(null);
    setJobSheet({ status: 'idle' });
    setSheetItems([]);
    setSheetCustomLines([]);
    setPriceBookQuery('');
    setPriceBookResults([]);
    setSheetVoiceProposal(null);
    setCustomerViewOpen(false);
    setApproveName('');
    setSubmitReasonOpen(false);
    setSubmitReason('');
  };

  // Returns true only on an immediate, successful upload - never for an offline-queued or failed one -
  // so a caller can tell whether it's safe to go on and send a photo-gated step right away.
  const uploadPhoto = async (jobId, kind, file, caption, stepAction) => {
    setUploadingKind(kind);
    try {
      await api(`/v1/tech/jobs/${jobId}/photos`, { method: 'POST', params: { kind, caption: caption || undefined }, body: file });
      toast('Photo added.');
      if (jobId === activeJobId) await fetchJobPhotos(jobId);
      return true;
    } catch (error) {
      if (error.status === 0) {
        pendingUploadsRef.current.push({ jobId, kind, file, caption, stepAction });
        syncPendingPhotoCount();
        toast('No connection - this photo will upload as soon as the signal is back. Keep this page open.', 'bad');
      } else {
        toast(error.message, 'bad');
      }
      return false;
    } finally {
      setUploadingKind(null);
    }
  };

  // Only records which kind the picker is for; uploadingKind itself is set later, inside
  // onPhotoFileChosen, only once a file has actually been picked - so cancelling the native file
  // picker (no file chosen) never leaves a button stuck on "Uploading…".
  const chooseFileFor = (kind) => {
    chosenKindRef.current = kind;
    fileInputRef.current?.click();
  };

  // Opens the picker for a photo-gated step's button ("Take a before/after photo"): the photo goes
  // up first, and only once that upload actually succeeds is the gated step itself sent.
  const chooseFileForStep = (action, kind) => {
    pendingStepActionRef.current = { kind, action };
    chooseFileFor(kind);
  };

  const onPhotoFileChosen = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    const kind = chosenKindRef.current;
    chosenKindRef.current = null;
    if (!file || !activeJobId || !kind) return;
    if (file.size > MAX_PHOTO_BYTES) {
      toast('That photo is larger than 8 MB.', 'bad');
      return;
    }
    const caption = uploadCaption.trim();
    const pending = pendingStepActionRef.current && pendingStepActionRef.current.kind === kind
      ? pendingStepActionRef.current.action
      : null;
    pendingStepActionRef.current = null;
    const ok = await uploadPhoto(activeJobId, kind, file, caption, pending || undefined);
    setUploadCaption('');
    if (pending && ok) await handleAction(pending);
  };

  const removePhoto = async (photoId) => {
    if (!window.confirm('Delete this photo?')) return;
    try {
      await api(`/v1/tech/photos/${photoId}`, { method: 'DELETE' });
      toast('Photo removed.');
      if (activeJobId) await fetchJobPhotos(activeJobId);
    } catch (error) {
      toast(error.message, 'bad');
    }
  };

  useEffect(() => {
    const flushPending = async () => {
      if (flushingRef.current) return;
      flushingRef.current = true;
      try {
        await sendPendingUploads();
      } finally {
        flushingRef.current = false;
      }
    };
    const sendPendingUploads = async () => {
      while (pendingUploadsRef.current.length) {
        const item = pendingUploadsRef.current[0];
        try {
          await api(`/v1/tech/jobs/${item.jobId}/photos`, { method: 'POST', params: { kind: item.kind, caption: item.caption || undefined }, body: item.file });
          pendingUploadsRef.current.shift();
          syncPendingPhotoCount();
          if (item.jobId === activeJobId) fetchJobPhotos(item.jobId);
          // The step waiting on this photo must still go out even if the job dialog that queued it
          // has since been closed (or a different job opened) - sent directly, not via handleAction,
          // since that depends on this job's dialog still being the open one.
          if (item.stepAction?.request?.path) {
            api(item.stepAction.request.path, { method: item.stepAction.request.method || 'POST', body: item.stepAction.request.body || {} })
              .then(() => {
                toast(`${actionLabel(item.stepAction)} saved.`);
                loadToday();
                if (item.jobId === activeJobId) fetchJobDetail(item.jobId);
              })
              .catch((error) => toast(error.message, 'bad'));
          }
        } catch (error) {
          if (error.status === 0) break; // still no connection; the next retry tries again
          // Any other failure (409, 413, 415...) is this one photo's problem, not everyone else's
          // waiting behind it - drop it and keep going, with its own message shown.
          pendingUploadsRef.current.shift();
          syncPendingPhotoCount();
          toast(error.message, 'bad');
        }
      }
    };
    const onVisible = () => { if (!document.hidden) flushPending(); };
    const retry = setInterval(() => { if (pendingUploadsRef.current.length && !document.hidden) flushPending(); }, PHOTO_RETRY_MS);
    // A photo still waiting (and the start or finish step waiting on it) would be lost: ask before leaving.
    const warnBeforeLeaving = (event) => {
      if (!pendingUploadsRef.current.length) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('online', flushPending);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('beforeunload', warnBeforeLeaving);
    return () => {
      window.removeEventListener('online', flushPending);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('beforeunload', warnBeforeLeaving);
      clearInterval(retry);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeJobId]);

  // Every action carries its own request {method, path, body} - send exactly that, only adding
  // location/note (or, for confirm_address, the edited address) on top. Never build the request by hand.
  const handleAction = async (action, extraBody) => {
    if (!activeJobId || action?.allowed === false) return false;
    const code = actionCode(action);
    const request = action?.request;
    if (!request?.path) {
      toast('This action is not available right now.', 'bad');
      return false;
    }
    setActionBusy(code);
    try {
      const body = { ...(request.body || {}) };
      if (code === 'confirm_address') {
        const edited = addressInput.trim();
        const original = (jobDetail.data?.address || '').trim();
        body.address = edited && edited !== original ? edited : null;
      } else {
        const pos = await getPositionQuick();
        if (pos) {
          body.latitude = pos.latitude;
          body.longitude = pos.longitude;
          body.accuracy_meters = pos.accuracy_meters;
        }
        const note = noteInput.trim();
        if (note) body.note = note;
      }
      if (extraBody) Object.assign(body, extraBody);
      const answer = await api(request.path, { method: request.method || 'POST', body });
      if (code === 'send_invoice') {
        // One visit, one invoice: the reply says whether it went now or was already sent (by whom, when).
        toast(answer?.already_sent ? answer.detail : `Invoice ${answer?.number || ''} for ${answer?.total || ''} ${answer?.texted ? 'texted to the customer' : 'made'}${answer?.texted || !answer?.detail ? '' : `: ${answer.detail}`}.`,
          answer?.already_sent ? 'warn' : undefined);
      } else {
        toast(`${actionLabel(action)} saved.`);
      }
      setNoteInput('');
      setPhotoReasonFor(null);
      setPhotoReasonText('');
      await fetchJobDetail(activeJobId);
      loadToday();
      return true;
    } catch (error) {
      // A step that needs a before/after photo answers 409 without one, with a message that says so;
      // offer the reason box only for that case, since a 409 for another reason (a held job, say)
      // should just show its own message.
      if (error.status === 409 && photoStepKind(action) != null && /photo/i.test(error.message)) {
        setPhotoReasonFor(code);
      }
      toast(error.message, 'bad');
      return false;
    } finally {
      setActionBusy(null);
    }
  };

  // The address-confirm banner's own button: reuse the job's confirm_address action (and its request)
  // when the API includes one, so the edited address rides the same request; otherwise fall back.
  const confirmAddress = async () => {
    if (!activeJobId) return;
    const action = (jobDetail.data?.actions || []).find((a) => actionCode(a) === 'confirm_address');
    if (action) { await handleAction(action); return; }
    setActionBusy('confirm_address');
    try {
      const edited = addressInput.trim();
      const original = (jobDetail.data?.address || '').trim();
      await api(`/v1/tech/jobs/${activeJobId}/address`, {
        method: 'POST',
        body: { address: edited && edited !== original ? edited : null },
      });
      toast('Address confirmed.');
      await fetchJobDetail(activeJobId);
      loadToday();
    } catch (error) {
      toast(error.message, 'bad');
    } finally {
      setActionBusy(null);
    }
  };

  // ---- Voice actions card (Part 2) ----

  const proposeVoiceActions = async (text) => {
    try {
      const data = await api(`/v1/tech/jobs/${activeJobId}/voice-actions`, { method: 'POST', body: { text } });
      setVoiceResults(null);
      setVoiceProposal({
        warnings: data.warnings || [],
        actions: (data.actions || []).map((a) => ({ ...a, checked: true, text: a.text || '' })),
      });
      return true;
    } catch (error) {
      if (featureOff(error)) {
        setVoiceActionsHidden(true);
        setVoiceProposal(null);
      } else {
        toast(error.message, 'bad');
      }
      return false;
    }
  };

  const toggleVoiceAction = (id) => {
    setVoiceProposal((p) => (p ? { ...p, actions: p.actions.map((a) => (a.id === id ? { ...a, checked: !a.checked } : a)) } : p));
  };

  const editVoiceActionText = (id, text) => {
    setVoiceProposal((p) => (p ? { ...p, actions: p.actions.map((a) => (a.id === id ? { ...a, text } : a)) } : p));
  };

  const confirmVoiceActions = async () => {
    if (!voiceProposal) return;
    const ticked = voiceProposal.actions.filter((a) => a.checked);
    if (!ticked.length) { toast('Tick at least one action.', 'warn'); return; }
    setVoiceConfirmBusy(true);
    try {
      const pos = await getPositionQuick();
      const body = {
        actions: ticked.map((a) => ((a.type === 'note' || a.type === 'blocker') ? { id: a.id, type: a.type, text: a.text.trim() } : { id: a.id, type: a.type })),
      };
      if (pos) { body.latitude = pos.latitude; body.longitude = pos.longitude; body.accuracy_meters = pos.accuracy_meters; }
      const result = await api(`/v1/tech/jobs/${activeJobId}/voice-actions/confirm`, { method: 'POST', body });
      setVoiceResults(result);
      setVoiceProposal(null);
      await fetchJobDetail(activeJobId);
      loadToday();
    } catch (error) {
      if (featureOff(error)) {
        setVoiceActionsHidden(true);
        setVoiceProposal(null);
      } else {
        toast(error.message, 'bad');
      }
    } finally {
      setVoiceConfirmBusy(false);
    }
  };

  // ---- Job sheet (Parts 3-5) ----

  const searchPriceBook = async (e) => {
    e.preventDefault();
    const q = priceBookQuery.trim();
    if (!q) { setPriceBookResults([]); return; }
    try {
      const data = await api('/v1/tech/price-book', { params: { q, limit: 50 } });
      setPriceBookResults(data.items || []);
    } catch (error) {
      if (error.status !== 404) toast(error.message, 'bad');
    }
  };

  const addSheetItem = (item) => {
    setSheetItems((prev) => {
      if (prev.some((p) => p.item_id === item.id)) return prev;
      if (prev.length + sheetCustomLines.length >= 100) { toast('A job sheet can have up to 100 items.', 'warn'); return prev; }
      return [...prev, { item_id: item.id, code: item.code, description: item.name, unit: item.unit, quantity: '1', unit_price_minor: item.unit_price_minor }];
    });
  };

  const updateSheetItemQty = (itemId, quantity) => setSheetItems((prev) => prev.map((p) => (p.item_id === itemId ? { ...p, quantity } : p)));
  const removeSheetItem = (itemId) => setSheetItems((prev) => prev.filter((p) => p.item_id !== itemId));

  const addCustomLine = () => {
    if (sheetCustomLines.length >= 20) { toast('A job sheet can have up to 20 custom lines.', 'warn'); return; }
    setSheetCustomLines((prev) => [...prev, { description: '', quantity: '1', price: '' }]);
  };
  const updateCustomLine = (index, patch) => setSheetCustomLines((prev) => prev.map((l, i) => (i === index ? { ...l, ...patch } : l)));
  const removeCustomLine = (index) => setSheetCustomLines((prev) => prev.filter((_, i) => i !== index));

  const proposeSheetVoiceItems = async (text) => {
    try {
      const data = await api(`/v1/tech/jobs/${activeJobId}/sheet/voice`, { method: 'POST', body: { text } });
      setSheetVoiceProposal({
        items: (data.items || []).map((it) => ({
          ...it,
          checked: it.status === 'picked',
          chosenItem: it.status === 'picked' ? it.item : (it.choices && it.choices[0] ? it.choices[0].item : null),
          quantity: String(it.quantity || '1'),
        })),
      });
      return true;
    } catch (error) {
      if (featureOff(error)) {
        setSheetFindHidden(true);
        setSheetVoiceProposal(null);
      } else {
        toast(error.message, 'bad');
      }
      return false;
    }
  };

  const toggleSheetVoiceItem = (index) => setSheetVoiceProposal((p) => (p ? { ...p, items: p.items.map((it, i) => (i === index ? { ...it, checked: !it.checked } : it)) } : p));
  const chooseSheetVoiceItem = (index, item) => setSheetVoiceProposal((p) => (p ? { ...p, items: p.items.map((it, i) => (i === index ? { ...it, chosenItem: item } : it)) } : p));
  const editSheetVoiceQty = (index, quantity) => setSheetVoiceProposal((p) => (p ? { ...p, items: p.items.map((it, i) => (i === index ? { ...it, quantity } : it)) } : p));

  const mergeSheetVoiceItems = () => {
    if (!sheetVoiceProposal) return;
    const toAdd = sheetVoiceProposal.items.filter((it) => it.checked && it.chosenItem);
    setSheetItems((prev) => {
      const list = [...prev];
      for (const it of toAdd) {
        if (list.length + sheetCustomLines.length >= 100) break;
        const existing = list.findIndex((p) => p.item_id === it.chosenItem.id);
        if (existing >= 0) list[existing] = { ...list[existing], quantity: it.quantity };
        else list.push({ item_id: it.chosenItem.id, code: it.chosenItem.code, description: it.chosenItem.name, unit: it.chosenItem.unit, quantity: it.quantity, unit_price_minor: it.chosenItem.unit_price_minor });
      }
      return list;
    });
    setSheetVoiceProposal(null);
  };

  const saveSheet = async () => {
    if (sheetNoCharge && !sheetNoChargeReason.trim()) { toast('Give a reason for "Nothing to charge".', 'warn'); return; }
    const { custom, problem } = customLinesForSave(sheetCustomLines);
    if (problem) { toast(problem, 'bad'); return; }
    setSheetSaving(true);
    try {
      const body = {
        items: sheetItems.map((it) => ({ item_id: it.item_id, quantity: Number(it.quantity) || 1 })),
        custom,
        no_charge: sheetNoCharge,
        no_charge_reason: sheetNoCharge ? sheetNoChargeReason.trim() : null,
        note: sheetNote.trim(),
        language: 'en',
      };
      const saved = await api(`/v1/tech/jobs/${activeJobId}/sheet`, { method: 'PUT', body });
      setJobSheet({ status: 'ready', data: saved });
      setSheetItems((saved.lines || []).filter((l) => !l.custom).map((l) => ({ item_id: l.item_id, code: l.code, description: l.description, unit: l.unit, quantity: String(l.quantity), unit_price_minor: l.unit_price_minor })));
      setSheetCustomLines((saved.lines || []).filter((l) => l.custom).map((l) => ({ description: l.description, quantity: String(l.quantity), price: (l.unit_price_minor / 100).toFixed(2) })));
      toast('Job sheet saved.');
      if (saved.needs_new_approval) toast('The customer must approve again - the sheet changed since they last approved.', 'warn');
    } catch (error) {
      toast(error.message, 'bad');
    } finally {
      setSheetSaving(false);
    }
  };

  // ---- Customer approves on this phone (Part 4) ----

  const approveSheetAsCustomer = async () => {
    const name = approveName.trim();
    if (name.length < 2 || name.length > 120) { toast("Enter the customer's name (2-120 characters).", 'warn'); return; }
    setApproveBusy(true);
    try {
      const updated = await api(`/v1/tech/jobs/${activeJobId}/sheet/approve`, { method: 'POST', body: { name, total_minor: jobSheet.data.total_minor } });
      setJobSheet({ status: 'ready', data: updated });
      setApproveName('');
      setCustomerViewOpen(false);
      toast('Approved.');
    } catch (error) {
      toast(error.message, 'bad');
      await fetchJobSheet(activeJobId);
    } finally {
      setApproveBusy(false);
    }
  };

  // ---- Send to office (Part 5) ----

  const submitSheetToOffice = async (reason) => {
    setSubmitOfficeBusy(true);
    try {
      const updated = await api(`/v1/tech/jobs/${activeJobId}/sheet/submit`, { method: 'POST', body: { reason: reason || null } });
      setJobSheet({ status: 'ready', data: updated });
      setSubmitReasonOpen(false);
      setSubmitReason('');
      toast('Sent to the office.');
    } catch (error) {
      toast(error.message, 'bad');
    } finally {
      setSubmitOfficeBusy(false);
    }
  };

  const handleSendToOffice = () => {
    const approvalOk = jobSheet.data?.customer_approval && jobSheet.data.customer_approval.still_valid;
    if (!approvalOk) { setSubmitReasonOpen(true); return; }
    submitSheetToOffice(null);
  };

  const handleSendOfficeNote = (e) => {
    e.preventDefault();
    if (!officeMsg.trim()) return;
    toast('Note sent to dispatch office.');
    setOfficeMsg('');
    setContactOpen(false);
  };

  const submitPasswordChange = async (e) => {
    e.preventDefault();
    if (pwNext !== pwConfirm) {
      setPwText('The passwords do not match.');
      setPwCurrent(''); setPwNext(''); setPwConfirm('');
      return;
    }
    setPwBusy(true);
    try {
      const data = await api('/v1/tech/change-password', { method: 'POST', body: { current_password: pwCurrent, new_password: pwNext } });
      setCsrf(data.csrf_token);
      setPwText(data.message || 'Your password was changed and your other sessions were signed out.');
    } catch (error) {
      setPwText(error.message);
    } finally {
      setPwBusy(false);
      setPwCurrent(''); setPwNext(''); setPwConfirm('');
    }
  };

  const handleSubmitLeave = async (e) => {
    e.preventDefault();
    if (!leaveForm.date) {
      toast('Pick a date.', 'bad');
      return;
    }
    if ((leaveForm.from_time && !leaveForm.to_time) || (!leaveForm.from_time && leaveForm.to_time)) {
      toast('Give both a start and end time, or leave both blank for the whole day.', 'bad');
      return;
    }
    setLeaveSubmitting(true);
    try {
      const body = { date: leaveForm.date, reason: leaveForm.reason.trim() };
      if (leaveForm.from_time && leaveForm.to_time) {
        body.from_time = leaveForm.from_time;
        body.to_time = leaveForm.to_time;
      }
      const res = await api('/v1/tech/leave', { method: 'POST', body });
      if (res?.leave) setLeave((prev) => [...prev, res.leave].sort((a, b) => (a.date > b.date ? 1 : -1)));
      else await loadLeave();
      const summary = summarizeLeaveResult(res);
      toast(summary ? `Leave saved. ${summary}.` : 'Leave saved.');
      setLeaveForm(EMPTY_LEAVE_FORM);
      setLeaveOpen(false);
      loadToday();
    } catch (error) {
      toast(error.message, 'bad');
    } finally {
      setLeaveSubmitting(false);
    }
  };

  const handleCancelLeave = async (leaveId) => {
    await api(`/v1/tech/leave/${leaveId}`, { method: 'DELETE' });
    setLeave((prev) => prev.filter((l) => l.id !== leaveId));
    toast('Leave cancelled.');
    loadToday();
  };

  // ---- AI coworker: typed chat ----

  const sendCoworkerMessage = async (text) => {
    const message = text.trim();
    if (!message || coworkerBusy) return;
    coworkerOpenSeq.current += 1;
    coworkerBubbleSeq += 1;
    setCoworkerMessages((prev) => [...prev, { id: coworkerBubbleSeq, role: 'user', text: message }]);
    setCoworkerInput('');
    setCoworkerBusy(true);
    try {
      const data = await api('/v1/tech/coworker/messages', { method: 'POST', body: { message, thread_id: threadIdRef.current || undefined } });
      const wasNew = !threadIdRef.current;
      if (data.thread_id) setThread(data.thread_id);
      coworkerBubbleSeq += 1;
      setCoworkerMessages((prev) => [...prev, {
        id: coworkerBubbleSeq, role: 'assistant', text: data.message || '', confirmation: data.confirmation, tech_call: data.tech_call,
      }]);
      if (wasNew) loadCoworkerThreads();
    } catch (error) {
      if (featureOff(error)) {
        hideCoworker();
      } else {
        toast(error.message, 'bad');
      }
    } finally {
      setCoworkerBusy(false);
    }
  };

  const openCoworkerThread = async (id) => {
    coworkerOpenSeq.current += 1;
    const mine = coworkerOpenSeq.current;
    setThread(id);
    setCoworkerMessages([]);
    setCoworkerBusy(true);
    try {
      const data = await api(`/v1/tech/coworker/threads/${id}`);
      if (mine !== coworkerOpenSeq.current) return;
      setCoworkerMessages((data.messages || []).map(coworkerTurnFromHistory));
    } catch (error) {
      if (mine !== coworkerOpenSeq.current) return;
      if (featureOff(error)) hideCoworker();
      else toast(error.message, 'bad');
    } finally {
      if (mine === coworkerOpenSeq.current) setCoworkerBusy(false);
    }
  };

  const startNewCoworkerChat = () => {
    coworkerOpenSeq.current += 1;
    setThread(null);
    setCoworkerMessages([]);
    setCoworkerInput('');
  };

  const onVoiceThreadId = (id) => {
    const wasNew = !threadIdRef.current;
    setThread(id);
    if (wasNew) loadCoworkerThreads();
  };

  const handleCoworkerSubmit = (e) => {
    e.preventDefault();
    sendCoworkerMessage(coworkerInput);
  };

  const data = today.data;
  const jobs = data?.jobs || [];
  const glance = data?.glance || {};
  const beforeYouLeave = data?.before_you_leave || [];

  return (
    <div className="tech-container">
      <div className="tech-head">
        <div>
          <div className="tech-eyebrow">{data?.date_text || ''}</div>
          <h1 className="tech-title">{today.status === 'loading' ? 'Loading your day…' : (data?.greeting || 'Your day')}</h1>
          <p className="tech-subtitle">{data?.subtitle || ''}</p>
        </div>
        {today.status === 'ready' ? (
          <div className="tech-duty-wrap">
            <button
              type="button"
              className={`tech-duty-badge${
                workStatus?.state === 'on_leave' ? ' tech-duty-badge--leave' : !onDuty ? ' tech-duty-badge--off' : ''
              }`}
              onClick={toggleDuty}
              title="Click to toggle your duty switch"
              style={{ cursor: 'pointer' }}
            >
              {workStatus?.label || (onDuty ? 'On duty' : 'Off duty')}
            </button>
            {workStatus?.text ? <span className="tech-duty-sub">{workStatus.text}</span> : null}
          </div>
        ) : null}
      </div>

      {locationProblem && isWorkingNow ? (
        <div className="tech-widget-card tech-location-warning" role="alert">
          <Note tone="warn" text={LOCATION_PROBLEM_TEXT[locationProblem]} />
          {locationProblem === 'denied' || locationProblem === 'unavailable' || locationProblem === 'unsupported' ? (
            <Button className="btn btn--small" onClick={() => setLocationTry((n) => n + 1)}>Try again</Button>
          ) : null}
        </div>
      ) : null}

      {today.status === 'error' ? (
        <div className="tech-widget-card">
          <Note tone="bad" text={today.error.message} />
          <Button className="btn btn--primary btn--small" onClick={loadToday}>Retry</Button>
        </div>
      ) : (
        <div className="tech-grid">
          {/* Left Column: Today's Jobs / Upcoming week */}
          <div>
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 12, flexWrap: 'wrap' }}>
              <h2 className="tech-section-title" style={{ margin: 0 }}>{dayTab === 'upcoming' ? 'Upcoming' : 'Today’s jobs'}</h2>
              <Tabs
                variant="pill"
                label="Day view"
                options={[['today', 'Today'], ['upcoming', 'Upcoming']]}
                value={dayTab}
                onChange={setDayTab}
              />
            </div>

            {dayTab === 'upcoming' ? (
              <UpcomingWeek
                schedule={schedule}
                onPickDay={(date) => { setScheduleDate(date); loadSchedule(date); }}
                onOpenJob={(job) => openJob({ id: job.id, address: job.address || '' })}
                onRetry={() => loadSchedule(scheduleDate)}
              />
            ) : (
              <>
            {today.status === 'loading' ? <Spinner /> : null}
            {today.status === 'ready' && jobs.length === 0 ? (
              <p className="muted">No jobs today.</p>
            ) : null}

            {jobs.map((job) => (
              <div key={job.id} className="tech-job-card">
                <div className="tech-job-head">
                  <span className="tech-job-eyebrow">{job.code} · ASSIGNED TO YOU</span>
                  <span className={`tech-job-badge tech-job-badge--${STATUS_BADGE_TONE[job.status?.code] || 'scheduled'}`}>
                    {job.status?.label || job.status?.code || '—'}
                  </span>
                </div>

                {job.emergency || job.address_check?.needs_call ? (
                  <div className="tech-badge-row">
                    {job.emergency ? <span className="tech-badge tech-badge--emergency">Emergency</span> : null}
                    {job.address_check?.needs_call ? <span className="tech-badge tech-badge--address-unverified">Address to confirm</span> : null}
                  </div>
                ) : null}

                <div className="tech-job-title">{job.title}</div>
                <div className="tech-job-customer">{job.customer_name}</div>
                <div className="tech-job-address">{job.address}</div>

                <div className="tech-job-meta">
                  <span className="tech-job-time">{jobWindowText(job)}</span>
                  <span className={`tech-job-priority ${isUrgentPriority(job.priority) ? 'tech-job-priority--urgent' : ''}`}>
                    {priorityLabel(job.priority)}
                  </span>
                </div>

                {job.blocker ? (
                  <div className="tech-blocker-box">
                    Blocker reported · {blockerText(job.blocker)}
                  </div>
                ) : null}

                <button type="button" className="tech-view-btn" onClick={() => openJob(job)}>
                  View job
                </button>
              </div>
            ))}
              </>
            )}
          </div>

          {/* Right Column: Today at a glance, Time off, Before you leave */}
          <div>
            <div className="tech-widget-card">
              <h3 className="tech-widget-title">Today at a glance</h3>
              <div className="tech-glance-grid">
                <div className="tech-glance-item">
                  <span className="tech-glance-num">{glance.assigned ?? jobs.length}</span>
                  <span className="tech-glance-label">Assigned</span>
                </div>
                <div className="tech-glance-item">
                  <span className="tech-glance-num">{glance.completed ?? 0}</span>
                  <span className="tech-glance-label">Completed</span>
                </div>
                {glance.blocked !== undefined ? (
                  <div className="tech-glance-item">
                    <span className="tech-glance-num">{glance.blocked}</span>
                    <span className="tech-glance-label">Blocked</span>
                  </div>
                ) : null}
              </div>
            </div>

            <div className="tech-widget-card">
              <h3 className="tech-widget-title">Time off</h3>
              {leave.length === 0 ? (
                <p style={{ fontSize: '0.82rem', color: '#64748b', margin: '0 0 12px 0' }}>No upcoming leave.</p>
              ) : (
                <ul style={{ listStyle: 'none', margin: '0 0 12px 0', padding: 0 }}>
                  {leave.map((l) => (
                    <li
                      key={l.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        padding: '8px 0',
                        borderBottom: '1px solid #f1f5f9',
                      }}
                    >
                      <div>
                        <div style={{ fontSize: '0.84rem', fontWeight: 600, color: '#0f172a' }}>
                          {formatDateOnly(l.date)}
                        </div>
                        <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
                          {leaveRangeText(l)}
                          {l.reason ? ` · ${l.reason}` : ''}
                        </div>
                      </div>
                      <ActionButton className="btn btn--outline btn--small" action={() => handleCancelLeave(l.id)}>
                        Cancel
                      </ActionButton>
                    </li>
                  ))}
                </ul>
              )}
              <button type="button" className="tech-contact-link" onClick={() => setLeaveOpen(true)}>
                Request leave
              </button>
            </div>

            <div className="tech-widget-card">
              <h3 className="tech-widget-title">Before you leave</h3>
              {beforeYouLeave.length ? (
                <ul className="tech-checklist">
                  {beforeYouLeave.map((item, i) => (
                    <li key={i} className="tech-checklist-item">• {typeof item === 'string' ? item : item.text || item.label}</li>
                  ))}
                </ul>
              ) : (
                <p className="muted small">Nothing flagged.</p>
              )}
              <button type="button" className="tech-contact-link" onClick={() => setContactOpen(true)}>
                Contact office
              </button>
            </div>

            <div className="tech-widget-card">
              <h3 className="tech-widget-title">My profile</h3>
              <button type="button" className="tech-contact-link" onClick={() => { setPwText(''); setPwOpen(true); }}>
                Change password
              </button>
            </div>

            {!coworkerHidden ? (
              <div className="tech-widget-card">
                <h3 className="tech-widget-title">AI Coworker</h3>
                <p style={{ fontSize: '0.82rem', color: '#64748b', margin: '0 0 12px 0' }}>
                  Ask about your day, log a note or blocker, or just talk it out loud.
                </p>
                <div className="row" style={{ gap: 8 }}>
                  <Button className="btn btn--primary btn--small" onClick={() => { loadCoworkerThreads(); setCoworkerOpen(true); }}>💬 Chat</Button>
                  {!talkHidden ? (
                    <CoworkerVoiceButton
                      startPath="/v1/tech/coworker/voice/session"
                      stopPath="/v1/tech/coworker/voice/session"
                      usagePath="/v1/tech/coworker/voice/usage"
                      threadId={threadId}
                      onThreadId={onVoiceThreadId}
                      renderConfirmation={(confirmation) => <CoworkerConfirmCard confirmation={confirmation} />}
                      renderCall={(call) => <CoworkerCallButton call={call} />}
                      label="Talk"
                    />
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}

      {/* View Job Modal */}
      {activeJobId && (
        <Dialog
          title={jobDetail.data ? `${jobDetail.data.code} · ${jobDetail.data.title}` : 'Job'}
          onClose={closeJobDialog}
        >
          <div style={{ padding: '4px 0' }}>
            {jobDetail.status === 'loading' ? <Spinner /> : null}
            {jobDetail.status === 'error' ? (
              <div className="stack">
                <Note tone="bad" text={jobDetail.error.message} />
                <Button className="btn btn--outline btn--small" onClick={() => fetchJobDetail(activeJobId)}>Retry</Button>
              </div>
            ) : null}

            {jobDetail.status === 'ready' ? (
              <>
                {jobDetail.data.emergency ? (
                  <div className="tech-badge-row" style={{ marginBottom: 10 }}>
                    <span className="tech-badge tech-badge--emergency">Emergency</span>
                  </div>
                ) : null}

                <div className="tech-dialog-row">
                  <span className="tech-dialog-label">Customer</span>
                  <span className="tech-dialog-value">{jobDetail.data.customer_name}</span>
                </div>
                <div className="tech-dialog-row">
                  <span className="tech-dialog-label">Phone</span>
                  <span className="tech-dialog-value">
                    {jobDetail.data.customer_phone ? (
                      <a href={`tel:${jobDetail.data.customer_phone}`} style={{ color: '#0284c7', textDecoration: 'none' }}>
                        {jobDetail.data.customer_phone}
                      </a>
                    ) : '—'}
                  </span>
                </div>
                <div className="tech-dialog-row">
                  <span className="tech-dialog-label">Address</span>
                  <span className="tech-dialog-value">
                    {jobDetail.data.address || '—'}{' '}
                    {mapsHref(jobDetail.data) ? (
                      <a
                        href={mapsHref(jobDetail.data)}
                        target="_blank"
                        rel="noreferrer"
                        style={{ color: '#0284c7', marginLeft: 6, fontSize: '0.8rem' }}
                      >
                        (Directions)
                      </a>
                    ) : null}
                  </span>
                </div>
                {jobDetail.data.access?.notes ? (
                  <div className="tech-dialog-row">
                    <span className="tech-dialog-label">How to get in</span>
                    <span className="tech-dialog-value">{jobDetail.data.access.notes}</span>
                  </div>
                ) : null}
                {jobDetail.data.access?.site_contact ? (
                  <div className="tech-dialog-row">
                    <span className="tech-dialog-label">Who lets you in</span>
                    <span className="tech-dialog-value">{jobDetail.data.access.site_contact}</span>
                  </div>
                ) : null}
                {jobDetail.data.access?.price_told ? (
                  <div className="tech-dialog-row">
                    <span className="tech-dialog-label">Price told on the call</span>
                    <span className="tech-dialog-value">{jobDetail.data.access.price_told} (confirm the exact price before starting)</span>
                  </div>
                ) : null}
                {jobDetail.data.invoice ? (
                  <div className="tech-dialog-row">
                    <span className="tech-dialog-label">Invoice</span>
                    <span className="tech-dialog-value">
                      {jobDetail.data.invoice.number || 'Draft'} · {jobDetail.data.invoice.total} · {jobDetail.data.invoice.status === 'draft' ? 'not sent yet' : jobDetail.data.invoice.status === 'paid' ? 'paid' : 'sent'}
                    </span>
                  </div>
                ) : null}

                {jobDetail.data.address_check?.needs_call ? (
                  <div className="tech-address-banner">
                    <p style={{ margin: '0 0 10px 0' }}>{jobDetail.data.address_check.message}</p>
                    {jobDetail.data.customer_phone ? (
                      <a
                        href={`tel:${jobDetail.data.customer_phone}`}
                        className="btn btn--secondary btn--small"
                        style={{ textDecoration: 'none', display: 'inline-block', marginBottom: 10 }}
                      >
                        Call {jobDetail.data.customer_phone}
                      </a>
                    ) : null}
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#92400e', marginBottom: 4 }}>
                      Address
                    </label>
                    <input
                      type="text"
                      value={addressInput}
                      onChange={(e) => setAddressInput(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '8px 10px',
                        borderRadius: 4,
                        border: '1px solid #fbbf24',
                        fontSize: '0.82rem',
                        boxSizing: 'border-box',
                        marginBottom: 10,
                      }}
                    />
                    <Button className="btn btn--primary btn--small" disabled={actionBusy === 'confirm_address'} onClick={confirmAddress}>
                      {actionBusy === 'confirm_address' ? 'Saving…' : 'I called, address confirmed'}
                    </Button>
                  </div>
                ) : jobDetail.data.address_check?.status === 'confirmed' ? (
                  <Note
                    tone="good"
                    text={`Address confirmed${jobDetail.data.address_check.confirmed_at ? ` · ${formatDateTime(jobDetail.data.address_check.confirmed_at)}` : ''}`}
                  />
                ) : null}

                <div className="tech-dialog-row">
                  <span className="tech-dialog-label">Window</span>
                  <span className="tech-dialog-value">{jobWindowText(jobDetail.data)}</span>
                </div>
                <div className="tech-dialog-row">
                  <span className="tech-dialog-label">Priority</span>
                  <span className={`tech-dialog-value ${isUrgentPriority(jobDetail.data.priority) ? 'tech-job-priority--urgent' : ''}`}>
                    {priorityLabel(jobDetail.data.priority)}
                  </span>
                </div>
                <div className="tech-dialog-row">
                  <span className="tech-dialog-label">Current status</span>
                  <span className="tech-dialog-value">{jobDetail.data.status?.label || jobDetail.data.status?.code || '—'}</span>
                </div>

                {jobDetail.data.description || jobDetail.data.service_notes ? (
                  <div style={{ margin: '14px 0', borderTop: '1px solid #f1f5f9', paddingTop: 12 }}>
                    <div className="tech-dialog-label" style={{ marginBottom: 4 }}>Service Notes</div>
                    {jobDetail.data.description ? (
                      <p style={{ margin: 0, fontSize: '0.85rem', color: '#334155', lineHeight: 1.5 }}>{jobDetail.data.description}</p>
                    ) : null}
                    {jobDetail.data.service_notes ? (
                      <p style={{ margin: '6px 0 0', fontSize: '0.85rem', color: '#334155', lineHeight: 1.5 }}>{jobDetail.data.service_notes}</p>
                    ) : null}
                    {jobDetail.data.notes_count ? (
                      <p className="muted small" style={{ marginTop: 6 }}>{jobDetail.data.notes_count} note{jobDetail.data.notes_count === 1 ? '' : 's'} on file.</p>
                    ) : null}
                  </div>
                ) : null}

                {Array.isArray(jobDetail.data.steps) && jobDetail.data.steps.length ? (
                  <div style={{ margin: '14px 0' }}>
                    <div className="tech-dialog-label" style={{ marginBottom: 4 }}>Steps</div>
                    <ul className="tech-checklist">
                      {jobDetail.data.steps.map((step, i) => (
                        <li key={i} className="tech-checklist-item">
                          • {typeof step === 'string' ? step : step.text || step.label || step.title}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {jobDetail.data.blocker ? (
                  <div className="tech-blocker-box" style={{ margin: '12px 0' }}>
                    <strong>Blocker reported:</strong> {blockerText(jobDetail.data.blocker)}
                  </div>
                ) : null}

                <div style={{ margin: '14px 0', borderTop: '1px solid #f1f5f9', paddingTop: 12 }}>
                  <div className="tech-dialog-label" style={{ marginBottom: 8 }}>Photos</div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,.heic,.heif"
                    style={{ display: 'none' }}
                    onChange={onPhotoFileChosen}
                  />
                  <input
                    type="text"
                    placeholder="Caption (optional)"
                    value={uploadCaption}
                    onChange={(e) => setUploadCaption(e.target.value)}
                    style={{ width: '100%', padding: '7px 10px', borderRadius: 4, border: '1px solid #cbd5e1', fontSize: '0.8rem', boxSizing: 'border-box', marginBottom: 8 }}
                  />
                  <div className="row wrap" style={{ gap: 8, marginBottom: 10 }}>
                    {PHOTO_KINDS.map((kind) => (
                      <Button
                        key={kind}
                        className="btn btn--outline btn--small"
                        disabled={uploadingKind !== null}
                        onClick={() => chooseFileFor(kind)}
                      >
                        {uploadingKind === kind ? 'Uploading…' : `${PHOTO_KIND_LABEL[kind]} photo`}
                      </Button>
                    ))}
                  </div>

                  {pendingPhotoCount > 0 ? (
                    <p className="muted small" style={{ margin: '0 0 8px 0' }}>
                      {pendingPhotoCount} photo{pendingPhotoCount === 1 ? '' : 's'} waiting to upload
                    </p>
                  ) : null}

                  {jobPhotos.status === 'loading' ? <Spinner /> : null}
                  {jobPhotos.status === 'error' ? <Note tone="bad" text={jobPhotos.error.message} /> : null}
                  {jobPhotos.status === 'ready' && !jobPhotos.photos.length ? (
                    <p className="muted small">No photos yet.</p>
                  ) : null}
                  {jobPhotos.status === 'ready' && jobPhotos.photos.length ? PHOTO_KINDS.map((kind) => {
                    const items = jobPhotos.photos.filter((p) => p.kind === kind);
                    if (!items.length) return null;
                    return (
                      <div key={kind} style={{ marginBottom: 8 }}>
                        <small className="muted">{PHOTO_KIND_LABEL[kind]}</small>
                        <div className="row wrap" style={{ gap: 8, marginTop: 4 }}>
                          {items.map((p) => (
                            <div key={p.id} style={{ position: 'relative' }}>
                              <a href={p.url} target="_blank" rel="noreferrer">
                                <img
                                  src={p.url}
                                  alt={p.caption || kind}
                                  style={{ width: 72, height: 72, objectFit: 'cover', borderRadius: 4, border: '1px solid #e2e8f0', display: 'block' }}
                                />
                              </a>
                              <button
                                type="button"
                                title="Remove photo"
                                onClick={() => removePhoto(p.id)}
                                style={{ position: 'absolute', top: -6, right: -6, width: 20, height: 20, borderRadius: '50%', border: 'none', background: '#ef4444', color: '#fff', fontSize: 11, cursor: 'pointer', lineHeight: '20px' }}
                              >×</button>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  }) : null}
                </div>

                {!voiceActionsHidden ? (
                <div style={{ margin: '14px 0', borderTop: '1px solid #f1f5f9', paddingTop: 12 }}>
                  <div className="tech-dialog-label" style={{ marginBottom: 8 }}>Voice actions</div>
                  {!voiceProposal ? (
                    <VoiceComposer
                      path="/v1/tech/voice-notes/transcribe"
                      placeholder="e.g. On my way, should be there in ten minutes"
                      submitLabel="Suggest actions"
                      onSubmit={proposeVoiceActions}
                    />
                  ) : (
                    <div className="stack">
                      {voiceProposal.actions.map((a) => (
                        <div key={a.id} style={{ marginBottom: 8 }}>
                          <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: '0.85rem', color: '#334155' }}>
                            <input type="checkbox" checked={a.checked} onChange={() => toggleVoiceAction(a.id)} style={{ marginTop: 3 }} />
                            <span>{a.label}</span>
                          </label>
                          {(a.type === 'note' || a.type === 'blocker') && a.checked ? (
                            <textarea
                              rows={2}
                              value={a.text}
                              onChange={(e) => editVoiceActionText(a.id, e.target.value)}
                              style={{ width: '100%', marginTop: 4, padding: '7px 10px', borderRadius: 4, border: '1px solid #cbd5e1', fontSize: '0.8rem', boxSizing: 'border-box', fontFamily: 'inherit', resize: 'vertical' }}
                            />
                          ) : null}
                        </div>
                      ))}
                      {voiceProposal.warnings.map((w, i) => <p key={i} className="muted small">{w}</p>)}
                      <div className="row" style={{ gap: 8 }}>
                        <Button className="btn btn--primary btn--small" disabled={voiceConfirmBusy} onClick={confirmVoiceActions}>
                          {voiceConfirmBusy ? 'Saving…' : 'Confirm'}
                        </Button>
                        <Button className="btn btn--outline btn--small" onClick={() => setVoiceProposal(null)}>Cancel</Button>
                      </div>
                    </div>
                  )}
                  {voiceResults ? (
                    <div className="stack" style={{ marginTop: 8 }}>
                      {voiceResults.results.map((r) => (
                        r.status === 'applied' || r.status === 'already' ? (
                          <Note key={r.id} tone="good" text={`${voiceActionTypeLabel(r.type)}: done`} />
                        ) : r.status === 'in_progress' ? (
                          <Note key={r.id} tone="warn" text="Still saving, check again in a moment." />
                        ) : (
                          <Note key={r.id} tone="bad" text={r.reason || 'Could not apply.'} />
                        )
                      ))}
                    </div>
                  ) : null}
                </div>
                ) : null}

                {jobSheet.status === 'ready' ? (
                  <div style={{ margin: '14px 0', borderTop: '1px solid #f1f5f9', paddingTop: 12 }}>
                    <div className="tech-dialog-label" style={{ marginBottom: 8 }}>Job sheet</div>

                    {jobSheet.data.status === 'draft' && jobSheet.data.office_note ? (
                      <Note tone="warn" text={`The office sent this back: ${jobSheet.data.office_note}`} />
                    ) : null}

                    {jobSheet.data.status !== 'draft' ? (
                      <>
                        <Note tone="good" text={jobSheet.data.status === 'ready' ? 'Sent to the office.' : `Status: ${jobSheet.data.status}.`} />
                        <ul className="tech-checklist" style={{ marginTop: 8 }}>
                          {jobSheet.data.lines.map((l, i) => (
                            <li key={i} className="tech-checklist-item">• {l.description} × {l.quantity}</li>
                          ))}
                        </ul>
                        <p style={{ fontWeight: 600, marginTop: 8 }}>{jobSheet.data.total}</p>
                      </>
                    ) : (
                      <>
                        {sheetItems.map((it) => (
                          <div key={it.item_id} className="row" style={{ gap: 8, alignItems: 'center', marginBottom: 6 }}>
                            <span style={{ flex: 1, fontSize: '0.82rem' }}>{it.description}{it.code ? ` (${it.code})` : ''}</span>
                            <input
                              type="text"
                              inputMode="decimal"
                              value={it.quantity}
                              onChange={(e) => updateSheetItemQty(it.item_id, e.target.value)}
                              style={{ width: 56, padding: '5px 6px', borderRadius: 4, border: '1px solid #cbd5e1', fontSize: '0.8rem' }}
                            />
                            <Button className="btn btn--ghost btn--small" onClick={() => removeSheetItem(it.item_id)}>Remove</Button>
                          </div>
                        ))}

                        {sheetCustomLines.map((l, i) => (
                          <div key={i} className="row" style={{ gap: 8, alignItems: 'center', marginBottom: 6 }}>
                            <input
                              type="text"
                              placeholder="Description"
                              value={l.description}
                              onChange={(e) => updateCustomLine(i, { description: e.target.value })}
                              style={{ flex: 1, padding: '5px 8px', borderRadius: 4, border: '1px solid #cbd5e1', fontSize: '0.8rem' }}
                            />
                            <input
                              type="text"
                              inputMode="decimal"
                              value={l.quantity}
                              onChange={(e) => updateCustomLine(i, { quantity: e.target.value })}
                              style={{ width: 48, padding: '5px 6px', borderRadius: 4, border: '1px solid #cbd5e1', fontSize: '0.8rem' }}
                            />
                            <input
                              type="text"
                              inputMode="decimal"
                              placeholder="Price"
                              value={l.price}
                              onChange={(e) => updateCustomLine(i, { price: e.target.value })}
                              style={{ width: 64, padding: '5px 6px', borderRadius: 4, border: '1px solid #cbd5e1', fontSize: '0.8rem' }}
                            />
                            <Button className="btn btn--ghost btn--small" onClick={() => removeCustomLine(i)}>Remove</Button>
                          </div>
                        ))}
                        {sheetCustomLines.length ? <p className="muted small">The office will check custom-line prices.</p> : null}
                        <Button className="btn btn--outline btn--small" onClick={addCustomLine} style={{ marginBottom: 10 }}>+ Add a custom line</Button>

                        <form onSubmit={searchPriceBook} className="row" style={{ gap: 8, marginBottom: 8 }}>
                          <input
                            type="text"
                            placeholder="Search the price book…"
                            value={priceBookQuery}
                            onChange={(e) => setPriceBookQuery(e.target.value)}
                            style={{ flex: 1, padding: '7px 10px', borderRadius: 4, border: '1px solid #cbd5e1', fontSize: '0.82rem', boxSizing: 'border-box' }}
                          />
                          <Button className="btn btn--outline btn--small" type="submit">Search</Button>
                        </form>
                        {priceBookResults.length ? (
                          <div className="stack" style={{ marginBottom: 10 }}>
                            {priceBookResults.map((item) => (
                              <div key={item.id} className="row" style={{ gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
                                <span style={{ fontSize: '0.82rem' }}>{item.name} · {item.price}</span>
                                <Button className="btn btn--outline btn--small" onClick={() => addSheetItem(item)}>Add</Button>
                              </div>
                            ))}
                          </div>
                        ) : null}

                        {sheetFindHidden ? null : !sheetVoiceProposal ? (
                          <VoiceComposer
                            path="/v1/tech/voice-notes/transcribe"
                            placeholder="e.g. Two capacitors and an hour of labour"
                            submitLabel="Find items"
                            onSubmit={proposeSheetVoiceItems}
                          />
                        ) : (
                          <div className="stack">
                            {sheetVoiceProposal.items.map((it, i) => (
                              <div key={i} style={{ marginBottom: 6 }}>
                                {it.status === 'not_found' ? (
                                  <p className="muted small">"{it.said}" - not in the price book.</p>
                                ) : (
                                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.82rem' }}>
                                    <input type="checkbox" checked={it.checked} onChange={() => toggleSheetVoiceItem(i)} />
                                    {it.status === 'choose' ? (
                                      <select
                                        value={it.chosenItem?.id || ''}
                                        onChange={(e) => chooseSheetVoiceItem(i, (it.choices.find((c) => c.item.id === e.target.value) || {}).item || null)}
                                        style={{ padding: '5px 6px', borderRadius: 4, border: '1px solid #cbd5e1', fontSize: '0.8rem' }}
                                      >
                                        {it.choices.map((c) => <option key={c.item.id} value={c.item.id}>{c.item.name} · {c.item.price}</option>)}
                                      </select>
                                    ) : (
                                      <span>{it.chosenItem?.name} · {it.chosenItem?.price}</span>
                                    )}
                                    <input
                                      type="text"
                                      inputMode="decimal"
                                      value={it.quantity}
                                      onChange={(e) => editSheetVoiceQty(i, e.target.value)}
                                      style={{ width: 48, padding: '5px 6px', borderRadius: 4, border: '1px solid #cbd5e1', fontSize: '0.8rem' }}
                                    />
                                  </label>
                                )}
                              </div>
                            ))}
                            <div className="row" style={{ gap: 8 }}>
                              <Button className="btn btn--primary btn--small" onClick={mergeSheetVoiceItems}>Add ticked items</Button>
                              <Button className="btn btn--outline btn--small" onClick={() => setSheetVoiceProposal(null)}>Cancel</Button>
                            </div>
                          </div>
                        )}

                        <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, fontSize: '0.82rem' }}>
                          <input type="checkbox" checked={sheetNoCharge} onChange={(e) => setSheetNoCharge(e.target.checked)} />
                          Nothing to charge (warranty, callback…)
                        </label>
                        {sheetNoCharge ? (
                          <textarea
                            rows={2}
                            placeholder="Reason"
                            value={sheetNoChargeReason}
                            onChange={(e) => setSheetNoChargeReason(e.target.value)}
                            style={{ width: '100%', marginTop: 4, padding: '7px 10px', borderRadius: 4, border: '1px solid #cbd5e1', fontSize: '0.8rem', boxSizing: 'border-box', fontFamily: 'inherit', resize: 'vertical' }}
                          />
                        ) : null}

                        <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', margin: '10px 0 6px' }}>
                          Note for the office (customer doesn't see this)
                        </label>
                        <textarea
                          rows={2}
                          value={sheetNote}
                          onChange={(e) => setSheetNote(e.target.value)}
                          style={{ width: '100%', padding: '7px 10px', borderRadius: 4, border: '1px solid #cbd5e1', fontSize: '0.8rem', boxSizing: 'border-box', fontFamily: 'inherit', resize: 'vertical' }}
                        />

                        <p style={{ fontWeight: 600, marginTop: 10 }}>{jobSheet.data.total}</p>
                        {jobSheet.data.needs_new_approval ? <Note tone="warn" text="Changing this means the customer must approve again." /> : null}

                        <div className="row" style={{ gap: 8, marginTop: 8 }}>
                          <Button className="btn btn--primary btn--small" disabled={sheetSaving} onClick={saveSheet}>{sheetSaving ? 'Saving…' : 'Save job sheet'}</Button>
                        </div>
                      </>
                    )}

                    {jobSheet.data.status === 'draft' ? (
                      <div style={{ marginTop: 14, borderTop: '1px solid #f1f5f9', paddingTop: 12 }}>
                        {jobSheet.data.customer_approval && jobSheet.data.customer_approval.still_valid ? (
                          <Note tone="good" text={`Approved by ${jobSheet.data.customer_approval.name} · ${formatDateTime(jobSheet.data.customer_approval.at)}`} />
                        ) : (
                          <>
                            <Button className="btn btn--outline btn--small" onClick={() => setCustomerViewOpen((v) => !v)}>
                              {customerViewOpen ? 'Hide customer approval' : 'Customer approves on this phone'}
                            </Button>
                            {customerViewOpen ? (
                              <div style={{ marginTop: 10, padding: 14, border: '1px solid #e2e8f0', borderRadius: 6, background: '#f8fafc' }}>
                                <ul className="tech-checklist">
                                  {jobSheet.data.lines.map((l, i) => (
                                    <li key={i} className="tech-checklist-item" style={{ fontSize: '1rem' }}>• {l.description} × {l.quantity}</li>
                                  ))}
                                </ul>
                                <p style={{ fontWeight: 700, fontSize: '1.1rem' }}>{jobSheet.data.total}</p>
                                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: 6 }}>Type your name to approve</label>
                                <input
                                  type="text"
                                  minLength={2}
                                  maxLength={120}
                                  value={approveName}
                                  onChange={(e) => setApproveName(e.target.value)}
                                  style={{ width: '100%', padding: '10px', borderRadius: 4, border: '1px solid #cbd5e1', fontSize: '0.95rem', boxSizing: 'border-box', marginBottom: 8 }}
                                />
                                <Button className="btn btn--primary" disabled={approveBusy} onClick={approveSheetAsCustomer}>
                                  {approveBusy ? 'Approving…' : 'Approve'}
                                </Button>
                              </div>
                            ) : null}
                          </>
                        )}
                      </div>
                    ) : null}

                    {jobSheet.data.status === 'draft' ? (
                      <div style={{ marginTop: 12 }}>
                        <Button className="btn btn--secondary btn--small" disabled={submitOfficeBusy} onClick={handleSendToOffice}>Send to office</Button>
                        {submitReasonOpen ? (
                          <div style={{ marginTop: 8 }}>
                            <p className="muted small">The customer has not approved on site. Say why, so the office knows.</p>
                            <textarea
                              rows={2}
                              maxLength={300}
                              placeholder="e.g. Customer not home"
                              value={submitReason}
                              onChange={(e) => setSubmitReason(e.target.value)}
                              style={{ width: '100%', padding: '7px 10px', borderRadius: 4, border: '1px solid #cbd5e1', fontSize: '0.8rem', boxSizing: 'border-box', fontFamily: 'inherit', resize: 'vertical' }}
                            />
                            <div className="row" style={{ gap: 8, marginTop: 6 }}>
                              <Button className="btn btn--primary btn--small" disabled={submitOfficeBusy || !submitReason.trim()} onClick={() => submitSheetToOffice(submitReason.trim())}>
                                Send anyway
                              </Button>
                              <Button className="btn btn--outline btn--small" onClick={() => setSubmitReasonOpen(false)}>Cancel</Button>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                ) : jobSheet.status === 'error' ? (
                  <div style={{ margin: '14px 0' }}><Note tone="bad" text={jobSheet.error.message} /></div>
                ) : null}

                <div style={{ margin: '14px 0' }}>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: 6 }}>
                    Add a note (optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Waiting for capacitor, customer not home..."
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '8px 10px',
                      borderRadius: 4,
                      border: '1px solid #cbd5e1',
                      fontSize: '0.82rem',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>

                <div className="tech-dialog-actions">
                  {(jobDetail.data.actions || []).map((action) => {
                    const code = actionCode(action);
                    const blocked = action?.allowed === false;

                    if (isServiceNotesAction(action)) {
                      return (
                        <div key={code} className="tech-action-wrap">
                          <Button
                            className="btn btn--small btn--secondary"
                            disabled={actionBusy !== null || blocked}
                            onClick={() => { setNotesEditText(jobDetail.data.service_notes || ''); setNotesEditOpen((v) => !v); }}
                          >
                            {jobDetail.data.service_notes ? 'Edit service notes' : 'Add service notes'}
                          </Button>
                          {blocked && action?.why_not ? <p className="muted small tech-action-why-not">{action.why_not}</p> : null}
                          {notesEditOpen ? (
                            <div style={{ marginTop: 6 }}>
                              <textarea
                                rows={3}
                                value={notesEditText}
                                onChange={(e) => setNotesEditText(e.target.value)}
                                placeholder="Service notes for this job"
                                style={{ width: '100%', padding: '7px 10px', borderRadius: 4, border: '1px solid #cbd5e1', fontSize: '0.8rem', boxSizing: 'border-box', fontFamily: 'inherit', resize: 'vertical' }}
                              />
                              <div className="row" style={{ gap: 8, marginTop: 6 }}>
                                <Button
                                  className="btn btn--primary btn--small"
                                  disabled={actionBusy !== null}
                                  onClick={async () => { if (await handleAction(action, { text: notesEditText.trim() })) setNotesEditOpen(false); }}
                                >
                                  Save notes
                                </Button>
                                <Button className="btn btn--outline btn--small" onClick={() => setNotesEditOpen(false)}>Cancel</Button>
                              </div>
                            </div>
                          ) : null}
                        </div>
                      );
                    }

                    if (isBlockerAction(action)) {
                      return (
                        <div key={code} className="tech-action-wrap">
                          <Button
                            className="btn btn--small btn--secondary"
                            disabled={actionBusy !== null || blocked}
                            onClick={() => { setBlockerEditText(blockerText(jobDetail.data.blocker)); setBlockerEditOpen((v) => !v); }}
                          >
                            {jobDetail.data.blocker ? 'Update blocker' : 'Report a blocker'}
                          </Button>
                          {blocked && action?.why_not ? <p className="muted small tech-action-why-not">{action.why_not}</p> : null}
                          {blockerEditOpen ? (
                            <div style={{ marginTop: 6 }}>
                              <textarea
                                rows={2}
                                value={blockerEditText}
                                onChange={(e) => setBlockerEditText(e.target.value)}
                                placeholder="What is preventing the job"
                                style={{ width: '100%', padding: '7px 10px', borderRadius: 4, border: '1px solid #cbd5e1', fontSize: '0.8rem', boxSizing: 'border-box', fontFamily: 'inherit', resize: 'vertical' }}
                              />
                              <div className="row" style={{ gap: 8, marginTop: 6 }}>
                                <Button
                                  className="btn btn--primary btn--small"
                                  disabled={actionBusy !== null || !blockerEditText.trim()}
                                  onClick={async () => { if (await handleAction(action, { text: blockerEditText.trim() })) setBlockerEditOpen(false); }}
                                >
                                  Save
                                </Button>
                                <Button className="btn btn--outline btn--small" onClick={() => setBlockerEditOpen(false)}>Cancel</Button>
                              </div>
                            </div>
                          ) : null}
                        </div>
                      );
                    }

                    if (isExtensionAction(action)) {
                      return (
                        <div key={code} className="tech-action-wrap">
                          <Button
                            className="btn btn--small btn--secondary"
                            disabled={actionBusy !== null || blocked}
                            onClick={() => setExtensionOpen((v) => !v)}
                          >
                            Extend job time
                          </Button>
                          {blocked && action?.why_not ? <p className="muted small tech-action-why-not">{action.why_not}</p> : null}
                          {extensionOpen ? (
                            <div style={{ marginTop: 6 }}>
                              <select
                                value={extensionMinutes}
                                onChange={(e) => setExtensionMinutes(Number(e.target.value))}
                                style={{ width: '100%', padding: '7px 10px', borderRadius: 4, border: '1px solid #cbd5e1', fontSize: '0.8rem', boxSizing: 'border-box', marginBottom: 6 }}
                              >
                                <option value={15}>15 minutes</option>
                                <option value={30}>30 minutes</option>
                                <option value={60}>60 minutes</option>
                                <option value={90}>90 minutes</option>
                                <option value={120}>120 minutes</option>
                              </select>
                              <textarea
                                rows={2}
                                maxLength={300}
                                value={extensionReason}
                                onChange={(e) => setExtensionReason(e.target.value)}
                                placeholder="Why more time is needed"
                                style={{ width: '100%', padding: '7px 10px', borderRadius: 4, border: '1px solid #cbd5e1', fontSize: '0.8rem', boxSizing: 'border-box', fontFamily: 'inherit', resize: 'vertical' }}
                              />
                              <div className="row" style={{ gap: 8, marginTop: 6 }}>
                                <Button
                                  className="btn btn--primary btn--small"
                                  disabled={actionBusy !== null || !extensionReason.trim()}
                                  onClick={async () => {
                                    if (await handleAction(action, { minutes: extensionMinutes, reason: extensionReason.trim() })) {
                                      setExtensionOpen(false);
                                      setExtensionReason('');
                                    }
                                  }}
                                >
                                  Request extension
                                </Button>
                                <Button className="btn btn--outline btn--small" onClick={() => setExtensionOpen(false)}>Cancel</Button>
                              </div>
                            </div>
                          ) : null}
                        </div>
                      );
                    }

                    // While the photo list is still loading, whether a before/after photo exists is
                    // unknown - don't guess "Take a photo" from an empty list that just hasn't loaded yet.
                    const photosLoaded = jobPhotos.status === 'ready';
                    const hasBefore = photosLoaded && jobPhotos.photos.some((p) => p.kind === 'before');
                    const hasAfter = photosLoaded && jobPhotos.photos.some((p) => p.kind === 'after');
                    const photoKind = photoStepKind(action);
                    const needsPhoto = photosLoaded && session.photosRequired && photoKind != null
                      && ((photoKind === 'before' && !hasBefore) || (photoKind === 'after' && !hasAfter));
                    const label = needsPhoto
                      ? (photoKind === 'before' ? 'Take a before photo' : 'Take an after photo')
                      : actionLabel(action);
                    // A 409 can reveal a photo is needed even when needsPhoto's own up-front guess
                    // (from session.photosRequired, only known as of sign-in) said otherwise - once
                    // that happens, the reason link/box must still show, not just the error toast.
                    const photoReasonAvailable = needsPhoto || photoReasonFor === code;
                    return (
                      <div key={code} className="tech-action-wrap">
                        <Button
                          className={`btn btn--small ${photoKind === 'after' ? 'btn--primary' : 'btn--secondary'}`}
                          disabled={actionBusy !== null || blocked}
                          onClick={() => (needsPhoto ? chooseFileForStep(action, photoKind) : handleAction(action))}
                        >
                          {actionBusy === code ? 'Saving…' : label}
                        </Button>
                        {blocked && action?.why_not ? (
                          <p className="muted small tech-action-why-not">{action.why_not}</p>
                        ) : null}
                        {photoReasonAvailable ? (
                          <div style={{ marginTop: 4 }}>
                            <button
                              type="button"
                              className="tech-contact-link"
                              style={{ fontSize: '0.78rem' }}
                              onClick={() => setPhotoReasonFor((v) => (v === code ? null : code))}
                            >
                              I can't take a photo
                            </button>
                            {photoReasonFor === code ? (
                              <div style={{ marginTop: 6 }}>
                                <textarea
                                  rows={2}
                                  maxLength={200}
                                  value={photoReasonText}
                                  onChange={(e) => setPhotoReasonText(e.target.value)}
                                  placeholder="Why a photo isn't possible"
                                  style={{ width: '100%', padding: '7px 10px', borderRadius: 4, border: '1px solid #cbd5e1', fontSize: '0.8rem', boxSizing: 'border-box', fontFamily: 'inherit', resize: 'vertical' }}
                                />
                                <div className="row" style={{ gap: 8, marginTop: 6 }}>
                                  <Button
                                    className="btn btn--primary btn--small"
                                    disabled={actionBusy !== null || !photoReasonText.trim()}
                                    onClick={() => handleAction(action, { photo_reason: photoReasonText.trim() })}
                                  >
                                    Continue without a photo
                                  </Button>
                                  <Button
                                    className="btn btn--outline btn--small"
                                    onClick={() => { setPhotoReasonFor(null); setPhotoReasonText(''); }}
                                  >
                                    Cancel
                                  </Button>
                                </div>
                              </div>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                  {!jobDetail.data.actions?.length ? (
                    <p className="muted small">No actions available for this job right now.</p>
                  ) : null}
                </div>
              </>
            ) : null}
          </div>
        </Dialog>
      )}

      {/* Request Leave Modal */}
      {leaveOpen && (
        <Dialog title="Request leave" onClose={() => setLeaveOpen(false)}>
          <form onSubmit={handleSubmitLeave}>
            <div style={{ padding: '4px 0' }}>
              <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: 6 }}>
                Date
              </label>
              <input
                type="date"
                value={leaveForm.date}
                onChange={(e) => setLeaveForm((f) => ({ ...f, date: e.target.value }))}
                style={{
                  width: '100%',
                  padding: '8px 10px',
                  borderRadius: 4,
                  border: '1px solid #cbd5e1',
                  fontSize: '0.82rem',
                  marginBottom: 12,
                  boxSizing: 'border-box',
                }}
              />

              <div style={{ display: 'flex', gap: 10, marginBottom: 6 }}>
                <div style={{ flex: 1 }}>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: 6 }}>
                    From (optional)
                  </label>
                  <input
                    type="time"
                    value={leaveForm.from_time}
                    onChange={(e) => setLeaveForm((f) => ({ ...f, from_time: e.target.value }))}
                    style={{
                      width: '100%',
                      padding: '8px 10px',
                      borderRadius: 4,
                      border: '1px solid #cbd5e1',
                      fontSize: '0.82rem',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>
                <div style={{ flex: 1 }}>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: 6 }}>
                    To (optional)
                  </label>
                  <input
                    type="time"
                    value={leaveForm.to_time}
                    onChange={(e) => setLeaveForm((f) => ({ ...f, to_time: e.target.value }))}
                    style={{
                      width: '100%',
                      padding: '8px 10px',
                      borderRadius: 4,
                      border: '1px solid #cbd5e1',
                      fontSize: '0.82rem',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>
              </div>
              <p style={{ fontSize: '0.76rem', color: '#64748b', margin: '0 0 12px 0' }}>
                Leave both times blank for the whole working day. Give both times or neither.
              </p>

              <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: 6 }}>
                Reason
              </label>
              <input
                type="text"
                maxLength={200}
                placeholder="e.g. Dentist appointment"
                value={leaveForm.reason}
                onChange={(e) => setLeaveForm((f) => ({ ...f, reason: e.target.value }))}
                style={{
                  width: '100%',
                  padding: '8px 10px',
                  borderRadius: 4,
                  border: '1px solid #cbd5e1',
                  fontSize: '0.82rem',
                  marginBottom: 8,
                  boxSizing: 'border-box',
                }}
              />

              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
                <Button
                  className="btn btn--outline btn--small"
                  onClick={() => {
                    setLeaveOpen(false);
                    setLeaveForm(EMPTY_LEAVE_FORM);
                  }}
                >
                  Cancel
                </Button>
                <Button className="btn btn--primary btn--small" type="submit" disabled={leaveSubmitting}>
                  {leaveSubmitting ? 'Saving…' : 'Submit leave'}
                </Button>
              </div>
            </div>
          </form>
        </Dialog>
      )}

      {/* Contact Office Modal */}
      {pwOpen && (
        <Dialog title="Change password" onClose={() => setPwOpen(false)}>
          <div style={{ padding: '4px 0' }}>
            <p style={{ fontSize: '0.85rem', color: '#64748b', margin: '0 0 14px 0' }}>
              Every other session of yours ends. This browser stays signed in.
            </p>
            <form onSubmit={submitPasswordChange} className="stack">
              <div className="field">
                <label htmlFor="techPwCurrent">Current password</label>
                <input id="techPwCurrent" type="password" autoComplete="current-password" required value={pwCurrent} onChange={(e) => setPwCurrent(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="techPwNext">New password</label>
                <input id="techPwNext" type="password" autoComplete="new-password" required minLength={8} maxLength={128} value={pwNext} onChange={(e) => setPwNext(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="techPwConfirm">New password again</label>
                <input id="techPwConfirm" type="password" autoComplete="new-password" required minLength={8} maxLength={128} value={pwConfirm} onChange={(e) => setPwConfirm(e.target.value)} />
              </div>
              {pwText ? <p role="alert" style={{ margin: 0, color: /changed/i.test(pwText) ? '#16a34a' : '#b91c1c' }}>{pwText}</p> : null}
              <div className="right">
                <Button className="btn btn--primary btn--small" type="submit" disabled={pwBusy}>{pwBusy ? 'Changing…' : 'Change password'}</Button>
              </div>
            </form>
          </div>
        </Dialog>
      )}

      {contactOpen && (
        <Dialog title="Contact Dispatch Office" onClose={() => setContactOpen(false)}>
          <div style={{ padding: '4px 0' }}>
            <p style={{ fontSize: '0.88rem', color: '#475569', margin: '0 0 16px 0' }}>
              Direct line to dispatch for parts assistance, schedule revisions, or customer updates.
            </p>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '12px 14px',
                background: '#f8fafc',
                borderRadius: 6,
                border: '1px solid #e2e8f0',
                marginBottom: 16,
              }}
            >
              <div>
                <div style={{ fontSize: '0.88rem', fontWeight: 600, color: '#0f172a' }}>
                  Dispatch Direct
                </div>
                <div style={{ fontSize: '0.8rem', color: '#64748b' }}>(512) 555-0199</div>
              </div>
              <a
                href="tel:5125550199"
                className="btn btn--primary btn--small"
                style={{ textDecoration: 'none' }}
              >
                Call Office
              </a>
            </div>

            <form onSubmit={handleSendOfficeNote}>
              <label
                style={{
                  display: 'block',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  color: '#334155',
                  marginBottom: 6,
                }}
              >
                Send quick note to dispatch
              </label>
              <textarea
                rows={3}
                style={{
                  width: '100%',
                  padding: '8px 10px',
                  borderRadius: 6,
                  border: '1px solid #cbd5e1',
                  fontSize: '0.85rem',
                  fontFamily: 'inherit',
                  boxSizing: 'border-box',
                  resize: 'vertical',
                }}
                placeholder="e.g. Need office to call Sarah Mitchell before arrival..."
                value={officeMsg}
                onChange={(e) => setOfficeMsg(e.target.value)}
              />
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'flex-end',
                  gap: 8,
                  marginTop: 12,
                }}
              >
                <Button
                  className="btn btn--outline btn--small"
                  onClick={() => setContactOpen(false)}
                >
                  Cancel
                </Button>
                <Button className="btn btn--primary btn--small" type="submit">
                  Send note
                </Button>
              </div>
            </form>
          </div>
        </Dialog>
      )}

      {/* AI Coworker: typed chat */}
      {coworkerOpen && (
        <Dialog title="AI Coworker" onClose={() => setCoworkerOpen(false)}>
          <div className="stack">
            <div className="row wrap" style={{ gap: 8, marginBottom: 10, justifyContent: 'space-between' }}>
              <div className="row wrap" style={{ gap: 8 }}>
                {COWORKER_SUGGESTIONS.map((s) => (
                  <Button key={s} className="btn btn--outline btn--small" disabled={coworkerBusy} onClick={() => sendCoworkerMessage(s)}>
                    {s}
                  </Button>
                ))}
              </div>
              {threadId || coworkerMessages.length ? (
                <Button className="btn btn--ghost btn--small" disabled={coworkerBusy} onClick={startNewCoworkerChat}>New chat</Button>
              ) : null}
            </div>

            <div style={{ maxHeight: 360, overflowY: 'auto', marginBottom: 10 }}>
              {coworkerMessages.length === 0 ? (
                <p className="muted small">Ask anything about your day, or tap a suggestion above.</p>
              ) : null}
              {coworkerMessages.map((m) => (
                <div key={m.id} className={`agent-banner coworker-turn coworker-turn--${m.role}`}>
                  <strong>{m.role === 'user' ? 'You' : 'Assistant'}: </strong>
                  <span>{m.text}</span>
                  {m.tech_call ? <div style={{ marginTop: 6 }}><CoworkerCallButton call={m.tech_call} /></div> : null}
                  {m.confirmation ? <div style={{ marginTop: 6 }}><CoworkerConfirmCard confirmation={m.confirmation} /></div> : null}
                </div>
              ))}
              {coworkerBusy ? <Spinner /> : null}
            </div>

            <form onSubmit={handleCoworkerSubmit} className="row" style={{ gap: 8 }}>
              <input
                type="text"
                maxLength={2000}
                placeholder="Ask the AI coworker…"
                value={coworkerInput}
                onChange={(e) => setCoworkerInput(e.target.value)}
                style={{ flex: 1, padding: '8px 10px', borderRadius: 4, border: '1px solid #cbd5e1', fontSize: '0.82rem', boxSizing: 'border-box' }}
              />
              <Button className="btn btn--primary btn--small" type="submit" disabled={coworkerBusy || !coworkerInput.trim()}>
                {coworkerBusy ? 'Sending…' : 'Send'}
              </Button>
            </form>

            <details className="coworker-history" open={coworkerThreads.length > 0}>
              <summary>Past chats {coworkerThreads.length ? `(${coworkerThreads.length})` : ''}</summary>
              {coworkerHistoryError ? (
                <div className="stack" style={{ gap: 8 }}>
                  <Note tone="bad" text={coworkerHistoryError.message} />
                  <Button className="btn btn--outline btn--small" onClick={loadCoworkerThreads}>Retry</Button>
                </div>
              ) : coworkerThreads.length ? (
                <div className="coworker-history-list">
                  {coworkerThreads.map((t) => (
                    <button
                      type="button"
                      key={t.id}
                      className={`chat-thread-item ${t.id === threadId ? 'chat-thread-item--active' : ''}`}
                      onClick={() => openCoworkerThread(t.id)}
                    >
                      <span className="chat-thread-title">{t.title || 'Untitled conversation'}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="muted small">No past chats yet.</p>
              )}
            </details>
          </div>
        </Dialog>
      )}
    </div>
  );
}
