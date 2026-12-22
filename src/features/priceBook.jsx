// Company price book: parts, labour, services and fees. Staff pick these items on quotes; technicians search them.
// Prices and tax rates are stored and returned by the API. This screen never computes tax or a line total.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, download, saveBlob } from '../lib/api.js';
import { parseMoney, parsePercent, minorToInput, bpsToInput } from '../lib/format.js';
import { can } from '../lib/session.js';
import { Badge, Spinner, Note, Empty, ErrorBox, DataTable, Field, Select, toast, Overlay, ActionButton, Button } from '../components/index.js';

const KINDS = [['', 'Any kind'], ['part', 'Part'], ['labour', 'Labour'], ['service', 'Service'], ['fee', 'Fee']];
const UNITS = ['each', 'hour', 'ft', 'm', 'lb', 'kg', 'gal', 'l', 'set', 'visit', 'job'];
const MAX_IMPORT_BYTES = 1_000_000;
const SAMPLE_CSV = `name,price,code,kind,unit,tax_percent,flat_rate,aliases,name_es
Capacitor 45/5 MFD,185.00,CAP-455,part,each,8.25,no,45 5 cap|dual cap,Capacitor de 45/5
Labour,95,,labour,hour,,no,labor|mano de obra,Mano de obra
AC tune-up,149,TUNE,service,visit,,yes,tune up,Mantenimiento de aire
`;

const canEditBook = () => can('approver', 'admin');
const canExportBook = () => can('dispatcher', 'approver', 'admin');

const taxLabel = (bps) => (bps === null || bps === undefined ? 'Company default' : `${bpsToInput(bps)}%`);

function matchesQuery(item, q) {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  const hay = [item.name, item.name_es, item.code, item.category, ...(item.aliases || [])].filter(Boolean).join(' ').toLowerCase();
  return hay.includes(needle);
}

async function loadItems({ kind, showRetired }) {
  const read = async (active) => {
    const items = [];
    let offset = 0;
    for (;;) {
      const page = await api('/v1/billing/price-book', { params: { kind: kind || undefined, active, limit: 500, offset } });
      items.push(...(page.items || []));
      if (!page.items || page.items.length < 500) break;
      offset += 500;
      if (offset >= 5000) break;
    }
    return items;
  };
  const active = await read(true);
  if (!showRetired) return active;
  const retired = await read(false);
  return [...active, ...retired];
}

function NicknameField({ aliases, onChange }) {
  const [draft, setDraft] = useState('');
  const add = () => {
    const text = draft.trim();
    if (!text) return;
    if (aliases.length >= 20) { toast('An item can have at most 20 nicknames.', 'warn'); return; }
    if (aliases.some((a) => a.toLowerCase() === text.toLowerCase())) { setDraft(''); return; }
    onChange([...aliases, text]);
    setDraft('');
  };
  return (
    <div className="stack">
      <div className="row wrap" style={{ gap: 8 }}>
        {aliases.map((alias) => (
          <button key={alias} type="button" className="btn btn--ghost btn--small" onClick={() => onChange(aliases.filter((a) => a !== alias))} aria-label={`Remove nickname ${alias}`}>
            {alias} ×
          </button>
        ))}
      </div>
      <div className="row">
        <input type="text" value={draft} maxLength={60} placeholder="dual cap" aria-label="New nickname"
          onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />
        <Button className="btn btn--outline btn--small" onClick={add}>Add nickname</Button>
      </div>
      <small className="muted">What people say, e.g. dual cap</small>
    </div>
  );
}

function ItemForm({ item, onClose, onSaved }) {
  const editing = !!item;
  const [name, setName] = useState(item?.name || '');
  const [nameEs, setNameEs] = useState(item?.name_es || '');
  const [kind, setKind] = useState(item?.kind || 'part');
  const [code, setCode] = useState(item?.code || '');
  const [unit, setUnit] = useState(item?.unit || (item?.kind === 'labour' ? 'hour' : 'each'));
  const [price, setPrice] = useState(item ? minorToInput(item.unit_price_minor) : '');
  const [tax, setTax] = useState(item?.tax_bps == null ? '' : bpsToInput(item.tax_bps));
  const [flatRate, setFlatRate] = useState(!!item?.flat_rate);
  const [category, setCategory] = useState(item?.category || '');
  const [aliases, setAliases] = useState(item?.aliases || []);
  const [phrase, setPhrase] = useState('');
  const [matches, setMatches] = useState(null);
  const [error, setError] = useState('');
  const [clash, setClash] = useState('');

  const bodyFromForm = () => {
    const unitPrice = parseMoney(price);
    if (!name.trim()) throw new Error('Enter a name.');
    if (unitPrice === null) throw new Error('Enter a price like 185 or 185.00.');
    const taxBps = tax.trim() === '' ? null : parsePercent(tax);
    if (tax.trim() !== '' && taxBps === null) throw new Error('Tax must be a percent between 0 and 100.');
    return {
      name: name.trim(),
      kind,
      code: code.trim() || null,
      name_es: nameEs.trim() || null,
      aliases,
      unit,
      unit_price_minor: unitPrice,
      tax_bps: taxBps,
      flat_rate: flatRate,
      category: category.trim() || null,
    };
  };

  const save = async () => {
    setError('');
    setClash('');
    let body;
    try { body = bodyFromForm(); } catch (e) { setError(e.message); return; }
    try {
      const saved = editing
        ? await api(`/v1/billing/price-book/${item.id}`, { method: 'PUT', body })
        : await api('/v1/billing/price-book', { method: 'POST', body });
      toast(editing ? 'Item updated.' : 'Item added.');
      onSaved(saved);
      onClose();
    } catch (e) {
      if (e.status === 409) setClash(e.message);
      else setError(e.message);
    }
  };

  const retireOrRestore = async (active) => {
    setError('');
    setClash('');
    try {
      await api(`/v1/billing/price-book/${item.id}`, { method: 'PUT', body: { active } });
      toast(active ? 'Item brought back.' : 'Item retired. Old quotes and invoices keep their price.');
      onSaved();
      onClose();
    } catch (e) {
      if (e.status === 409) setClash(e.message);
      else setError(e.message);
    }
  };

  const testPhrase = async () => {
    if (!phrase.trim()) { toast('Type a phrase to test.', 'warn'); return; }
    const data = await api('/v1/billing/price-book/match', { params: { q: phrase.trim(), limit: 5 } });
    setMatches(data.matches || []);
  };

  return (
    <Overlay title={editing ? 'Edit price book item' : 'Add a price book item'} wide onClose={onClose}>
      <div className="stack">
        <div className="grid2">
          <Field label="Name"><input type="text" maxLength={200} value={name} onChange={(e) => setName(e.target.value)} aria-label="Name" /></Field>
          <Field label="Spanish name"><input type="text" maxLength={200} value={nameEs} onChange={(e) => setNameEs(e.target.value)} aria-label="Spanish name" /></Field>
          <Field label="Kind"><Select options={KINDS.filter(([id]) => id)} value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Kind" /></Field>
          <Field label="Code"><input type="text" maxLength={40} value={code} onChange={(e) => setCode(e.target.value)} aria-label="Code" /></Field>
          <Field label="Unit"><Select options={UNITS.map((u) => [u, u])} value={unit} onChange={(e) => setUnit(e.target.value)} aria-label="Unit" /></Field>
          <Field label="Price"><input type="text" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="185.00" aria-label="Price" /></Field>
          <Field label="Tax %" hint="Leave blank to use the company default. The server stores this rate; this screen does not calculate tax.">
            <input type="text" inputMode="decimal" value={tax} onChange={(e) => setTax(e.target.value)} placeholder="8.25" aria-label="Tax percent" />
          </Field>
          <Field label="Category"><input type="text" maxLength={80} value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category" /></Field>
        </div>
        <label className="check">
          <input type="checkbox" checked={flatRate} onChange={(e) => setFlatRate(e.target.checked)} />
          Flat rate
        </label>
        <div className="field">
          <span>Nicknames</span>
          <NicknameField aliases={aliases} onChange={setAliases} />
        </div>
        {clash ? <p className="note note--bad" role="alert">{clash}</p> : null}
        {error ? <p className="note note--bad" role="alert">{error}</p> : null}
        <Field label="Test a phrase" hint="See what the price book matches. A confident match is one the voice tools may use without asking.">
          <div className="row">
            <input type="text" value={phrase} onChange={(e) => setPhrase(e.target.value)} placeholder="dual cap" aria-label="Test a phrase" />
            <ActionButton className="btn btn--outline" action={testPhrase}>Test</ActionButton>
          </div>
        </Field>
        {matches ? (
          matches.length ? (
            <DataTable label="Phrase matches" head={['Item', 'Matched on', 'Score', 'Confident']}
              rows={matches.map((m) => [m.item?.name, m.matched_on, String(m.score), <Badge key={m.item?.id} text={m.confident ? 'Yes' : 'Ask'} tone={m.confident ? 'good' : 'warn'} />])} />
          ) : <Empty text="Nothing in the price book matches that phrase." />
        ) : null}
        <div className="row wrap">
          {editing && item.active ? (
            <>
              <ActionButton className="btn btn--ghost" action={() => retireOrRestore(false)}>Retire item</ActionButton>
              <span className="muted">Old quotes and invoices keep their price.</span>
            </>
          ) : null}
          {editing && !item.active ? <ActionButton className="btn btn--outline" action={() => retireOrRestore(true)}>Bring back</ActionButton> : null}
          <span className="spacer" />
          <ActionButton className="btn btn--primary" action={save}>{editing ? 'Save changes' : 'Add item'}</ActionButton>
        </div>
      </div>
    </Overlay>
  );
}

function ImportDialog({ onClose, onSaved }) {
  const [csv, setCsv] = useState('');
  const [fileName, setFileName] = useState('');
  const [preview, setPreview] = useState(null);

  const onFile = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) { toast('That file is over 1 MB; the server will refuse it.', 'warn'); return; }
    setFileName(file.name);
    setCsv(await file.text());
    setPreview(null);
  };

  const run = async (dryRun) => {
    if (!csv.trim()) { toast('Choose a CSV file first.', 'warn'); return; }
    const out = await api('/v1/billing/price-book/import', { method: 'POST', body: { csv, dry_run: dryRun } });
    setPreview(out);
    if (out.errors?.length) {
      toast('The file has errors, so nothing was saved.', 'bad');
      return;
    }
    if (dryRun) toast(`${out.created} new, ${out.updated} changed, ${out.unchanged} unchanged.`);
    else {
      toast('Price book saved.');
      onSaved();
      onClose();
    }
  };

  return (
    <Overlay title="Import price book (CSV)" wide onClose={onClose}>
      <div className="stack">
        <Note text="Columns: name and price are required. Optional: code, name_es, kind, unit, tax_percent, flat_rate, aliases (separated by |), category, active. Up to 1 MB and 2,000 rows. Nothing is saved unless every row is right." />
        <Field label="CSV file" hint={fileName || 'No file chosen yet.'}>
          <input type="file" accept=".csv,text/csv" onChange={onFile} />
        </Field>
        <Button className="btn btn--link" onClick={() => saveBlob(new Blob([SAMPLE_CSV], { type: 'text/csv' }), 'price-book-sample.csv')}>Download a sample</Button>
        {preview ? (
          preview.errors?.length ? (
            <ul>{preview.errors.map((err, i) => <li key={i}>{err}</li>)}</ul>
          ) : (
            <Note tone="good" text={`${preview.created} new, ${preview.updated} changed, ${preview.unchanged} unchanged.${preview.saved ? ' Saved.' : ' Nothing saved yet.'}`} />
          )
        ) : null}
        <div className="right row">
          <ActionButton className="btn btn--outline" action={() => run(true)} disabled={!csv.trim()}>Check the file</ActionButton>
          <ActionButton className="btn btn--primary" action={() => run(false)} disabled={!preview || preview.errors?.length || preview.saved}>Save</ActionButton>
        </div>
      </div>
    </Overlay>
  );
}

export function PriceBookPicker({ currency, onAdd, onClose }) {
  const [q, setQ] = useState('');
  const [qty, setQty] = useState('1');
  const [items, setItems] = useState([]);
  const [error, setError] = useState(null);
  const [picked, setPicked] = useState(null);
  const seq = useRef(0);

  useEffect(() => {
    seq.current += 1;
    const mine = seq.current;
    (async () => {
      try {
        if (q.trim()) {
          const data = await api('/v1/billing/price-book/match', { params: { q: q.trim(), limit: 10 } });
          if (mine !== seq.current) return;
          setItems((data.matches || []).map((m) => m.item).filter(Boolean));
        } else {
          const data = await api('/v1/billing/price-book', { params: { limit: 100 } });
          if (mine !== seq.current) return;
          setItems(data.items || []);
        }
        setError(null);
      } catch (e) {
        if (mine === seq.current) setError(e);
      }
    })();
    return () => { seq.current += 1; };
  }, [q]);

  const add = async () => {
    if (!picked) { toast('Pick an item first.', 'warn'); return; }
    if (!/^\d+(\.\d{1,2})?$/.test(qty.trim())) { toast('Quantity must be a number with up to two decimals.', 'warn'); return; }
    const built = await api('/v1/billing/price-book/lines', { method: 'POST', body: { items: [{ item_id: picked.id, quantity: qty.trim() }], language: 'en' } });
    onAdd(built.lines || []);
    onClose();
  };

  return (
    <Overlay title="Add from price book" onClose={onClose}>
      <div className="stack">
        <p className="muted">The price and tax rate come from the price book. This screen does not calculate tax.</p>
        <Field label="Search">
          <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setPicked(null); }} placeholder="Name, code or nickname" aria-label="Search the price book" />
        </Field>
        {error ? <ErrorBox error={error} /> : (
          items.length ? (
            <DataTable label="Price book items" head={['Name', 'Price', 'Unit']}
              rows={items.map((item) => [item.name, item.price || item.unit_price_minor, item.unit])}
              onRow={(_, i) => setPicked(items[i])} />
          ) : <Empty text="No matching item." />
        )}
        {picked ? <p>Selected: <strong>{picked.name}</strong> · {picked.price}{currency ? ` (${currency})` : ''}</p> : null}
        <Field label="Quantity"><input type="text" className="narrow" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} aria-label="Quantity" /></Field>
        <div className="right"><ActionButton className="btn btn--primary" action={add} disabled={!picked}>Add to the document</ActionButton></div>
      </div>
    </Overlay>
  );
}

export default function PriceBook({ tick, onUnavailable }) {
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('');
  const [showRetired, setShowRetired] = useState(false);
  const [state, setState] = useState({ loading: true });
  const [editing, setEditing] = useState(null);
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const [mine, setMine] = useState(0);
  const seq = useRef(0);
  const canEdit = canEditBook();

  const reload = useCallback(() => setMine((n) => n + 1), []);

  useEffect(() => {
    seq.current += 1;
    const me = seq.current;
    setState({ loading: true });
    (async () => {
      try {
        const items = await loadItems({ kind, showRetired });
        if (me !== seq.current) return;
        setState({ items });
      } catch (error) {
        if (me !== seq.current) return;
        if (error.status === 404) { onUnavailable?.(); setState({ off: true }); return; }
        setState({ error });
      }
    })();
    return () => { seq.current += 1; };
  }, [kind, showRetired, tick, mine, onUnavailable]);

  const exportCsv = async () => {
    const blob = await download('/v1/billing/price-book/export');
    saveBlob(blob, 'price-book.csv');
    toast('Price book downloaded.');
  };

  if (state.loading) return <Spinner />;
  if (state.off) return null;
  if (state.error) return <ErrorBox error={state.error} />;

  const visible = (state.items || []).filter((item) => matchesQuery(item, q));

  return (
    <>
      <div className="toolbar">
        <input type="search" className="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, code or nickname" aria-label="Search the price book" />
        <Select options={KINDS} value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Kind" />
        <label className="check">
          <input type="checkbox" checked={showRetired} onChange={(e) => setShowRetired(e.target.checked)} />
          Show retired
        </label>
        <span className="spacer" />
        {canExportBook() ? <ActionButton className="btn btn--outline" action={exportCsv}>Export</ActionButton> : null}
        {canEdit ? <Button className="btn btn--outline" onClick={() => setImporting(true)}>Import</Button> : null}
        {canEdit ? <Button className="btn btn--primary" onClick={() => setAdding(true)}>Add item</Button> : null}
      </div>
      <Note text="A quote or invoice copies the price when it is made. Changing or retiring an item never changes a document already written." />
      {visible.length ? (
        <DataTable
          label="Price book"
          head={['Name', 'Code', 'Kind', 'Unit', 'Price', 'Tax', 'Nicknames', 'Category', 'Status']}
          rows={visible.map((item) => [
            <span key={item.id}>{item.name}{item.name_es ? <><br /><small className="muted">{item.name_es}</small></> : null}{item.flat_rate ? <> <Badge text="flat rate" tone="info" /></> : null}</span>,
            item.code || '-',
            item.kind,
            item.unit,
            item.price,
            taxLabel(item.tax_bps),
            (item.aliases || []).length ? item.aliases.map((a) => <Badge key={a} text={a} />) : '-',
            item.category || '-',
            <Badge text={item.active ? 'Active' : 'Retired'} tone={item.active ? 'good' : 'neutral'} />,
          ])}
          onRow={canEdit ? (_, i) => setEditing(visible[i]) : undefined}
        />
      ) : <Empty text={q ? 'No item matches that search.' : 'No items yet. Add one, or import a CSV.'} />}
      {adding ? <ItemForm onClose={() => setAdding(false)} onSaved={reload} /> : null}
      {editing ? <ItemForm item={editing} onClose={() => setEditing(null)} onSaved={reload} /> : null}
      {importing ? <ImportDialog onClose={() => setImporting(false)} onSaved={reload} /> : null}
    </>
  );
}
