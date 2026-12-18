#!/usr/bin/env bash
# deploy-wasm-local.sh
# Recompile le moteur Rust/WASM et le depose dans les deux emplacements
# node_modules que Next.js peut resoudre.
# Idempotent -- relancer apres tout `bun install` pour ecraser le cache de bun.
#
# Usage : bash scripts/deploy-wasm-local.sh   (depuis la racine du depot)

set -euo pipefail

# --- racine du depot (chemin absolu, tolerant aux appels hors-racine) ---
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

# --- 1. Chaine Rust/wasm-pack ---
source "$HOME/.cargo/env"

# --- 2. Build WASM ---
echo "[deploy-wasm] Build wasm-pack (cible bundler)..."
"$HOME/.npm-global/bin/bun" run build:wasm

# --- 3. Mise en place dans les deux emplacements node_modules ---
PKG="$REPO_ROOT/rust/wasm/pkg"

ARTEFACTS=(
    opencut_wasm.js
    opencut_wasm_bg.js
    opencut_wasm_bg.wasm
    opencut_wasm.d.ts
    opencut_wasm_bg.wasm.d.ts
    package.json
    README.md
)

copier_vers() {
    local dest="$1"
    echo "[deploy-wasm] Nettoyage et copie vers $dest ..."
    rm -rf "$dest"
    mkdir -p "$dest"
    for f in "${ARTEFACTS[@]}"; do
        cp "$PKG/$f" "$dest/$f"
    done
}

# Emplacement racine (reference canonique)
copier_vers "$REPO_ROOT/node_modules/opencut-wasm"

# Emplacement apps/web -- c'est celui que Next.js resout reellement
# (cree si absent, ecrase si present)
copier_vers "$REPO_ROOT/apps/web/node_modules/opencut-wasm"

# --- 4. Vider le cache webpack pour forcer la prise en compte du nouveau WASM ---
echo "[deploy-wasm] Vidage du cache webpack (apps/web/.next/cache)..."
rm -rf "$REPO_ROOT/apps/web/.next/cache"

# --- 5. Verification ---
echo "[deploy-wasm] md5sum du .wasm deploye dans apps/web/node_modules/opencut-wasm :"
md5sum "$REPO_ROOT/apps/web/node_modules/opencut-wasm/opencut_wasm_bg.wasm"
echo "[deploy-wasm] Deploiement termine."
