#!/usr/bin/env bash
# Avvio con un solo comando del "cervello" OFFsong.
# Uso (dopo l'installazione dell'alias): digita  cervello
#
# Non fa 'git pull' qui: al concerto non c'è internet. Per aggiornare usa
# l'alias  aggiorna  (a casa, con internet).

DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$DIR" || exit 1

# Evita che il telefono si addormenti / sospenda la CPU (se disponibile).
command -v termux-wake-lock >/dev/null 2>&1 && termux-wake-lock

if ! command -v node >/dev/null 2>&1; then
  echo "❌ Node non trovato. Installa con:  pkg install -y nodejs"
  exit 1
fi

echo "Avvio il cervello OFFsong…  (per fermarlo: Ctrl+C)"
exec node server.js
