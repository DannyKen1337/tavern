"use client";
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function ThanksRefresh({ every = 3000, times = 6 }) {
  const router = useRouter();
  useEffect(() => {
    let n = 0;
    const id = setInterval(() => {
      n += 1;
      router.refresh();
      if (n >= times) clearInterval(id);
    }, every);
    return () => clearInterval(id);
  }, [router, every, times]);
  return null;
}
