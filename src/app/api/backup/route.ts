import { NextResponse } from 'next/server';
import { requireAuthUser, unauthorized } from '@/features/notifications/api/auth-helpers';
import { buildBackup } from '@/features/backup/build-backup';

export const runtime = 'nodejs';
export const maxDuration = 60;

/** Download a full backup of the signed-in user's data (gzip JSON). */
export async function GET() {
  const user = await requireAuthUser();
  if (!user) return unauthorized();
  try {
    const file = await buildBackup(user.id);
    return new NextResponse(file.data as BodyInit, {
      headers: {
        'content-type': file.type,
        'content-disposition': `attachment; filename="${file.name}"`,
        'cache-control': 'no-store',
      },
    });
  } catch (e) {
    console.error('backup', (e as Error).message);
    return NextResponse.json({ error: 'Backup failed' }, { status: 500 });
  }
}
