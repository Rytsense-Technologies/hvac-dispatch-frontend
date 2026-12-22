// FAQ answers: the company's own questions and the words the receptionist may say without asking the AI model.
// Admin only. FAQ_ENABLED on the server decides whether calls use the list; GET still returns entries when the switch is off,
// so the page stays open for preparing answers. Try still matches switched-on entries even then.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { formatDateTime } from '../lib/format.js';
import {
  ActionButton, Badge, Button, Card, DataTable, Empty, ErrorBox, Field, Note, Overlay, PageHeader, Spinner, toast, useRun,
} from '../components/index.js';

const TRY_REASON = {
  below: 'The sentence was close, but not close enough to one of the saved questions.',
  ambiguous: 'Two answers fit equally well, so the assistant will take the question.',
  too_short: 'A caller needs to say at least 3 words.',
  too_long: 'That sentence is too long for the FAQ. The assistant will take it.',
  number: 'Sentences with a number go to the assistant.',
  emergency: 'Emergency wording is never answered from the FAQ.',
  no_entries: 'No switched-on FAQ entries to match.',
};

function useLoader(fetcher) {
  const [state, setState] = useState({});
  const seq = useRef(0);
  const latest = useRef(fetcher);
  latest.current = fetcher;
  const load = useCallback(async () => {
    const n = ++seq.current;
    try {
      const data = await latest.current();
      if (n === seq.current) setState({ data });
    } catch (error) {
      if (n === seq.current) setState({ error });
    }
  }, []);
  return [state, load];
}

const questionsFrom = (text) => String(text || '').split('\n').map((line) => line.trim()).filter(Boolean);

function FaqForm({ entry, limits, reload, onClose }) {
  const isNew = !entry;
  const [questions, setQuestions] = useState((entry?.questions || []).join('\n'));
  const [answer, setAnswer] = useState(entry?.answer || '');
  const [enabled, setEnabled] = useState(entry ? !!entry.enabled : true);
  const [busy, run] = useRun();
  const maxQuestions = limits?.questions ?? 10;
  const maxChars = limits?.answer_chars ?? 500;

  const submit = (event) => {
    event.preventDefault();
    const list = questionsFrom(questions);
    if (!list.length) { toast('Give at least one way a caller might ask it.', 'bad'); return; }
    if (list.length > maxQuestions) { toast(`At most ${maxQuestions} ways of asking one question.`, 'bad'); return; }
    if (!answer.trim()) { toast('Write the answer to say.', 'bad'); return; }
    run(async () => {
      if (isNew) {
        await api('/v1/faq', { method: 'POST', body: { questions: list, answer: answer.trim(), enabled } });
        toast('FAQ entry added.');
      } else {
        const body = {};
        if (list.join('\n') !== (entry.questions || []).join('\n')) body.questions = list;
        if (answer.trim() !== entry.answer) body.answer = answer.trim();
        if (enabled !== !!entry.enabled) body.enabled = enabled;
        if (Object.keys(body).length) await api(`/v1/faq/${entry.id}`, { method: 'PUT', body });
        toast('FAQ entry saved.');
      }
      onClose();
      reload();
    });
  };

  return (
    <Overlay title={isNew ? 'Add FAQ answer' : 'Edit FAQ answer'} wide onClose={onClose}>
      <form className="stack" noValidate onSubmit={submit}>
        <Field
          label="Ways a caller might ask"
          hint={`One way per line. At least 3 words each. Up to ${maxQuestions} ways. No numbers, and not an emergency.`}
        >
          <textarea rows={5} value={questions} onChange={(e) => setQuestions(e.target.value)} placeholder={'what are your hours\nwhen are you open'} />
        </Field>
        <Field label="Answer to say" hint={`Spoken on the call. At most ${maxChars} characters.`}>
          <textarea rows={4} value={answer} maxLength={maxChars} onChange={(e) => setAnswer(e.target.value)} />
        </Field>
        <p className="muted small" style={{ margin: 0 }}>{`${answer.trim().length} / ${maxChars}`}</p>
        <label className="check">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
          Use this entry when a caller asks
        </label>
        <div className="right">
          <button type="submit" className="btn btn--primary" disabled={busy}>{isNew ? 'Add answer' : 'Save'}</button>
        </div>
      </form>
    </Overlay>
  );
}

function TryBox({ serverOn }) {
  const [text, setText] = useState('');
  const [result, setResult] = useState(null);
  const [busy, run] = useRun();
  const submit = (event) => {
    event.preventDefault();
    if (!text.trim()) { toast('Type a sentence a caller might say.', 'bad'); return; }
    run(async () => {
      const out = await api('/v1/faq/try', { method: 'POST', body: { text: text.trim() } });
      setResult(out);
    });
  };
  return (
    <Card as="section" aria-label="Try a question">
      <h2>Try a question</h2>
      <p className="muted" style={{ margin: '2px 0 12px', fontSize: '0.86rem' }}>
        Type what a caller might say. This uses the switched-on entries, the same way a call would.
        {serverOn ? '' : ' A match here does not mean calls will use the answer until the server switch is on.'}
      </p>
      <form className="stack" noValidate onSubmit={submit}>
        <Field label="Caller sentence">
          <input type="text" value={text} onChange={(e) => setText(e.target.value)} placeholder="hi um when do you guys open" maxLength={500} />
        </Field>
        <div className="right">
          <button type="submit" className="btn btn--primary" disabled={busy}>Try</button>
        </div>
      </form>
      {result ? (
        result.matched ? (
          <Note tone="good" text={`Matched. The assistant would say: ${result.answer}`} />
        ) : (
          <Note tone="warn" text={`${TRY_REASON[result.reason] || result.reason || 'No match.'}${result.best_score != null ? ` Best score: ${result.best_score}.` : ''}`} />
        )
      ) : null}
    </Card>
  );
}

export default function Faq() {
  const [state, load] = useLoader(() => api('/v1/faq'));
  const [dialog, setDialog] = useState(null); // { type: 'add' } | { type: 'edit', entry }

  useEffect(() => { load(); }, [load]);

  const data = state.data;
  const limits = data?.limits;
  const items = data?.items || [];
  const close = () => setDialog(null);

  if (state.error?.status === 404) {
    return (
      <div className="stack">
        <PageHeader title="FAQ answers" subtitle="Company answers the receptionist can say without asking the AI model" />
        <Note tone="warn" text="FAQ answers are not available on this server." />
      </div>
    );
  }

  return (
    <div className="stack faq-page">
      <PageHeader title="FAQ answers" subtitle="Company answers the receptionist can say on an inbound call when the caller asks one of these questions">
        {data ? (
          <Button className="btn btn--primary" onClick={() => setDialog({ type: 'add' })} disabled={items.length >= (limits?.entries ?? 100)}>
            + Add answer
          </Button>
        ) : null}
      </PageHeader>

      {state.error ? <ErrorBox error={state.error} /> : !data ? <Spinner text="Loading FAQ answers..." /> : (
        <>
          {data.enabled_on_server ? (
            <Note tone="good" text="Calls will use these answers when a caller clearly asks one of the switched-on questions." />
          ) : (
            <Note tone="warn" text="Calls will not use these answers until the server switch is on (FAQ_ENABLED). You can still add and edit entries so they are ready. Try still matches switched-on entries." />
          )}

          <TryBox serverOn={!!data.enabled_on_server} />

          <Card as="section" aria-label="FAQ entries">
            <div className="between" style={{ marginBottom: '12px' }}>
              <div>
                <h2>Saved answers</h2>
                <p className="muted" style={{ margin: '2px 0 0', fontSize: '0.86rem' }}>
                  {`${items.length} of ${limits?.entries ?? 100} entries. Up to ${limits?.questions ?? 10} ways of asking, ${limits?.answer_chars ?? 500} characters each answer.`}
                </p>
              </div>
            </div>
            {!items.length ? (
              <Empty text="No FAQ answers yet. Add the questions callers actually ask, such as hours or the areas you serve." />
            ) : (
              <DataTable
                head={['Questions', 'Answer', 'On calls', 'Updated', '']}
                rows={items.map((item) => [
                  <div key={`q${item.id}`} className="faq-tags">
                    {(item.questions || []).map((q) => <Badge key={q} text={q} tone="neutral" />)}
                  </div>,
                  item.answer,
                  <Badge key={`e${item.id}`} text={item.enabled ? 'On' : 'Off'} tone={item.enabled ? 'good' : 'neutral'} />,
                  item.updated_at ? formatDateTime(item.updated_at) : '-',
                  <div key={`a${item.id}`} className="row wrap">
                    <Button className="btn btn--outline btn--small" onClick={() => setDialog({ type: 'edit', entry: item })}>Edit</Button>
                    <ActionButton
                      className="btn btn--outline btn--small"
                      action={async () => {
                        await api(`/v1/faq/${item.id}`, { method: 'PUT', body: { enabled: !item.enabled } });
                        toast(item.enabled ? 'Entry switched off.' : 'Entry switched on.');
                        load();
                      }}
                    >{item.enabled ? 'Switch off' : 'Switch on'}</ActionButton>
                    <ActionButton
                      className="btn btn--ghost btn--small"
                      action={async () => {
                        if (!window.confirm('Delete this FAQ answer?')) return;
                        await api(`/v1/faq/${item.id}`, { method: 'DELETE' });
                        toast('FAQ entry deleted.');
                        load();
                      }}
                    >Delete</ActionButton>
                  </div>,
                ])}
                label="FAQ answers"
              />
            )}
          </Card>
        </>
      )}

      {dialog?.type === 'add' ? <FaqForm limits={limits} reload={load} onClose={close} /> : null}
      {dialog?.type === 'edit' ? <FaqForm entry={dialog.entry} limits={limits} reload={load} onClose={close} /> : null}
    </div>
  );
}
