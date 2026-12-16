// Nevezési díj az eseményeknél (2026-12-16, a felhasználó kérése): nem kötelező mező, ha ki van töltve, forintban
// látszik (naptár, eseményoldal, visszaigazoló levél, Google-jelölés). A Riftbound eseményeknél nem kell (az ár a
// saját oldalukon van), a közösségi eseményeknél nincs jelentkezés, ezért ott sem. A Pokémon prerelease-nél „Ár” a neve.
import { validPrice } from './prerelease.js';
import { isPokemonPrerelease, isCommunityEvent } from './eventTypes.js';

export const RIFTBOUND = 'Riftbound';

// Kell-e nevezési díj mező ehhez az eseményhez (az admin űrlapja is ezt nézi)
export const feeAllowed = (evt) => !!evt && evt.category !== RIFTBOUND && !isCommunityEvent(evt);

// Az esemény nevezési díja forintban, vagy null (nincs megadva, vagy ennél az eseménynél nem jelenik meg)
export const entryFee = (evt) => (feeAllowed(evt) && validPrice(evt.price) ? evt.price : null);

export const feeLabel = (evt) => (isPokemonPrerelease(evt) ? 'Ár' : 'Nevezési díj');
