import { NextResponse } from 'next/server';
import { isCronAuthorized } from '@/lib/cronAuth';
import { getTavernDb } from '@/lib/mongodb';
import { recordRun } from '@/lib/systemLog';
import { appUrl } from '@/lib/mailer';
import { queuePosition } from '@/lib/attendance';
import { sendReminders } from '@/lib/eventReminder';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

// A verseny előtti esti emlékeztető (lib/eventReminder.js). A Vercel óránként hívja (vercel.json); csak 18 és 21 óra között küld,
// jelentkezésenként egyszer.
export async function GET(request) {
  if (!isCronAuthorized(request)) return NextResponse.json({ error: 'Jogosulatlan hozzáférés' }, { status: 401 });
  try {
    const result = await recordRun('emlekezteto', async () => sendReminders(await getTavernDb(), { subject: appUrl(request), queuePosition }));
    return NextResponse.json({ success: true, ...result });
  } catch {
    return NextResponse.json({ error: 'A küldés nem sikerült.' }, { status: 500 });
  }
}
