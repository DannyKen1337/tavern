#!/bin/bash
# Tavern tesztkörnyezet a Macen (az asztali „Tavern teszt” mappa „1. Indítás” ikonja indítja; a Windowson ugyanez a
# teszt-inditas.ps1). A mostani munkapéldányt futtatja (http://localhost:3100) a teszt adatbázissal (TavernTeszt,
# lib/testEnv.js): csak a tesztfiókokkal lehet belépni, levél és telefonos értesítés nem megy ki. A beállítások
# (adatbázis címe, kulcsok) a repón kívül vannak: ~/Library/Application Support/TavernTeszt/env (az első indítás
# elkészíti; csak a MONGODB_URI-t kell beírni). Az első sikeres indításkor átmásolja az éles adatokat a teszt
# adatbázisba. Ha már fut, újraindítja a legfrissebb változattal. Az ablak bezárásakor (vagy Ctrl+C-re) a szerver leáll. --no-open: nem nyitja meg a böngészőt.
REPO="$(cd "$(dirname "$0")/.." && pwd)"
DIR="${TAVERN_TESZT_DIR:-$HOME/Library/Application Support/TavernTeszt}"
ENVFILE="$DIR/env"
COPYMARK="$DIR/elso-masolat-kesz"
PORT=3100
URL="http://localhost:$PORT/admin"
OPEN=1; [ "$1" = "--no-open" ] && OPEN=0
# az ikonokról indítva nincs betöltve a terminál beállítása: a node helye (Homebrew / nvm)
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
command -v node >/dev/null 2>&1 || { N=$(ls -d "$HOME"/.nvm/versions/node/*/bin 2>/dev/null | sort -V | tail -1); [ -n "$N" ] && export PATH="$N:$PATH"; }
cd "$REPO" || exit 1
printf '\033]0;Tavern tesztkörnyezet\007'
echo "Tavern tesztkörnyezet – $URL"
echo "Leállítás: zárd be ezt az ablakot (vagy Ctrl+C)."
echo

wait_close() { echo; read -r -n 1 -p "Nyomj meg egy gombot a bezáráshoz…"; exit 1; }

# első indításkor a beállítófájl elkészül (a kulcsok véletlenszerűek); csak az adatbázis címét kell beírni
if [ ! -f "$ENVFILE" ]; then
  mkdir -p "$DIR"; chmod 700 "$DIR"
  (umask 077; cat > "$ENVFILE" <<EOF
# Tavern tesztkörnyezet beállításai (scripts/teszt-inditas.sh). Ne töltsd fel sehova.
# A MongoDB Atlas kapcsolódási címe (Atlas › Connect › Drivers), ugyanaz a fürt, mint az élő oldalé:
MONGODB_URI=
MONGODB_DB=TavernTeszt
TEST_ENV=1
TEST_USERS=admin.DannyKen,TavernAdmin
JWT_SECRET=$(openssl rand -hex 24)
TEST_SETUP_SECRET=$(openssl rand -hex 24)
# Ha a tesztben kimenő leveleket is látni szeretnéd, ide írd a saját címed (különben nem megy ki levél):
# TEST_MAIL_TO=
EOF
  )
fi

# a beállítások betöltése (a Node olvassa be, így az idézőjelek és különleges karakterek is rendben vannak)
eval "$(node -e 'const { parseEnv } = require("node:util"); const fs = require("node:fs"); for (const [k, v] of Object.entries(parseEnv(fs.readFileSync(process.argv[1], "utf8")))) if (/^[A-Z_][A-Z0-9_]*$/.test(k)) console.log(`export ${k}='"'"'${String(v).replace(/'"'"'/g, `'"'"'\\'"'"''"'"'`)}'"'"'`);' "$ENVFILE")"
if [ -z "$MONGODB_URI" ] || [ "$MONGODB_URI" = "[Sensitive]" ]; then
  echo "Hiányzik az adatbázis címe (MONGODB_URI) a beállításokból. Megnyitom a fájlt: írd be a MongoDB Atlas"
  echo "kapcsolódási címét (Atlas › Connect › Drivers) a MONGODB_URI= után, mentsd el, és indítsd újra."
  open -e "$ENVFILE"
  wait_close
fi
if lsof -ti "tcp:$PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  # egy napok óta futó szerver régi kódot adhat: leállítjuk, és megvárjuk, amíg a régi indító ablaka is végez
  # (az a leálláskor a porton lévő szervert is leállítja, különben az újat vinné el)
  echo "A tesztkörnyezet már futott: újraindítom a legfrissebb változattal…"
  lsof -ti "tcp:$PORT" -sTCP:LISTEN 2>/dev/null | xargs kill -TERM 2>/dev/null
  for i in $(seq 1 20); do
    OTHERS="$(pgrep -f '^/bin/bash /.*/scripts/teszt-inditas\.sh( --no-open)?$' | grep -vx "$$")"
    PORTPID="$(lsof -ti "tcp:$PORT" -sTCP:LISTEN 2>/dev/null)"
    [ -z "$OTHERS$PORTPID" ] && break
    [ "$i" = 10 ] && echo $OTHERS $PORTPID | xargs kill -TERM 2>/dev/null
    [ "$i" = 16 ] && echo $OTHERS $PORTPID | xargs kill -9 2>/dev/null
    sleep 1
  done
fi
# a korábban lefordított kód törlése, hogy biztosan a mostani fusson
rm -rf "$REPO/.next-teszt/dev"

# külön build-mappa (.next-teszt), hogy a tesztek szerverével (.next) ne akadjon össze
export NEXT_DIST_DIR=.next-teszt
# belépés nélkül a belépőre visz (nem az élő oldalra): lib/testEnv.js isLocalTest
export TEST_LOCAL=1
# a webshop próbafizetéssel megy (Stripe-kulcs nélkül; lib/stripe.js paymentMode), a beállítófájl felülírhatja
export SHOP_MOCK_MODE="${SHOP_MOCK_MODE:-true}"
# a weboldal linkjei (Naptár, Előrendelés, Ligák, Asztalfoglalás, a beágyazott ablakok) a tesztkörnyezetre mutassanak, ne az
# élő oldalra (weblap/lib/calendar.js CALENDAR_URL; APP_URL; lib/storeInfo.js); a beállítófájl felülírhatja
export CALENDAR_URL="${CALENDAR_URL:-http://localhost:$PORT}" APP_URL="${APP_URL:-http://localhost:$PORT}" NEXT_PUBLIC_SITE_URL="${NEXT_PUBLIC_SITE_URL:-http://localhost:$PORT}"
node node_modules/next/dist/bin/next dev -p "$PORT" &
PID=$!

stop() {
  trap - EXIT INT TERM HUP
  echo; echo "Leállítás…"
  pkill -TERM -P "$PID" 2>/dev/null; kill -TERM "$PID" 2>/dev/null
  sleep 1
  lsof -ti "tcp:$PORT" -sTCP:LISTEN 2>/dev/null | xargs kill -9 2>/dev/null
  exit 0
}
trap stop EXIT INT TERM HUP

# ha elindult: az első indításkor átmásolja az éles adatokat (az élőt csak olvassa), majd megnyitja a böngészőben
READY=0
for _ in $(seq 1 180); do
  if [ "$(curl -s -o /dev/null -w '%{http_code}' --max-time 60 "$URL")" != "000" ]; then READY=1; break; fi
  kill -0 "$PID" 2>/dev/null || break
  sleep 1
done
if [ "$READY" = 1 ] && [ ! -f "$COPYMARK" ]; then
  echo; echo "Első indítás: friss másolat az éles adatokról a teszt adatbázisba (az élőt csak olvassa)…"
  if curl -sf -X POST -H "Authorization: Bearer $TEST_SETUP_SECRET" --max-time 300 "http://localhost:$PORT/api/test-env" >/dev/null; then
    touch "$COPYMARK"; echo "Kész."
  else
    echo "A másolás nem sikerült. A következő indításkor újra próbálja."
  fi
fi
[ "$READY" = 1 ] && [ "$OPEN" = 1 ] && open "$URL"
[ "$READY" = 1 ] && { echo; echo "Fut: $URL"; }
wait "$PID"
