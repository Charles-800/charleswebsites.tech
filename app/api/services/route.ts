import { NextResponse } from 'next/server';
import { getAllServices } from '@/lib/server/appointmentStore';

export async function GET() {
  try {
    const services = await getAllServices(false);
    return NextResponse.json({ ok: true, services });
  } catch (err) {
    console.error('Failed to fetch services:', err);
    return NextResponse.json({ ok: false, error: 'Failed to load services.' }, { status: 500 });
  }
}
