import { NextRequest, NextResponse } from 'next/server';
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_BASE || 'http://localhost:8000'}/api/rewards/update`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const text = await res.text();
    try { return NextResponse.json(JSON.parse(text), { status: res.status }); }
    catch { return NextResponse.json({ success: false, error: 'Backend unavailable. Check MongoDB Atlas IP whitelist.' }, { status: 503 }); }
  } catch {
    return NextResponse.json({ success: false, error: 'Cannot reach backend' }, { status: 503 });
  }
}
