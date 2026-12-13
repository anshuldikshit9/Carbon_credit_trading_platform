export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
export async function GET() {
  try {
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_BASE || 'http://localhost:8000'}/api/fraud/alerts`);
    const text = await res.text();
    try { return NextResponse.json(JSON.parse(text)); }
    catch { return NextResponse.json({ success: false, alerts: [], count: 0 }); }
  } catch {
    return NextResponse.json({ success: false, alerts: [], count: 0 });
  }
}
