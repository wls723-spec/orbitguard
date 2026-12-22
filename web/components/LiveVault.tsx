'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Snapshot } from '@/lib/vault';
import { CONTRACT_ID, EXPLORER, labelFor, shortAddress } from '@/lib/evidence';

function utcTime(iso: string) {
  return new Date(iso).toISOString().slice(11, 19) + ' UTC';
}

export default function LiveVault() {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/vault', { cache: 'no-store' });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error ?? 'Could not read the vault');
      setSnap(json.snapshot as Snapshot);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (error && !snap) {
    return (
      <div className="card">
        <p className="error-line">Could not read the vault: {error}</p>
        <button className="btn btn-ghost" style={{ marginTop: 14 }} onClick={load} disabled={loading}>
          Try again
        </button>
      </div>
    );
  }

  if (!snap) {
    return (
      <div className="card">
        <p className="spinner-line">Reading the vault from Soroban RPC (simulation)…</p>
      </div>
    );
  }

  const spent = Number(snap.spent_today);
  const daily = Number(snap.daily_limit);
  const pct = daily > 0 ? Math.min(100, Math.round((spent / daily) * 100)) : 0;

  return (
    <div className="board">
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
          <span className="card-label">Remaining today</span>
          <span className={`pill ${snap.paused ? '' : 'pill-live'}`}>
            <span className="pill-dot" />
            {snap.paused ? 'PAUSED' : 'ACTIVE'}
          </span>
        </div>
        <div className="big-number">
          {snap.remaining_today}
          <small>XLM</small>
        </div>
        <div className="meter" aria-label={`${snap.spent_today} of ${snap.daily_limit} XLM spent today`}>
          <span style={{ width: `${pct}%` }} />
        </div>
        <div className="meter-legend">
          <span>
            {snap.spent_today} / {snap.daily_limit} XLM spent
          </span>
          <span>{pct}%</span>
        </div>
        <div className="board-foot">
          <span>
            Per payment <strong>{snap.per_tx_limit} XLM</strong>
          </span>
          <span>
            Vault balance <strong>{snap.balance} XLM</strong>
          </span>
          <span>
            Receipts <strong>{snap.receipt_count}</strong>
          </span>
          <span>
            Daily window resets <strong>00:00 UTC</strong>
          </span>
        </div>
        <div className="board-foot" style={{ marginTop: 14 }}>
          <span>
            Contract{' '}
            <a className="tx-link mono" href={`${EXPLORER}/contract/${CONTRACT_ID}`} target="_blank" rel="noreferrer">
              {shortAddress(CONTRACT_ID)} ↗
            </a>
          </span>
          <span>
            Read {utcTime(snap.read_at)}
            {loading ? ' · refreshing…' : ''}
          </span>
          <button
            className="chip"
            onClick={load}
            disabled={loading}
            style={{ marginLeft: 'auto' }}
            aria-label="Re-read the vault from the chain"
          >
            Re-read from chain
          </button>
        </div>
        {error ? <p className="error-line" style={{ marginTop: 10 }}>Last refresh failed: {error}</p> : null}
      </div>

      <div className="card">
        <span className="card-label">Policy &amp; accounts</span>
        <div className="kv" style={{ marginTop: 14 }}>
          <div>
            <div className="k">Owner</div>
            <div className="v mono" title={snap.owner}>
              {shortAddress(snap.owner)} · {labelFor(snap.owner)}
            </div>
          </div>
          <div>
            <div className="k">Agent</div>
            <div className="v mono" title={snap.agent}>
              {shortAddress(snap.agent)} · can only spend
            </div>
          </div>
          <div>
            <div className="k">Per-transaction limit</div>
            <div className="v">{snap.per_tx_limit} XLM</div>
          </div>
          <div>
            <div className="k">Daily limit</div>
            <div className="v">{snap.daily_limit} XLM</div>
          </div>
          <div>
            <div className="k">Total spent</div>
            <div className="v">{snap.total_spent} XLM</div>
          </div>
          <div>
            <div className="k">Expires</div>
            <div className="v">{snap.expires_at === 0 ? 'Never' : new Date(snap.expires_at * 1000).toISOString()}</div>
          </div>
          <div>
            <div className="k">Asset</div>
            <div className="v mono" title={snap.token}>
              XLM · Stellar Asset Contract
            </div>
          </div>
          <div>
            <div className="k">Paused</div>
            <div className={`v ${snap.paused ? 'status-paused' : 'status-active'}`}>{snap.paused ? 'Yes' : 'No'}</div>
          </div>
        </div>
        <p className="note" style={{ marginTop: 16 }}>
          These values are not stored in this website. Every number is returned by <code>policy()</code>,{' '}
          <code>state()</code> and <code>balance()</code>, simulated against the live contract at the moment of the
          request.
        </p>
      </div>
    </div>
  );
}
