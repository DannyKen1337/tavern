"use client";
import { useEffect, useRef, useState } from 'react';
import { Button, message } from 'antd';
import { ArrowLeftOutlined, ArrowRightOutlined, DeleteOutlined, CloudUploadOutlined, LoadingOutlined } from '@ant-design/icons';

const TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_BYTES = 8 * 1024 * 1024;
const SEND_LIMIT = 4 * 1024 * 1024;
const MAX_IMAGES = 8;

async function shrink(file) {
  if (file.size <= SEND_LIMIT || typeof createImageBitmap !== 'function') return file;
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.9));
  return blob ? new File([blob], 'kep.jpg', { type: 'image/jpeg' }) : file;
}

async function upload(file) {
  const body = new FormData();
  body.append('image', await shrink(file));
  const res = await fetch('/api/admin-preorders/image', { method: 'POST', body });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.url) throw new Error(data?.error || 'A feltöltés nem sikerült.');
  return data.url;
}

export default function ProductImagesField({ value, onChange }) {
  const images = Array.isArray(value) ? value : [];
  const [busy, setBusy] = useState(0);
  const [over, setOver] = useState(false);
  const input = useRef(null);
  const [messageApi, contextHolder] = message.useMessage();
  const latest = useRef(images);
  useEffect(() => { latest.current = images; }, [images]);

  const add = async (files) => {
    const list = [...files];
    const room = MAX_IMAGES - latest.current.length - busy;
    if (room <= 0) { messageApi.warning(`Legfeljebb ${MAX_IMAGES} kép tölthető fel.`); return; }
    const picked = list.slice(0, room);
    if (list.length > room) messageApi.warning(`Csak ${room} kép fért még el.`);
    for (const f of picked) {
      if (!TYPES.includes(f.type)) { messageApi.error(`${f.name}: csak JPG, PNG vagy WebP lehet.`); continue; }
      if (f.size > MAX_BYTES) { messageApi.error(`${f.name}: legfeljebb 8 MB lehet.`); continue; }
      setBusy(b => b + 1);
      try {
        const url = await upload(f);
        latest.current = [...latest.current, url];
        onChange?.(latest.current);
      } catch (e) {
        messageApi.error(e.message);
      } finally {
        setBusy(b => b - 1);
      }
    }
  };

  const move = (i, d) => {
    const next = [...images];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    onChange?.(next);
  };
  const remove = (i) => onChange?.(images.filter((_, j) => j !== i));

  return (
    <div className="flex flex-col gap-3" data-termekkepek>
      {contextHolder}
      {images.length > 0 && (
        <ul className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {images.map((src, i) => (
            <li key={src} className="relative rounded-lg overflow-hidden border border-[#2a2022] bg-[#120d0e]" data-termekkep>
              <img src={src} alt={i === 0 ? 'Borítókép' : `${i + 1}. kép`} className="block w-full aspect-square object-cover" />
              {i === 0 && <span className="absolute top-2 left-2 rounded-md bg-[#E5B15D] px-2 py-0.5 text-xs font-bold text-black" data-borito>Borító</span>}
              <div className="flex items-center justify-between gap-1 p-1 bg-[#191314]">
                <Button type="text" icon={<ArrowLeftOutlined />} disabled={i === 0} onClick={() => move(i, -1)} aria-label={`${i + 1}. kép előrébb`} style={{ width: 44, height: 44, color: '#E0D6C8' }} />
                <Button type="text" danger icon={<DeleteOutlined />} onClick={() => remove(i)} aria-label={`${i + 1}. kép törlése`} style={{ width: 44, height: 44 }} data-kep-torles />
                <Button type="text" icon={<ArrowRightOutlined />} disabled={i === images.length - 1} onClick={() => move(i, 1)} aria-label={`${i + 1}. kép hátrébb`} style={{ width: 44, height: 44, color: '#E0D6C8' }} />
              </div>
            </li>
          ))}
        </ul>
      )}
      {images.length + busy < MAX_IMAGES && (
        <button
          type="button"
          onClick={() => input.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); add(e.dataTransfer.files); }}
          className={`flex min-h-[112px] flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed px-4 py-5 text-center transition-colors ${over ? 'border-[#E5B15D] bg-[#2a1d12]' : 'border-[#4A2E33] bg-[#140f10] hover:border-[#E5B15D]'}`}
          data-kep-feltoltes
        >
          {busy ? <LoadingOutlined style={{ fontSize: 24, color: '#E5B15D' }} /> : <CloudUploadOutlined style={{ fontSize: 24, color: '#E5B15D' }} />}
          <span style={{ color: '#E0D6C8', fontWeight: 600 }}>{busy ? 'Feltöltés…' : 'Húzd ide a képeket, vagy kattints a választáshoz'}</span>
          <span style={{ color: '#9a8a8c', fontSize: 13 }}>JPG, PNG vagy WebP, legfeljebb 8 MB. Az első kép lesz a borító.</span>
        </button>
      )}
      <input ref={input} type="file" accept={TYPES.join(',')} multiple hidden onChange={(e) => { add(e.target.files); e.target.value = ''; }} data-kep-input />
    </div>
  );
}
