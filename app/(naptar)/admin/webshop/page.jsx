import WebshopAdminPage from './WebshopAdminPage';

export const metadata = { title: 'Webshop – Tavern Admin', robots: { index: false } };

export default async function Page({ searchParams }) {
  const { nezet } = await searchParams;
  return <WebshopAdminPage initialTab={typeof nezet === 'string' ? nezet : ''} />;
}
