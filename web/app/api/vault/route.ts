import { NextResponse } from 'next/server';
import { readSnapshot, readReceipts } from '@/lib/vault';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const [snapshot, receipts] = await Promise.all([readSnapshot(), readReceipts(1, 25)]);
    return NextResponse.json(
      { ok: true, snapshot, receipts },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
