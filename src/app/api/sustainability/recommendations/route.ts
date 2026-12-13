export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
export async function GET(request: NextRequest) {
  const userId = request.nextUrl.searchParams.get('user_id');
  try {
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_BASE || 'http://localhost:8000'}/api/sustainability/recommendations?user_id=${userId}`);
    const text = await res.text();
    try { return NextResponse.json(JSON.parse(text), { status: res.status }); }
    catch { return NextResponse.json({ success: false, error: 'Backend unavailable', recommendations: [] }, { status: 503 }); }
  } catch {
    return NextResponse.json({ success: false, error: 'Cannot reach backend', recommendations: ['Connect to backend to get recommendations'] }, { status: 503 });
  }
}
