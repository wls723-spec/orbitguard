'use client';

import { useState } from 'react';
import type { PreviewView } from '@/lib/vault';
import { ACCOUNTS, labelFor } from '@/lib/evidence';

const PRESETS = [
  { label: 'Vendor A · 2 XLM', recipient: ACCOUNTS.vendorA, amount: '2' },
  { label: 'Vendor A · 60 XLM', recipient: ACCOUNTS.vendorA, amount: '60' },
  { label: 'Vendor B · 12.5 XLM', recipient: ACCOUNTS.vendorB, amount: '12.5' },
  { label: 'Unknown address · 1 XLM', recipient: ACCOUNTS.stranger, amount: '1' },
];

export default function GuardrailConsole() {
  const [recipient, setRecipient] = useState<string>(ACCOUNTS.vendorA);
  const [amount, setAmount] = useState<string>('2');
  const [memo, setMemo] = useState<string>('api-credits-1042');
  const [result, setResult] = useState<PreviewView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function ask(e?: React.FormEvent) {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/preview', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ recipient, amount }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error ?? 'Preview failed');
      setResult(json.result as PreviewView);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setResult(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="console">
      <form className="card console-form" onSubmit={ask}>
        <div>
          <span className="card-label">Candidate spend</span>
          <p className="note" style={{ marginTop: 6 }}>
            Pick a recipient and an amount. Nothing is sent or signed — we only ask the contract&apos;s{' '}
            <code>preview()</code>.
          </p>
        </div>

        <div className="field">
          <label htmlFor="recipient">Recipient</label>
          <input
            id="recipient"
            name="recipient"
            value={recipient}
            onChange={(e) => setRecipient(e.target.value.trim())}
            spellCheck={false}
            autoComplete="off"
            placeholder="G…"
          />
        </div>
        <div className="preset-row">
          {PRESETS.map((p) => (
            <button
              type="button"
              key={p.label}
              className="chip"
              aria-pressed={recipient === p.recipient && amount === p.amount}
              onClick={() => {
                setRecipient(p.recipient);
                setAmount(p.amount);
              }}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.2fr', gap: 12 }}>
          <div className="field">
            <label htmlFor="amount">Amount (XLM)</label>
            <input
              id="amount"
              name="amount"
              value={amount}
              onChange={(e) => setAmount(e.target.value.trim())}
              inputMode="decimal"
              autoComplete="off"
            />
          </div>
          <div className="field">
            <label htmlFor="memo">Memo (shown with a receipt; not checked)</label>
            <input id="memo" name="memo" value={memo} onChange={(e) => setMemo(e.target.value)} autoComplete="off" />
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 2 }}>
          <button type="submit" className="btn btn-accent" disabled={busy || !recipient || !amount}>
            {busy ? 'Asking the contract…' : 'Ask the contract'}
          </button>
          <span className="note">
            → <code>preview({labelFor(recipient) === 'Unknown address' ? 'recipient' : labelFor(recipient).split(' · ')[0]}, {amount} XLM)</code>
          </span>
        </div>
        {error ? <p className="error-line">Preview failed: {error}</p> : null}
      </form>

      <div className="console-result" aria-live="polite">
        {!result ? (
          <>
            <span className="card-label">Verdict</span>
            <div className="verdict verdict-idle" style={{ marginTop: 14 }}>
              —
            </div>
            <p className="verdict-reason">Ask the contract what it would do with this payment.</p>
          </>
        ) : (
          <>
            <span className="card-label">Verdict · simulated on-chain</span>
            <div className={`verdict ${result.decision === 'ACCEPT' ? 'verdict-accept' : 'verdict-reject'}`} style={{ marginTop: 12 }}>
              {result.decision}
            </div>
            <div>
              <span className="verdict-code">
                {result.decision === 'ACCEPT' ? 'contract returned Ok(())' : `Error(Contract, #${result.code}) · ${result.name}`}
              </span>
            </div>
            <p className="verdict-reason">{result.reason}</p>
          </>
        )}
        <p className="console-meta">
          {result ? (
            <>
              Amount <code>{result.amount} XLM</code> → <code>{labelFor(result.recipient) === 'Unknown address' ? `${result.recipient.slice(0, 6)}…${result.recipient.slice(-4)}` : labelFor(result.recipient)}</code>
              <br />
              Simulated {new Date(result.simulated_at).toISOString().slice(11, 19)} UTC · a view call: no transaction, no fee,
              no state change.
            </>
          ) : (
            <>The check runs in <code>OrbitVault::preview</code>, the same rule code that <code>spend</code> executes before moving tokens.</>
          )}
        </p>
      </div>
    </div>
  );
}
