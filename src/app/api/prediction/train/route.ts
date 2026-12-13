import { NextResponse } from 'next/server';
export async function POST() {
  const res = await fetch(`${process.env.NEXT_PUBLIC_API_BASE || 'http://localhost:8000'}/api/prediction/train`, { method: 'POST' });
  const data = await res.json();
  return NextResponse.json(data);
}
