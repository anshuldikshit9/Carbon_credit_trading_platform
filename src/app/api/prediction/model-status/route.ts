export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
export async function GET() {
  const res = await fetch(`${process.env.NEXT_PUBLIC_API_BASE || 'http://localhost:8000'}/api/prediction/model-status`);
  const data = await res.json();
  return NextResponse.json(data);
}
