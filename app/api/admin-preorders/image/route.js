import { NextResponse } from 'next/server';
import { put } from '@vercel/blob';
import { verifyAdmin } from '@/lib/auth';
import { logSystemError } from '@/lib/systemLog';
import { blobOn } from '@/lib/imageStore';
import { canUploadProductImages } from '@/lib/shop/productInput';
import { checkUpload, processProductImage } from '@/lib/shop/productImages';

export const dynamic = 'force-dynamic';

export async function POST(request) {
  try {
    const session = await verifyAdmin();
    if (!session) return NextResponse.json({ error: 'Jogosulatlan hozzáférés' }, { status: 401 });
    if (!canUploadProductImages(session)) return NextResponse.json({ error: 'Nincs jogosultságod termékképet feltölteni. A tulajdonos adhat hozzáférést.' }, { status: 403 });
    if (!blobOn()) return NextResponse.json({ error: 'A képfeltöltés nincs beállítva (BLOB_READ_WRITE_TOKEN).' }, { status: 503 });
    const form = await request.formData().catch(() => null);
    const file = form?.get('image');
    const problem = checkUpload(file);
    if (problem) return NextResponse.json({ error: problem }, { status: 400 });
    let webp;
    try {
      webp = await processProductImage(Buffer.from(await file.arrayBuffer()));
    } catch (err) {
      return NextResponse.json({ error: err?.message?.startsWith('Csak') ? err.message : 'Ezt a képet nem sikerült feldolgozni. Próbáld egy másik fájllal.' }, { status: 400 });
    }
    const saved = await put('products/termek.webp', webp, { access: 'public', addRandomSuffix: true, contentType: 'image/webp', cacheControlMaxAge: 31536000 });
    return NextResponse.json({ success: true, url: saved.url });
  } catch (error) {
    console.error('product image upload error:', error);
    await logSystemError('admin-preorders: termékkép', error);
    return NextResponse.json({ error: 'A feltöltés nem sikerült. Próbáld újra.' }, { status: 500 });
  }
}
