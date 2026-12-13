export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
export async function GET() {
  try {
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_BASE || 'http://localhost:8000'}/api/fraud/metrics`);
    const text = await res.text();
    try { return NextResponse.json(JSON.parse(text)); }
    catch { return NextResponse.json({ success: false, data: { total_analyzed: 0, high_risk: 0, medium_risk: 0, low_risk: 0, flagged: 0 } }); }
  } catch {
    return NextResponse.json({ success: false, data: { total_analyzed: 0, high_risk: 0, medium_risk: 0, low_risk: 0, flagged: 0 } });
  }
}
