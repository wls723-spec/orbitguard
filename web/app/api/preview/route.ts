import { NextResponse } from 'next/server';
import { isValidAccount, previewSpend, toStroops } from '@/lib/vault';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// 1,000,000 XLM ceiling — keeps nonsense input from reaching the RPC.
const MAX_AMOUNT = 1_000_000n * 10_000_000n;

export async function POST(req: Request) {
  let body: { recipient?: unknown; amount?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Expected a JSON body' }, { status: 400 });
  }

  const recipient = String(body.recipient ?? '').trim();
  const amountRaw = String(body.amount ?? '').trim();

  if (!isValidAccount(recipient)) {
    return NextResponse.json(
      { ok: false, error: 'Recipient must be a valid Stellar account (G…)' },
      { status: 400 },
    );
  }
  const amount = toStroops(amountRaw);
  if (amount === null || amount <= 0n) {
    return NextResponse.json(
      { ok: false, error: 'Amount must be a positive XLM value with at most 7 decimals' },
      { status: 400 },
    );
  }
  if (amount > MAX_AMOUNT) {
    return NextResponse.json({ ok: false, error: 'Amount is too large for this simulator' }, { status: 400 });
  }

  try {
    const result = await previewSpend(recipient, amount);
    return NextResponse.json(
      { ok: true, result },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
