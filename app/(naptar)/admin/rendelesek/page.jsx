import { redirect } from 'next/navigation';

export default function OrdersPage() {
  redirect('/admin/webshop?nezet=rendelesek');
}
