"use client";
import { useEffect } from 'react';
import { clearCart } from '@/lib/shop/cart';

export default function ShopClearCart() {
  useEffect(() => { clearCart(); }, []);
  return null;
}
