export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
export async function GET(request: NextRequest) {
  const days = request.nextUrl.searchParams.get('days') || '30';
  const res = await fetch(`${process.env.NEXT_PUBLIC_API_BASE || 'http://localhost:8000'}/api/prediction/forecast?days=${days}`);
  const data = await res.json();
  return NextResponse.json(data);
}
