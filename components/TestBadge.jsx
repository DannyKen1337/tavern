import { isTestEnv } from '@/lib/testEnv';
import TestBadgeView from '@/components/TestBadgeView';

// A tesztkörnyezet jelzése minden oldal alján (lib/testEnv.js), hogy ne lehessen összekeverni az élő oldallal.
// A jelzés nem fogja el a kattintást, a mellette lévő link a teszt postafiókot nyitja, a × elrejti (TestBadgeView);
// élesben nem jelenik meg.
export default function TestBadge() {
  if (!isTestEnv()) return null;
  return <TestBadgeView />;
}
