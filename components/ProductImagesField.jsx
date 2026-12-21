"use client";
import { useEffect, useRef, useState } from 'react';
import { Button, message } from 'antd';
import f from './ProductImagesField.module.css';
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
        <ul className={f.grid}>
          {images.map((src, i) => (
            <li key={src} className={f.tile} data-termekkep>
              <img src={src} alt={i === 0 ? 'Borítókép' : `${i + 1}. kép`} />
              {i === 0 && <span className={f.cover} data-borito>Borítókép</span>}
              <div className={f.tools}>
                <Button type="text" size="small" icon={<ArrowLeftOutlined />} disabled={i === 0} onClick={() => move(i, -1)} aria-label={`${i + 1}. kép előrébb`} />
                <Button type="text" size="small" danger icon={<DeleteOutlined />} onClick={() => remove(i)} aria-label={`${i + 1}. kép törlése`} data-kep-torles />
                <Button type="text" size="small" icon={<ArrowRightOutlined />} disabled={i === images.length - 1} onClick={() => move(i, 1)} aria-label={`${i + 1}. kép hátrébb`} />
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
          className={`${f.drop} ${over ? f.over : ''}`}
          data-kep-feltoltes
        >
          {busy ? <LoadingOutlined style={{ fontSize: 24, color: '#E5B15D' }} /> : <CloudUploadOutlined style={{ fontSize: 24, color: '#E5B15D' }} />}
          <span style={{ color: '#E0D6C8', fontWeight: 700 }}>{busy ? 'Feltöltés…' : 'Húzd ide a képeket, vagy kattints a választáshoz'}</span>
          <span style={{ color: '#a89c98', fontSize: 13 }}>JPG, PNG vagy WebP, legfeljebb 8 MB. Az első kép lesz a borító.</span>
        </button>
      )}
      <input ref={input} type="file" accept={TYPES.join(',')} multiple hidden onChange={(e) => { add(e.target.files); e.target.value = ''; }} data-kep-input />
    </div>
  );
}
