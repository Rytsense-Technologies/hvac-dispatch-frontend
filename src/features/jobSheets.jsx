// Office review of job sheets technicians build from voice/price-book entries on the job (voice-to-invoice spec, Part 6).
// Ready -> Review (discount/notes, lines as-is) -> invoiced/quoted/no_charge, or Send back -> draft (technician edits again).
import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { formatDateTime, formatMinor, parseMoney } from '../lib/format.js';
import { can } from '../lib/session.js';
import { Badge, Spinner, Note, Empty, ErrorBox, DataTable, Field, Select, Details, toast, Overlay, ActionButton, Button } from '../components/index.js';
import { InvoicePanel, QuotePanel } from './billing.jsx';

const STATUS_OPTIONS = [['ready', 'Waiting for review'], ['draft', 'Draft (with technician)'], ['quoted', 'Quoted'], ['invoiced', 'Invoiced'], ['no_charge', 'No charge'], ['', 'All']];

const canAct = () => can('dispatcher', 'admin');

function approvalText(sheet) {
  if (!sheet.customer_approval) return 'No';
  if (sheet.needs_new_approval || sheet.customer_approval.still_valid === false) return 'Needs new approval';
  return 'Yes';
}

function SheetLines({ sheet }) {
  return (
    <DataTable label="Lines" head={['Description', 'Qty', 'Unit price', '']}
      rows={sheet.lines.map((l) => [l.description, l.quantity, formatMinor(l.unit_price_minor, sheet.currency || 'INR'), l.custom ? <Badge text="Check price" tone="warn" /> : ''])} />
  );
}

function SendBackDialog({ sheet, onDone, onClose }) {
  const [note, setNote] = useState('');
  const go = async () => {
    if (note.trim().length < 3) { toast('Say what needs fixing (at least 3 characters).', 'warn'); return; }
    await api(`/v1/job-sheets/${sheet.id}/send-back`, { method: 'POST', body: { note: note.trim() } });
    toast('Sent back to the technician.');
    onClose();
    onDone();
  };
  return (
    <Overlay title="Send back to the technician" onClose={onClose}>
      <div className="stack">
        <Field label="What needs fixing"><textarea rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <div className="right"><ActionButton className="btn btn--primary" action={go}>Send back</ActionButton></div>
      </div>
    </Overlay>
  );
}

function ReviewDialog({ sheet, onDone, onClose }) {
  const [discount, setDiscount] = useState('0');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  const go = async () => {
    setError('');
    const minor = parseMoney(discount || '0');
    if (minor === null) { setError('The discount must be an amount like 0 or 250.00.'); return; }
    try {
      const updated = await api(`/v1/job-sheets/${sheet.id}/review`, { method: 'POST', body: { lines: null, discount_minor: minor, notes: notes.trim() || null } });
      toast('Reviewed.');
      onClose();
      onDone(updated);
    } catch (e) {
      setError(e.message);
    }
  };

  return (
    <Overlay title="Review job sheet" onClose={onClose}>
      <div className="stack">
        <p className="muted">This uses the sheet's own lines as the technician sent them. Send it back first if something needs fixing.</p>
        <Field label="Discount" hint="Taken off the subtotal."><input type="text" value={discount} onChange={(e) => setDiscount(e.target.value)} inputMode="decimal" aria-label="Discount" /></Field>
        <Field label="Notes printed on the invoice (customer sees this)"><textarea rows={3} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        <p className="note note--bad" role="alert" hidden={!error}>{error}</p>
        <div className="right"><ActionButton className="btn btn--primary" action={go}>Review</ActionButton></div>
      </div>
    </Overlay>
  );
}

function SheetDetail({ id, onClose, onChanged }) {
  const [sheet, setSheet] = useState(null);
  const [error, setError] = useState(null);
  const [sendingBack, setSendingBack] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [openDoc, setOpenDoc] = useState(null); // { kind: 'invoice' | 'quote', id }

  const load = useCallback(() => {
    api(`/v1/job-sheets/${id}`).then(setSheet).catch(setError);
  }, [id]);
  useEffect(load, [load]);

  if (openDoc) {
    return openDoc.kind === 'invoice'
      ? <InvoicePanel id={openDoc.id} reload={onChanged} onClose={onClose} />
      : <QuotePanel id={openDoc.id} reload={onChanged} onClose={onClose} />;
  }

  return (
    <>
      <Overlay title="Job sheet" wide onClose={onClose}>
        <div className="stack">
          {error ? <ErrorBox error={error} /> : !sheet ? <Spinner /> : (
            <>
              <div className="row wrap">
                <Badge text={sheet.status} />
                <span className="spacer" />
                <strong className="big-total">{sheet.total}</strong>
              </div>
              {sheet.has_custom_items ? <Note tone="warn" text="This sheet has custom (not price-book) lines - check their price before issuing." /> : null}
              {sheet.office_note ? <Note tone="warn" text={`Sent back before: ${sheet.office_note}`} /> : null}
              <SheetLines sheet={sheet} />
              <Details rows={[
                ['Technician note (office only)', sheet.note],
                ['Customer approval', sheet.customer_approval ? `${sheet.customer_approval.name} · ${formatDateTime(sheet.customer_approval.at)}` : 'Not approved on site'],
                ['Still valid', sheet.customer_approval ? (sheet.needs_new_approval || sheet.customer_approval.still_valid === false ? 'No, needs a new approval' : 'Yes') : ''],
                ['Why not approved on site', sheet.not_approved_reason],
                ['No charge', sheet.no_charge ? (sheet.no_charge_reason || 'Yes') : ''],
              ]} />
              {sheet.status === 'ready' && canAct() ? (
                <div className="row wrap">
                  <Button className="btn btn--primary" onClick={() => setReviewing(true)}>Review</Button>
                  <Button className="btn btn--outline" onClick={() => setSendingBack(true)}>Send back</Button>
                </div>
              ) : null}
              <div className="row wrap">
                {sheet.invoice_id ? <Button className="btn btn--outline" onClick={() => setOpenDoc({ kind: 'invoice', id: sheet.invoice_id })}>Open invoice</Button> : null}
                {sheet.quote_id ? <Button className="btn btn--outline" onClick={() => setOpenDoc({ kind: 'quote', id: sheet.quote_id })}>Open quote</Button> : null}
              </div>
            </>
          )}
        </div>
      </Overlay>
      {sendingBack ? <SendBackDialog sheet={sheet} onClose={() => setSendingBack(false)} onDone={() => { onChanged(); load(); }} /> : null}
      {reviewing ? (
        <ReviewDialog
          sheet={sheet}
          onClose={() => setReviewing(false)}
          onDone={(updated) => {
            onChanged();
            if (updated.invoice_id) setOpenDoc({ kind: 'invoice', id: updated.invoice_id });
            else if (updated.quote_id) setOpenDoc({ kind: 'quote', id: updated.quote_id });
            else load();
          }}
        />
      ) : null}
    </>
  );
}

export default function JobSheets() {
  const [status, setStatus] = useState('ready');
  const [list, setList] = useState({ status: 'loading' });
  const [tick, setTick] = useState(0);
  const [openId, setOpenId] = useState(null);

  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    let current = true;
    setList({ status: 'loading' });
    api('/v1/job-sheets', { params: { status, limit: 50, offset: 0 } })
      .then((data) => { if (current) setList({ status: 'ready', items: data.items || [] }); })
      .catch((error) => { if (current) setList({ status: error.status === 404 ? 'unavailable' : 'error', error }); });
    return () => { current = false; };
  }, [status, tick]);

  let body;
  if (list.status === 'loading') body = <Spinner />;
  else if (list.status === 'unavailable') body = <Note text="Job sheets are switched off for this company." tone="warn" />;
  else if (list.status === 'error') body = <ErrorBox error={list.error} />;
  else if (!list.items.length) body = <Empty text="Nothing here." />;
  else {
    body = (
      <DataTable
        label="Job sheets"
        head={['Customer', 'Technician', 'Service', 'Completed', 'Total', 'Approved on site', 'Custom items']}
        rows={list.items.map((s) => [
          s.customer?.name || '-',
          s.technician?.name || '-',
          s.job?.service_type || '-',
          s.job?.completed_at ? formatDateTime(s.job.completed_at) : '-',
          s.total,
          approvalText(s),
          s.has_custom_items ? <Badge text="Check price" tone="warn" /> : '',
        ])}
        onRow={(cells, i) => setOpenId(list.items[i].id)}
      />
    );
  }

  return (
    <div className="stack">
      <div className="toolbar">
        <Select options={STATUS_OPTIONS} value={status} aria-label="Status" onChange={(e) => setStatus(e.target.value)} />
      </div>
      {body}
      {openId ? <SheetDetail id={openId} onClose={() => setOpenId(null)} onChanged={reload} /> : null}
    </div>
  );
}
