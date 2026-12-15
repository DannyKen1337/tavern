// A Facebook-poszt linkje a kártyán („Megnézem a Facebookon”).
// A Graph API permalink_url-je (2026-12) „facebook.com/<belső azonosító>/posts/<poszt>” alakú; a belső azonosító nem
// a bolt oldaláé, és bejelentkezve, illetve a Facebook-alkalmazásban (telefonon, a PWA-ból is) „A tartalom nem érhető el”
// hibát ad. Ezért a sima posztokhoz a link a poszt azonosítójából (<oldal>_<poszt>) készül, a bolt valódi
// oldal-azonosítójával: permalink.php?story_fbid=<poszt>&id=<oldal> (ezt a böngésző és az alkalmazás is megnyitja).
// A reel / videó / fotó linkje (nem „/posts/”) marad, ahogy a Facebook adja.
export function facebookPostUrl(id, permalink) {
  const m = /^(\d+)_(\d+)$/.exec(String(id || ''));
  if (m && (!permalink || /\/posts\//.test(permalink))) return `https://www.facebook.com/permalink.php?story_fbid=${m[2]}&id=${m[1]}`;
  return permalink || null;
}
