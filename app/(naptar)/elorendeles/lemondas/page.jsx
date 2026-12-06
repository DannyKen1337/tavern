import { getTavernDb } from '@/lib/mongodb';
import { toObjectId } from '@/lib/preorderData';
import { validToken, cancelBlockReason } from '@/lib/preorderCancel';
import { storeLabel } from '@/lib/preorders';
import PreorderCancelConfirm from '@/components/PreorderCancelConfirm';
import { getPlayerAccount } from '@/lib/playerAccount';

export const metadata = { title: 'Előrendelés lemondása – Tavern', robots: { index: false } };

// A visszaigazoló levélben kapott lemondó link oldala (lib/preorderCancel.js). A lemondás csak a gombra történik meg
// (POST), mert a levelezők linkellenőrzői előre megnyithatják a linket.
export default async function PreorderCancelPage({ searchParams }) {
  const { token } = await searchParams;
  let row = null, product = null;
  if (validToken(token)) {
    try {
      const db = await getTavernDb();
      row = await db.collection('preorders').findOne({ cancelToken: token }, { projection: { productId: 1, quantity: 1, pickupStore: 1, handedOverAt: 1, paidAt: 1 } });
      const oid = row && toObjectId(row.productId);
      product = oid ? await db.collection('preorder_products').findOne({ _id: oid }, { projection: { name: 1 } }) : null;
    } catch {
      row = null;
    }
  }
  const blocked = row && cancelBlockReason(row);
  // belépett játékos: vissza a fiókjába (onnan is ide visz a lemondás)
  const signedIn = !!(await getPlayerAccount());
  return (
    <main className="min-h-screen bg-[#121212] flex items-center justify-center p-4">
      <div className="bg-[#1a1012] p-8 rounded-2xl border-2 border-[#4A2E33] shadow-xl w-full max-w-lg text-center" data-lemondas>
        <h1 className="text-3xl font-bold text-[#E5B15D] font-serif mb-4">Előrendelés lemondása</h1>
        {!row ? (
          <p className="text-[#E0D6C8]">Ez a link már nem érvényes. Lehet, hogy már lemondtad ezt az előrendelést, vagy a bolt törölte.</p>
        ) : blocked ? (
          <p className="text-[#E0D6C8]" data-lemondas-tiltva>{blocked}</p>
        ) : (
          <PreorderCancelConfirm token={token} productName={product?.name || 'a termék'} quantity={row.quantity} store={row.pickupStore ? storeLabel(row.pickupStore) : ''} />
        )}
        <p className="mt-6 flex justify-center gap-6"><a href="/elorendeles" className="text-[#E5B15D] inline-flex items-center min-h-[44px]">Előrendelések</a>{signedIn && <a href="/fiok" className="text-[#E5B15D] inline-flex items-center min-h-[44px]" data-fiok-link>Fiókom</a>}</p>
      </div>
    </main>
  );
}
