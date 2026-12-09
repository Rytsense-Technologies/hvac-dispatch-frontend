// Technician portal (/tech): the signed-in technician's own day, from the technician-only APIs
// (/v1/tech/*). These never see another technician's jobs - a wrong id just 404s.
import { useState, useEffect, useRef } from 'react';
import { api, setCsrf } from '../lib/api.js';
import { session } from '../lib/session.js';
import { formatDateTime, formatTime, formatDay, leaveRangeText, summarizeLeaveResult } from '../lib/format.js';
import { toast, Dialog, Button, ActionButton, Spinner, Note } from '../components/index.js';

const PHOTO_KINDS = ['before', 'after', 'other'];
const PHOTO_KIND_LABEL = { before: 'Before', after: 'After', other: 'Other' };
const MAX_PHOTO_BYTES = 8 * 1024 * 1024;

const EMPTY_LEAVE_FORM = { date: '', from_time: '', to_time: '', reason: '' };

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

export default function TechPortal() {
  const [today, setToday] = useState({ status: 'loading', data: null, error: null });
  const [onDuty, setOnDuty] = useState(null);
  const [workStatus, setWorkStatus] = useState(null);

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
  // Offline uploads kept in memory only (lost on reload); flushed once the browser reports 'online'.
  const pendingUploadsRef = useRef([]);
  const syncPendingPhotoCount = () => setPendingPhotoCount(pendingUploadsRef.current.length);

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

  // Report live location while actually working, so the office map shows where this technician is.
  const isWorkingNow = workStatus ? workStatus.working_now : !!onDuty;
  useEffect(() => {
    if (!isWorkingNow || !('geolocation' in navigator)) return undefined;

    let cancelled = false;
    const sendPosition = () => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (cancelled) return;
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
        () => {
          // Location permission denied or unavailable; skip silently until the next tick.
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
  }, [isWorkingNow]);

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
    // Re-fetch fresh every time a job is opened, not just the first time - a signed S3 photo url
    // is only good for 5 minutes, so a stale cached list could show links that no longer work.
    fetchJobDetail(job.id);
    fetchJobPhotos(job.id);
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
        toast('Offline - this photo will upload once you are back online.', 'bad');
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
          if (error.status === 0) break; // still offline; try again on the next 'online' event
          // Any other failure (409, 413, 415...) is this one photo's problem, not everyone else's
          // waiting behind it - drop it and keep going, with its own message shown.
          pendingUploadsRef.current.shift();
          syncPendingPhotoCount();
          toast(error.message, 'bad');
        }
      }
    };
    window.addEventListener('online', flushPending);
    return () => window.removeEventListener('online', flushPending);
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
      await api(request.path, { method: request.method || 'POST', body });
      toast(`${actionLabel(action)} saved.`);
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

      {today.status === 'error' ? (
        <div className="tech-widget-card">
          <Note tone="bad" text={today.error.message} />
          <Button className="btn btn--primary btn--small" onClick={loadToday}>Retry</Button>
        </div>
      ) : (
        <div className="tech-grid">
          {/* Left Column: Today's Jobs */}
          <div>
            <h2 className="tech-section-title">Today’s jobs</h2>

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
                          {formatDay(l.date)}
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
                                <option value={45}>45 minutes</option>
                                <option value={60}>60 minutes</option>
                              </select>
                              <textarea
                                rows={2}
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
    </div>
  );
}
