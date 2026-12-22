'use client';

import { useCallback, useEffect, useState } from 'react';
import type { ReceiptView } from '@/lib/vault';
import { EXPLORER, RECEIPT_TX, labelFor, shortAddress } from '@/lib/evidence';

function utc(ts: number) {
  return new Date(ts * 1000).toISOString().replace('T', ' ').slice(0, 19);
}

export default function ReceiptsLedger() {
  const [receipts, setReceipts] = useState<ReceiptView[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/vault', { cache: 'no-store' });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error ?? 'Could not read receipts');
      setReceipts(json.receipts as ReceiptView[]);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (error && !receipts) return <p className="error-line">Could not read receipts: {error}</p>;
  if (!receipts) return <p className="spinner-line">Reading receipts from the contract…</p>;
  if (receipts.length === 0) return <p className="note">No receipts yet.</p>;

  return (
    <div className="table-wrap">
      <table className="ledger">
        <thead>
          <tr>
            <th>#</th>
            <th>Time (UTC)</th>
            <th>Recipient</th>
            <th>Memo</th>
            <th className="num">Amount</th>
            <th className="num">Spent that day</th>
            <th>Transaction</th>
          </tr>
        </thead>
        <tbody>
          {receipts.map((r) => {
            const hash = RECEIPT_TX[r.id];
            return (
              <tr key={r.id}>
                <td className="mono">{r.id}</td>
                <td className="mono">{utc(r.timestamp)}</td>
                <td>
                  <div>{labelFor(r.recipient)}</div>
                  <div className="mono" style={{ color: 'var(--muted)', fontSize: 11.5 }} title={r.recipient}>
                    {shortAddress(r.recipient)}
                  </div>
                </td>
                <td className="mono">{r.memo}</td>
                <td className="num">
                  <strong>{r.amount} XLM</strong>
                </td>
                <td className="num">{r.spent_today_after} XLM</td>
                <td>
                  {hash ? (
                    <a className="tx-link mono" href={`${EXPLORER}/tx/${hash}`} target="_blank" rel="noreferrer">
                      {hash.slice(0, 10)}… ↗
                    </a>
                  ) : (
                    <span className="mono" style={{ color: 'var(--muted)' }}>on contract</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
