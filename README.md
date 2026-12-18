# SerCut

Editeur video local, fork independant d'[OpenCut](https://opencut.app).

SerCut fonctionne entierement dans votre navigateur. Il n'a besoin d'aucun
compte, d'aucune base de donnees et d'aucun backend : un `git clone` +
`bun install` + `build` suffit pour l'utiliser.

> **SerCut est un fork independant. Il n'est pas associe a OpenCut ni a
> l'equipe d'OpenCut.** Le credit et le lien vers l'original sont dans
> [NOTICE](NOTICE).

---

## Ce que fait SerCut (v0.1)

- Montage video multi-piste dans le navigateur (Chrome)
- Export MP4/WebM local, sans upload
- Effets GPU (flou, aberration chromatique, grain, glitch, LUT, CRT...)
- Transitions, animations d'entree/sortie, filtres et reglages
- Interface entierement en francais
- Fonctionne hors ligne apres le premier chargement

**Limites connues en v0.1 :**

- Fonctions IA (voix off, musique generee, sous-titres par IA) : **non
  disponibles en v0.1** (backend requis). Prevues en v0.2.
- LUT importees (.cube) : pas de persistance entre sessions (canvas HALD
  en memoire seulement).
- Whisper (sous-titres automatiques) : charge le modele depuis Hugging
  Face lors du premier usage, necessite Internet.
- Chrome uniquement (WebGPU requis).

---

## Prerequis

| Outil     | Version minimum | Version de ce depot |
|-----------|----------------|---------------------|
| Bun       | 1.1.0          | **1.2.18**          |
| Rust      | 1.75           | selon `rustup`      |
| wasm-pack | 0.13           | selon `cargo install wasm-pack` |
| Node.js   | non requis directement (Bun suffit) | -- |

Les versions Bun et Next.js epinglees dans `package.json` sont :
- `bun@1.2.18`
- `next@16.1.3`

---

## Installation (clone + build)

```sh
# 1. Cloner
git clone <url-du-depot> sercut
cd sercut

# 2. Construire le moteur WASM (Rust -> WebAssembly)
#    Necessite Rust et wasm-pack
rustup target add wasm32-unknown-unknown
wasm-pack build rust/wasm --target bundler --out-dir pkg

# 3. Installer les dependances JS
bun install

# 4. Copier et adapter les variables d'environnement
cp apps/web/.env.example apps/web/.env.local
# Par defaut APP_MODE=local, aucune variable supplementaire requise

# 5. Construire l'application
cd apps/web
APP_MODE=local bun run build

# 6. Demarrer
bun run start
```

L'application ecoute sur `http://127.0.0.1:3100`.
Ouvrir `http://127.0.0.1:3100/montage` dans Chrome.

> Si le port 3100 est deja pris, passer `PORT=xxxx` devant `bun run start`.

---

## Developpement

```sh
cd apps/web
APP_MODE=local bun run dev
```

Le serveur de developpement ecoute sur `http://127.0.0.1:3100`.

---

## Tests

```sh
# Tests unitaires (depuis la racine)
bun test

# Tests unitaires de la couche pince seulement
cd apps/web && bun test src/pince

# Verification TypeScript (toleree a 14 erreurs d'origine OpenCut)
cd apps/web && bunx tsc --noEmit -p .
```

---

## Structure

```
apps/web/src/pince/   -- code ajoute par SerCut (fork)
apps/web/src/         -- code d'OpenCut (modifie selon PINCE.md)
rust/                 -- moteur de rendu WebGPU/WASM
```

Les modifications apportees aux fichiers d'OpenCut sont listees dans
[PINCE.md](PINCE.md).

---

## Configuration avancee

Le fichier `apps/web/.env.example` documente toutes les variables.
En mode `APP_MODE=local` (defaut), seul `NEXT_PUBLIC_SITE_URL` est utile.

Pour activer le backend (base de donnees, auth, studio IA) : passer en
`APP_MODE=server` et renseigner les variables marquees "server" dans
`.env.example`.

---

## Licence

Le code d'OpenCut est sous licence MIT (voir [LICENSE](LICENSE)).
Le code ajoute par SerCut est egalement sous licence MIT (voir [NOTICE](NOTICE)).

Credit : [OpenCut](https://opencut.app) -- base de ce fork, licence MIT.
