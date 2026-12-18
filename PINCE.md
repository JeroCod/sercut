# Fork pince d'OpenCut

Montage du studio pince. Base : OpenCut, tag `pre-rewrite` (commit `238750c`), licence MIT
(voir `LICENSE`). Branche `pince`.

- Construire : `cd apps/web && APP_MODE=local bun run build`.
- Demarrer : `cd apps/web && bun run start` -- ecoute sur `http://127.0.0.1:3100`.
- Moteur WASM local : `bash scripts/deploy-wasm-local.sh` (a relancer apres tout `bun install`) -- doc : `docs/pince/build-wasm.md`.
- Tests de l'extension : `cd apps/web && bun test src/pince`.

## Règle
Tout le code ajouté vit dans `apps/web/src/pince/`. Les fichiers d'OpenCut ne reçoivent que
des accroches courtes, listées ici. Ne pas toucher au moteur (rendu, stockage, animation,
ripple, `opencut-wasm`, format de projet) sans besoin mesuré.

## Accroches dans le code d'OpenCut
| Fichier | Raison |
|---|---|
| `src/env/web.ts` | SerCut : schéma Zod par mode (superRefine) ; variables serveur optionnelles en mode local, exigées en mode server ; import de `appMode()` depuis `env/mode.ts` |
| `apps/web/.env.example` | SerCut : APP_MODE documenté, variables serveur commentées par défaut |
| `src/db/index.ts` | SerCut : proxy paresseux -- `getDb()` n'est appele qu'au premier acces a une propriete, pas au chargement du module ; en mode local, le module peut etre charge sans DB |
| `src/auth/server.ts` | SerCut : `creerAuth()` guarde par `appMode()` ; imports require() synchrones de betterAuth/Redis/db uniquement en mode server ; `auth` vaut null en local |
| `src/auth/rate-limit.ts` | SerCut : `getRateLimit()` guarde par `appMode()` ; en local, `checkRateLimit` retourne toujours `{ success: true, limited: false }` |
| `src/app/api/auth/[...all]/route.ts` | SerCut : handler unifie GET/POST ; retourne 404 en mode local sans charger betterAuth |
| `src/app/api/feedback/route.ts` | SerCut : retourne 404 en mode local ; imports dynamiques de `checkRateLimit` et `submitFeedback` uniquement en mode server |
| `src/app/api/sounds/search/route.ts` | SerCut : non-null assertion sur `FREESOUND_API_KEY` (vérifiée par superRefine en mode server) |
| `src/components/editor/panels/properties/hooks/use-keyframed-param-property.ts` | lit le contexte `DiffererCommitContext` de pince (`pince/barre/proprietes/differer-commit.tsx`) : si vrai, `onCommit` est muet et les aperçus s'accumulent jusqu'au « Valider » du panneau Transformer (lot 8, une seule annulation par session) |
| `apps/web/next.config.ts` | `basePath: "/montage"`, `NEXT_PUBLIC_BASE_PATH` ; `ignoreBuildErrors` (deux versions de Next dans le dépôt) ; `NEXT_PUBLIC_APP_MODE` inliné au build pour que le client connaisse le mode (fix SerCut vague-correction) |
| `src/fonts/google-fonts.ts`, `src/stickers/providers/flags.ts`, `src/services/renderer/effect-preview.ts`, `src/app/metadata.ts`, `src/site/brand.ts` | chemins bruts vers `public/` préfixés par `asset()` ; SerCut task-5 : `brand.ts` SITE_URL mis a 127.0.0.1:3100, titre renomme SerCut ; `metadata.ts` alt OG et creator Twitter mis a jour |
| `src/services/renderer/effect-preview.ts` | `resolveEffectPasses` appele avec `time: 0` (aperçu statique, pas de lecture animee) |
| `src/app/page.tsx` | l'accueil public d'OpenCut redirige vers la liste des projets |
| `src/services/storage/components/storage-persistence-dialog.tsx` | fenêtre « protéger les montages » traduite (Firefox l'affiche à la première visite) |
| `src/components/providers/editor-provider.tsx` | sans WebGPU ni WebGL2, écran `SansGpu` en français au lieu d'une page blanche ; messages de chargement traduits ; garde « Quitter le site ? » muette pour le rechargement d'une restauration (`rechargementVoulu`) |
| `src/services/renderer/scene-exporter.ts` | `installerReparationAvcc()` (en-tête H.264 de Firefox réparé à la sortie de l'encodeur) ; codec du son choisi par `choisirCodecAudio` (`pince/export/`) |
| `src/services/video-cache/service.ts` | position (`lastTime`) mise à jour à chaque image prise ; plus de tolérance de 50 ms ; images marquées d'une révision (`pince/optimisation/revisions.ts`) ; voies : un décodeur par fil de lecture (`pince/optimisation/voies.ts`, clé `<média>#<voie>@<taille>`, voies les moins servies fermées au-delà de 6, plafond souple : jamais une voie servie pour l'image en cours ou la précédente ; décodeur d'une voie fermée pendant son ouverture jeté) ; une demande dépassée ne reçoit plus l'image d'un autre temps |
| `src/services/renderer/scene-builder.ts`, `resolve.ts`, `nodes/video-node.ts`, `nodes/blur-background-node.ts` | `pinceVoie` : un clip qui porte une transition a son propre décodeur, une piste de superposition aussi (transition entre deux morceaux de la même vidéo, même vidéo sur deux pistes) ; le fond flou suit la voie de son clip |
| `src/services/renderer/canvas-renderer.ts`, `src/preview/components/index.tsx` | `noterRendu` / `apercuAJour` (`pince/optimisation/compositeur.ts`) : l'aperçu redessine sa tête quand un autre moteur (export, rendu d'essai) a dessiné dans le compositeur partagé ; `videoCache.debutImage()` au début de chaque rendu (plafond des voies) |
| `src/services/renderer/compositor/wasm-compositor.ts` | texture vidéo comparée aussi par révision (toiles recyclées par 3) ; `compterImage()` pour le badge « Rendu » |
| `src/app/diagnostic/page.tsx` | nouvelle page « Performances et compatibilité » (`pince/diagnostic/`) |
| `src/preview/components/index.tsx`, `src/preview/components/toolbar.tsx` | aperçu allégé : `useApercuAllege` (taille à l'écran, cadence) et sélecteur « Aperçu » (`pince/optimisation/apercu.ts`) ; le cache vidéo décode à la taille de `coteDecodage()`, pleine taille pendant l'export |
| `src/preview/components/index.tsx` | `noterApercu(image, enCours)` (`pince/optimisation/compositeur.ts`) au début et à la fin de chaque rendu de l'aperçu : `__pinceEssaiApercuPret()` dit aux parcours quand l'image de la tête est dessinée |
| `src/preview/components/index.tsx` | `<BarreRapide />` sous la barre de l'aperçu (`pince/barre/`) : outils selon la sélection et curseur unique (étude REA Videoleap) ; hôte des panneaux flottants de la barre rapide : un `<div>` en `absolute inset-0 z-20` (frère du `ContextMenu`, hors du viewport) passé à `<BarreRapide hotePanneau>` ; l'outil ouvert y est porté en cadre flottant au-dessus de l'image, la rangée reste visible |
| `src/preview/components/index.tsx`, `src/timeline/controllers/resize-controller.ts` | aperçu du bord pendant le trim : le contrôleur publie le temps du bord tiré (`forcerTempsApercu`, `pince/trim/apercu-bord.ts`), la boucle de rendu l'affiche à la place de la tête de lecture, effacé au relâchement |
| `src/app/layout.tsx` | `lang="fr"`, thème sombre forcé, `pince/theme.css` ; retrait de la mesure d'audience databuddy et de BotId ; police Inter servie en local (`pince/polices/inter.ts`, `next/font/local`), plus de `next/font/google` pour l'interface |
| `src/components/editor/editor-header.tsx` | onglets du studio ; retrait de l'avis et de la bascule de thème ; indicateur `IndicateurServeur` (« Enregistré sur le serveur », « Envoi… », « Hors ligne », « Conflit ») |
| `src/services/storage/service.ts` | sauvegarde serveur : `apresSauvegardeProjet` après chaque `saveProject` réussi, `apresSuppressionProjet` après `deleteProject` (`pince/serveur/accroche.ts`) ; `serializeProject` séparé de `saveProject` (projet en mémoire comparé avant une restauration automatique) |
| `src/core/managers/project-manager.ts` | `loadProject` : un montage absent de ce navigateur mais présent sur le serveur est restauré (`pince/serveur/restauration.ts`) avant l'ouverture ; renommer ou dupliquer un montage seulement sur le serveur : « Ouvre-le une fois pour le renommer » (plus de « Réessaie dans un instant ») |
| `src/app/projects/page.tsx` | onglets du studio à la place du fil d'Ariane ; retrait des nouveautés d'OpenCut ; liste fusionnée avec les montages du serveur (`useListeFusionnee`), pastille « Sur le serveur » ; boutons des actions groupées nommés (`aria-label`) |
| `src/components/editor/panels/assets/views/assets.tsx`, `src/project/components/delete-project-dialog.tsx` | restes anglais traduits : « Supprimer N médias », « N montages et tous leurs fichiers », bouton « Supprimer les N montages » |
| `src/app/editor/[project_id]/page.tsx` | retrait de l'accueil et des nouveautés d'OpenCut ; lot 7 : colonne properties supprimée (3e ResizablePanel + sa ResizableHandle + import PropertiesPanel + setPanel properties dans onLayout) |
| `src/panels/layout.ts` | lot 7 : PANEL_CONFIG sans properties, preview: 75 |
| `src/editor/panel-store.ts` | lot 7 : PanelSizes sans properties, version 3, migratePanelSizes exportée (preview absorbe l'ancien properties) |
| `src/timeline/components/timeline-element.tsx` | lot 7 : EffectsButton rebranché sur demanderOutil("effets", element.id) ; import usePropertiesStore retiré de ce composant |
| `src/params/index.ts` | lot 9F2 : type de param `lutSelect` (comme `select` mais sans `options` statiques, choix dynamiques) ajouté à l'union `ParamDefinition`, à `getParamChannelLayout` (chaîne) et à `coerceParamValue` (toute chaîne acceptée, pas de liste à valider) |
| `src/components/editor/panels/properties/components/property-param-field.tsx` | lot 9F2 : bloc de rendu `lutSelect` (composant `LutSelectParamField`) : `<Select>` dont les options = looks internes (Identité, Témoin) + LUT importées lues dans `useLutsStore`, plus le bouton `DialogImportLut` (`pince/luts/`) ; l'import sélectionne aussitôt la LUT créée |
| `src/components/editor/panels/assets/assets-panel-store.tsx`, `index.tsx` | onglet « Galerie pince » en tête ; onglet « Audio » (`pince/son/panneau-audio.tsx`) à la place de « Sons » (Freesound, retiré tant qu'il n'y a pas de clé, code gardé : voir « Son ») ; libellés en français |
| `src/components/editor/panels/assets/tabbar.tsx` | pastille rouge « Enregistrement… » (`PastilleMicro`, `pince/son/micro.tsx`) sur l'icône de l'onglet Audio pendant une prise au micro |
| `src/timeline/drag.ts`, `src/timeline/controllers/drag-drop-controller.ts` | type de glisser `pince` : import de la création puis pose native ; un clip audio posé est marqué `params.pinceSorte` (`avecSorte`, `pince/son/sorte.ts`) |
| `src/components/ui/font-picker.tsx` | aperçus des polices : chemin préfixé par `asset()` |
| `src/components/editor/export-button.tsx` | destination de l'export (pince, Mac, les deux), envoi et reprise ; libellés en français ; SerCut task-4 : section Destination et EnvoiEnCours/EchecEnvoi/EnvoiReussi masqués en mode local |
| `src/services/renderer/scene-builder.ts`, `resolve.ts`, `compositor/frame-descriptor.ts`, `nodes/visual-node.ts` | transitions (`pince/transitions/rendu.ts`) : rôles sur les nœuds de la piste principale, clip rendu hors de ses bornes pendant la fenêtre (temps source, animations bornées), mélange (opacité, transformation, flou, masque de forme), voiles des fondus au noir/blanc ; même chemin pour l'aperçu et l'export |
| `src/commands/timeline/element/split-elements.ts` | la partie gauche d'un scindage perd la transition (elle reste sur la droite, sortante) et l'animation de sortie ; la partie droite perd l'animation d'entrée (`pince/scission.ts`) ; « garder seulement la gauche » est un trim de la fin : transition sortante et sortie gardées ; son : la gauche garde le fondu d'entrée, la droite le fondu de sortie (bornés à la partie), l'atténuation est rognée à chaque partie et recalée à droite, « garder seulement la droite » compris (`gainScission`, `pince/son/gain.ts`) |
| `src/timeline/update-pipeline.ts` | règle `paramsTrimDebut` (`pince/son/gain.ts`) : un début rogné (`startTime` et `trimStart` ensemble) recale l'atténuation du son sur le nouveau début, dans la même commande annulable |
| `src/commands/timeline/element/delete-elements.ts` | un clip dont le clip entrant est supprimé perd sa transition (même commande, donc annulable) |
| `src/timeline/components/timeline-track.tsx` | `<MarqueursJonctions />` : marqueurs de jonction de la piste principale |
| `src/timeline/components/timeline-toolbar.tsx` | `ToolbarButton` exporté (réutilisé par `pince/barre/historique.tsx`) ; `<BoutonsHistorique />` + séparateur insérés en tête de `ToolbarLeftSection` (boutons Annuler / Rétablir avec repères DOM `data-pince-annuler` / `data-pince-retablir`) |
| `src/services/renderer/scene-builder.ts`, `resolve.ts`, `nodes/visual-node.ts` | animations (`pince/animations/rendu.ts`) : `pinceAnimation` (animations lues et bornées) sur les nœuds vidéo, image et autocollant ; effet appliqué après les images clés dans `resolveVisualState` et `resolveTextNode`, donc aperçu et export |
| `src/timeline/components/timeline-element.tsx` | `<BandesAnimation />` : bandes sombres d'entrée et de sortie en bas du clip |
| `src/app/sitemap.ts` | SerCut : sitemap limité aux routes conservées (/projects, /diagnostic, /privacy, /terms) ; import de blog/query retiré |
| `src/components/footer.tsx` | SerCut : pied de page simplifié (Confidentialité + Conditions) ; marque SerCut ; liens SaaS (roadmap, blog, contributors, sponsors, brand) retirés |
| `src/components/header.tsx` | SerCut : navigation simplifiée (logo + bouton Montages) ; liens SaaS retirés |
| `src/components/editor/mobile-gate.tsx` | SerCut : lien « Feuille de route » remplacé par « Liste des montages » (/projects) |
| `src/components/editor/onboarding.tsx` | SerCut : lien roadmap retiré du texte de l'onboarding (étape 1) |
| `src/changelog/components/changelog-notification.tsx` | SerCut : bouton « See full changelog » retiré (page /changelog supprimée) |
| `src/pince/shell/studio-tabs.tsx` | SerCut : onglet « Générer » retiré ; marque renommée « SerCut » |
| `src/app/privacy/page.tsx` | SerCut : page remplacée par un résumé court et exact (IndexedDB, localStorage, Freesound, effacement) |
| `src/app/terms/page.tsx` | SerCut task-5 : titre/metadata renommes SerCut ; references « OpenCut » dans le texte des sections remplacees par « SerCut » ; email oss@opencut.app remplace par lien GitHub Issues |
| `src/env/web.ts` | SerCut : MARBLE_WORKSPACE_KEY et NEXT_PUBLIC_MARBLE_API_URL retirés du schéma et du superRefine |
| `src/env/__tests__/web.test.ts` | SerCut : références MARBLE retirées du test du schéma env |
| `src/site/social.ts` | SerCut vague-correction : `SOCIAL_LINKS.github` remplacé par placeholder `https://github.com/VOTRE_LOGIN/sercut` (à remplacer avant publication, voir docs/publication-sercut.md) |
| `src/site/social.ts`, `src/components/editor/editor-header.tsx`, `src/components/editor/onboarding.tsx` | SerCut finition : entrées `x` et `discord` retirées de `SOCIAL_LINKS` (ne pointaient plus que vers OpenCut) ; `DropdownMenuItem` Discord + `DropdownMenuSeparator` orphelin retirés du menu projet ; imports `FaDiscord` et `SOCIAL_LINKS` retirés des fichiers devenus sans usage ; étape 2 de l'onboarding : invitation Discord remplacée par « Profite de l'editeur et partage tes retours via le bouton Feedback. » |
| `src/components/icons/brand.tsx` | SerCut vague-correction : `OcMarbleIcon` et `OcDataBuddyIcon` supprimés (dead code depuis la suppression de external-tools.ts) |
| **Suppressions** (pages SaaS retirées) : `src/app/blog/`, `src/app/blog/[slug]/`, `src/app/changelog/`, `src/app/changelog/[version]/`, `src/app/sponsors/`, `src/app/roadmap/`, `src/app/contributors/`, `src/app/brand/`, `src/app/rss.xml/`, `src/blog/query.ts`, `src/blog/types.ts`, `src/site/external-tools.ts` | SerCut : surfaces SaaS et code Marble (clé de démo en dur supprimée) |
| Traduction en français de l'interface (≈ 125 fichiers, textes seulement) : `src/actions/**` (raccourcis, catégories, touches), `src/app/projects`, `src/app/editor`, `src/commands/**`, `src/components/**` (hors pages publiques), `src/core/managers`, `src/effects`, `src/graphics`, `src/guides`, `src/masks`, `src/media`, `src/params`, `src/preview`, `src/project`, `src/selection`, `src/sounds`, `src/speed`, `src/stickers`, `src/subtitles`, `src/text`, `src/timeline/**`, `src/transcription`, `src/background`, `src/feedback`, `src/services/{storage/quota,renderer/nodes,renderer/scene-exporter,video-cache,transcription}`. Non traduits : pages publiques (blog, roadmap…), onboarding (inutilisé), noms de pays des drapeaux, erreurs internes pour développeurs, migrations de stockage. Test : `node src/pince/__e2e__/francais.cjs <playwright-core> [dossier de captures]` (mots anglais témoins, échoue s'il en trouve ; « Volume » toléré car identique en français) | Interface en français (Chrome seul) |
| `src/subtitles/components/assets-view.tsx` | onglet Sous-titres : langue par défaut `fr` (était détection auto) ; sous le bouton Whisper local, `<SousTitresPince />` (`pince/son/sous-titres-panneau.tsx`, logique dans `pince/son/sous-titres.ts` : mixage du film en WAV 16 kHz mono, envoi `PUT /api/medias?role=voix`, génération `transcription`, lecture du SRT, insertion native en une étape annulable ; au-delà de 24 Mo, rien n'est envoyé ; attente tenue hors du composant par `pince/son/sous-titres-controleur.ts` : une seule transcription à la fois, montage vérifié avant la pose, reprise sans repayer) ; SerCut task-4 : bloc `<SousTitresPince />` masqué en mode local (`appMode() !== "local"`) |
| `src/params/registry.ts` | `BLEND_MODE_OPTIONS` dérivé de `MODES_FUSION` (`pince/fusion/modes.ts`), seule source de vérité : les libellés des modes de fusion (noms de Photoshop : Obscurcir, Superposition, Lumière tamisée) restent alignés sur l'outil Fusion de la barre |
| `src/services/renderer/scene-builder.ts`, `resolve.ts`, `nodes/visual-node.ts` | filtres et réglages Ajuster (`pince/filtres/rendu.ts`) : `pinceReglages` (plan lu dans les params) sur les nœuds vidéo et image ; la source du clip passe par `sourceFiltree` avant le moteur wasm, donc aperçu et export |
| `src/preview/components/toolbar.tsx` | menu de zoom de l'aperçu : « Ajuster » renommé « Cadrage » (ne pas confondre avec l'outil Ajuster) |
| `apps/web/src/timeline/audio-state.ts`, `src/core/managers/audio-manager.ts`, `src/media/audio.ts` | gain du clip : `resolveEffectiveAudioGain` multiplie par `facteurPince` (fondus d'entrée/sortie, atténuation ; `pince/son/gain.ts`) ; `hasGainAutomation` (= volume animé ou réglages pince) remplace `hasAnimatedVolume` dans l'automation de l'aperçu (`audio-manager.ts`) et le gain par échantillon de l'export (`media/audio.ts`, lu une fois par clip hors de la boucle des échantillons ; l'atténuation est décodée une fois par texte, cache de `gain.ts`) ; `hasAnimatedVolume` garde son sens (images clés), la ligne de volume reste éditable ; la forme d'onde (`buildWaveformGainSamples`) passe par `resolveEffectiveAudioGain` : elle montre les fondus |
| `src/timeline/audio-separation/index.ts` | « Extraire le son » : le clip audio extrait reprend les fondus et l'atténuation du clip vidéo (`paramsGainPince`, `pince/son/gain.ts`) ; sans cela le fondu posé sur la vidéo disparaissait du son |
| `rust/crates/effects/src/shaders/pixelate.wgsl` (nouveau) | fragment shader de mosaïque : quantifie les UV au centre du bloc de taille `scalars[0]` pixels, structure d'uniformes identique au flou (`EffectUniforms { resolution, direction, scalars }`) |
| `rust/crates/effects/src/pipeline.rs` (pipeline pixelate) | pipeline GPU `"pixelate"` enregistré dans `EffectPipeline::new()` ; `pack_pixelate_uniforms` : lit `u_taille` dans `scalars[0]`, `direction=[0,0]`, rejette les uniformes parasites |
| `apps/web/src/effects/definitions/pixelate.ts` (nouveau) | définition TS de l'effet Pixelisation : type `"pixelate"`, nom `"Pixelisation"`, param `taille` (number, défaut 12, 2-200), passe unique shader `"pixelate"` avec `u_taille` |
| `apps/web/src/effects/definitions/index.ts` (enregistrement) | `pixelateEffectDefinition` ajouté dans `defaultEffects` aux côtés de `blurEffectDefinition` |
| `rust/crates/effects/src/shaders/chromatic.wgsl` (nouveau) | fragment shader d'aberration chromatique : décale R et B dans des directions opposées le long de `direction`, d'une ampleur `scalars[0]` pixels (G échantillonné sans décalage) ; structure d'uniformes identique aux autres effets |
| `rust/crates/effects/src/pipeline.rs` (pipeline chromatic) | pipeline GPU `"chromatic"` enregistré dans `EffectPipeline::new()` ; `pack_chromatic_uniforms` : lit `u_intensite` dans `scalars[0]`, `u_direction` dans `direction`, `resolution=[w,h]`, rejette les uniformes parasites |
| `apps/web/src/effects/definitions/chromatic.ts` (nouveau) | définition TS de l'effet Aberration chromatique : type `"chromatic"`, nom `"Aberration chromatique"`, param `intensite` (number, défaut 4, 0-40), passe unique shader `"chromatic"` avec `u_intensite` et `u_direction=[1,0]` |
| `apps/web/src/effects/definitions/index.ts` (enregistrement) | `chromaticEffectDefinition` ajouté dans `defaultEffects` aux côtés de `blurEffectDefinition` et `pixelateEffectDefinition` |
| `rust/crates/effects/src/shaders/sharpen.wgsl` (nouveau) | fragment shader de netteté (unsharp mask 3x3) : echantillonne le pixel central et ses 4 voisins cardinaux, applique `centre + intensite*(centre - moyenne_voisins)`, clampé dans [0,1] ; intensite = `scalars[0]` (0 = image inchangee) |
| `rust/crates/effects/src/pipeline.rs` (pipeline sharpen) | pipeline GPU `"sharpen"` enregistré dans `EffectPipeline::new()` ; `pack_sharpen_uniforms` : lit `u_intensite` dans `scalars[0]`, `direction=[0,0]`, `resolution=[w,h]`, rejette les uniformes parasites |
| `apps/web/src/effects/definitions/sharpen.ts` (nouveau) | definition TS de l'effet Nettete : type `"sharpen"`, nom `"Nettete"`, keywords `["net","pique","contours","sharpen"]`, param `intensite` (number, defaut 50, 0-100), normalisation `/100` (100 = 1.0 = renforcement plein sans halo excessif), passe unique shader `"sharpen"` avec `u_intensite` |
| `apps/web/src/effects/definitions/index.ts` (enregistrement) | `sharpenEffectDefinition` ajouté dans `defaultEffects` aux côtés des effets precedents |
| `rust/crates/effects/src/shaders/motion-blur.wgsl` (nouveau) | fragment shader de flou directionnel : 16 echantillons constants le long de l'axe `direction`, sur une longueur totale `scalars[0]` pixels (convertie en UV), centres sur le pixel courant, moyennes ; intensite 0 = image inchangee |
| `rust/crates/effects/src/pipeline.rs` (pipeline motion-blur) | pipeline GPU `"motion-blur"` enregistre dans `EffectPipeline::new()` ; `pack_motion_blur_uniforms` : lit `u_intensite` dans `scalars[0]`, `u_direction` dans `direction`, `resolution=[w,h]`, rejette les uniformes parasites |
| `apps/web/src/effects/definitions/motion-blur.ts` (nouveau) | definition TS de l'effet Flou de mouvement : type `"motion-blur"`, nom `"Flou de mouvement"`, keywords `["mouvement","vitesse","trainee","motion"]`, param `intensite` (number, defaut 10, 0-60), passe unique shader `"motion-blur"` avec `u_intensite` et `u_direction=[1,0]` |
| `apps/web/src/effects/definitions/index.ts` (enregistrement) | `motionBlurEffectDefinition` ajouté dans `defaultEffects` aux côtés des effets precedents |
| `rust/crates/effects/src/shaders/radial-blur.wgsl` (nouveau) | fragment shader de flou radial/zoom : 16 echantillons constants depuis le pixel courant vers le centre (lu dans `direction` = centre UV 0-1), fraction croissante dosee par `scalars[0]` (force 0-1) ; intensite 0 = image inchangee |
| `rust/crates/effects/src/pipeline.rs` (pipeline radial-blur) | pipeline GPU `"radial-blur"` enregistre dans `EffectPipeline::new()` ; `pack_radial_blur_uniforms` : lit `u_intensite` dans `scalars[0]`, `u_centre` dans `direction`, `resolution=[w,h]`, rejette les uniformes parasites |
| `apps/web/src/effects/definitions/radial-blur.ts` (nouveau) | definition TS de l'effet Flou radial : type `"radial-blur"`, nom `"Flou radial"`, keywords `["radial","zoom","explosion","vitesse"]`, param `intensite` (number, defaut 20, 0-100), normalisation `/100` (100 = force 1.0), passe unique shader `"radial-blur"` avec `u_intensite` et `u_centre=[0.5,0.5]` |
| `apps/web/src/effects/definitions/index.ts` (enregistrement) | `radialBlurEffectDefinition` ajouté dans `defaultEffects` aux côtés des effets precedents |
| `apps/web/src/effects/types.ts` (accès au temps, lot 9D) | `EffectPassTemplate.uniforms` et `EffectRendererConfig.buildPasses` acceptent désormais `time: number` dans leur paramètre ; les 6 callbacks existants compilent sans modification (destructuration partielle) |
| `apps/web/src/effects/index.ts` (accès au temps, lot 9D) | `resolveEffectPasses` reçoit `time: number` et le propage à `pass.uniforms({ effectParams, width, height, time })` et à `buildPasses({ effectParams, width, height, time })` |
| `apps/web/src/services/renderer/resolve.ts` (accès au temps, lot 9D) | `resolveEffectPassGroups` passe `time: localTime` à `resolveEffectPasses` ; `resolveEffectLayerNode` passe `time` depuis le contexte |
| `rust/crates/effects/src/shaders/grain.wgsl` (nouveau, lot 9D) | fragment shader de grain cine anime : hash pseudo-aleatoire par pixel, combine `uv * resolution` et `scalars[1]` (temps) pour changer d'image en image ; melange lineaire avec l'image source dose par `scalars[0]` (intensite, 0 = image inchangee) |
| `apps/web/src/effects/definitions/grain.ts` (nouveau, lot 9D) | definition TS de l'effet Grain : type `"grain"`, nom `"Grain"`, keywords `["grain","pellicule","bruit","argentique"]`, param `intensite` (number, defaut 30, 0-100), passe unique shader `"grain"` avec `u_intensite=intensite/100` et `u_temps=time` |
| `apps/web/src/effects/definitions/index.ts` (enregistrement, lot 9D) | `grainEffectDefinition` ajouté dans `defaultEffects` |
| `rust/crates/effects/src/shaders/glitch.wgsl` (nouveau, lot 9D) | fragment shader de glitch numerique anime : quantifie uv.y en bandes dont la hauteur varie avec `scalars[1]` (temps) pour que les bandes bougent image par image ; decalage horizontal par bande active dose par `scalars[0]` (intensite, 0 = image inchangee) ; leger ecart R/B dans les zones glitchees (aberration RGB) ; tous les hashs/seuils bornes (fract/sin, pas de NaN) |
| `rust/crates/effects/src/pipeline.rs` (pipeline glitch, lot 9D) | pipeline GPU `"glitch"` enregistre dans `EffectPipeline::new()` ; `pack_glitch_uniforms` : lit `u_intensite` dans `scalars[0]`, `u_temps` dans `scalars[1]`, `direction=[0,0]`, `resolution=[w,h]`, rejette les uniformes parasites ; 2 tests Rust (`packe_glitch`, `glitch_uniforme_manquant`) |
| `apps/web/src/effects/definitions/glitch.ts` (nouveau, lot 9D) | definition TS de l'effet Glitch : type `"glitch"`, nom `"Glitch"`, keywords `["glitch","numerique","datamosh","bug"]`, param `intensite` (number, defaut 40, 0-100), passe unique shader `"glitch"` avec `u_intensite=intensite/100` et `u_temps=time` |
| `apps/web/src/effects/definitions/index.ts` (enregistrement, lot 9D) | `glitchEffectDefinition` ajouté dans `defaultEffects` |
| `rust/crates/effects/src/shaders/bloom.wgsl` (nouveau, lot 9E) | fragment shader de halo lumineux une passe : 16 echantillons en cercle autour du pixel (rayon 20 px en UV), pour chaque echantillon part lumineuse `max(couleur - 0.6, 0)` moyennee ; resultat = `couleur_centre + halo * scalars[0]` (intensite), clamp [0,1], alpha du centre preserve ; intensite 0 = image inchangee |
| `rust/crates/effects/src/pipeline.rs` (pipeline bloom, lot 9E) | pipeline GPU `"bloom"` enregistre dans `EffectPipeline::new()` ; `pack_bloom_uniforms` : lit `u_intensite` dans `scalars[0]`, `direction=[0,0]`, `resolution=[w,h]`, rejette les uniformes parasites ; 2 tests Rust (`packe_bloom`, `bloom_uniforme_manquant`) |
| `apps/web/src/effects/definitions/bloom.ts` (nouveau, lot 9E) | definition TS de l'effet Lueur : type `"bloom"`, nom `"Lueur"`, keywords `["bloom","lueur","halo","glow"]`, param `intensite` (number, defaut 40, 0-100), passe unique shader `"bloom"` avec `u_intensite=intensite/100` |
| `apps/web/src/effects/definitions/index.ts` (enregistrement, lot 9E) | `bloomEffectDefinition` ajouté dans `defaultEffects` |
| `rust/crates/effects/src/shaders/crt.wgsl` (nouveau, lot 9E) | fragment shader CRT retro une passe : courbure en barillet (UV centres, `dot(uv,uv)*intensite*0.15`), noir hors cadre si UV courbe sort de [0,1], scanlines (`0.5+0.5*sin(uv_courbe.y*resolution.y*pi)`, amplitude `intensite*0.4`), vignette (`dist_bord.x*dist_bord.y*15`, amplitude `intensite*0.3`) ; intensite 0 = image inchangee |
| `rust/crates/effects/src/pipeline.rs` (pipeline crt, lot 9E) | pipeline GPU `"crt"` enregistre dans `EffectPipeline::new()` ; `pack_crt_uniforms` : lit `u_intensite` dans `scalars[0]`, `direction=[0,0]`, `resolution=[w,h]`, rejette les uniformes parasites ; 2 tests Rust (`packe_crt`, `crt_uniforme_manquant`) |
| `apps/web/src/effects/definitions/crt.ts` (nouveau, lot 9E) | definition TS de l'effet CRT retro : type `"crt"`, nom `"CRT retro"`, keywords `["crt","retro","scanlines","vintage"]`, param `intensite` (number, defaut 50, 0-100), passe unique shader `"crt"` avec `u_intensite=intensite/100` |
| `apps/web/src/effects/definitions/index.ts` (enregistrement, lot 9E) | `crtEffectDefinition` ajouté dans `defaultEffects` |
| `rust/crates/effects/src/shaders/lut.wgsl` (nouveau, lot 9F-1) | fragment shader LUT (2e texture). Groupe 0 : texture source + sampler ; groupe 1 : `EffectUniforms` (`scalars[0]`=intensite, `scalars[1]`=taille N) ; **groupe 2** : `lut_tex` (texture_2d) + `lut_samp`. CONVENTION HALD 2D : bande HORIZONTALE de N tuiles, chaque tuile N×N px -> image de **N*N de large, N de haut** ; tuile b (colonnes `[b*N, b*N+N)`) = tranche bleu b/(N-1) ; dans la tuile X=rouge, Y=vert ; texels centres +0.5 ; interpolation lineaire sur l'axe bleu entre tuiles b0 et b0+1 ; `mix(source, lut, intensite)`, alpha source preserve ; intensite 0 ou N<2 = image inchangee |
| `rust/crates/effects/src/pipeline.rs` (pipeline LUT, lot 9F-1) | `LUT_SHADER_ID="lut"` ; `lut_bind_group_layout` (groupe 2 : texture D2 filtrable + sampler filtering) et `lut_pipeline` crees dans `new()` avec un `lut_pipeline_layout` SEPARE (groupes 0,1,2) range a part (champs `lut_bind_group_layout`/`lut_pipeline`, PAS dans la HashMap commune) ; les 10 effets gardent leur `pipeline_layout` a 2 groupes. `apply`/`apply_with_encoder` prennent `lut_texture: Option<&wgpu::Texture>` : passe `"lut"` + LUT presente -> `lut_pipeline` + bind group groupe 2 ; passe `"lut"` + LUT absente -> blit passthrough (entree inchangee, pas de plantage) ; toute autre passe -> chemin EXISTANT inchange. `pack_lut_uniforms` : `u_intensite`->`scalars[0]`, `u_taille`->`scalars[1]`, `resolution=[w,h]`, `direction=[0,0]`, rejet des parasites ; route `"lut"` dans `pack_effect_uniforms` ; 2 tests Rust (`packe_lut`, `lut_uniforme_manquant`) |
| `rust/crates/compositor/src/compositor.rs` (lot 9F-2, LUT branchee aux clips) | `apply_effect_groups` : pour chaque GROUPE de passes (un effet), cherche la 1re passe portant un `lut_texture_id`, recupere la texture HALD dans le store (`self.textures.get(id)`), la clone (wgpu::Texture = Arc interne) pour sortir de l'emprunt de `self.textures`, puis passe `Some(&lut)` a `apply_with_encoder` ; absence de `lut_texture_id` -> `None` (chemin EXISTANT inchange pour les 10 autres effets ET pour l'aperçu+export). `map_effect_passes` inchange (le `lut_texture_id` est lu sur le descripteur du groupe, pas sur l'`EffectPass` moteur) |
| `rust/crates/compositor/src/frame.rs` (lot 9F-2) | `EffectPassDescriptor` gagne `#[serde(default)] lut_texture_id: Option<String>` : id de la texture HALD dans le store du compositeur, present uniquement pour une passe `"lut"` (serde default -> None pour tous les autres effets) |
| `apps/web/src/services/renderer/compositor/frame-descriptor.ts` (lot 9F-2) | `prepareEffectPassGroups({ groups, textures })` : transforme les groupes de passes avant de les mettre dans `effectPassGroups`. Une passe LUT (`lutSource`+`lutId`) -> (a) texture externe ajoutee au `Map` sous `id=lutId` (`kind:"external"`, `source=lutSource`, meme chemin que les frames video externes) ; (b) passe reecrite sans `lutSource`/`lutId` (non serialisables) et avec `lutTextureId=lutId`. Toute passe sans LUT est renvoyee telle quelle (tableau d'origine conserve si aucune LUT : non-regression stricte). Applique aux 4 sites portant des passes (sceneEffect, blur-background, source visuelle, texte) |
| `rust/wasm/src/effects.rs` (option `lutSource`, lot 9F-1) | `ApplyEffectPassesOptions` gagne `lut_source: Option<OffscreenCanvas>` (`parse_apply_effect_passes_options` lit la propriete FACULTATIVE `lutSource`) ; si presente, importee en texture a SES dimensions (`canvas.width()`×`canvas.height()`, image HALD) et passee a `apply(..., Some(&lut))` ; absente -> `apply(..., None)` |
| `rust/wasm/src/gpu.rs` (lot 9F-1) | helper `read_optional_offscreen_canvas_property` : propriete OffscreenCanvas facultative (`undefined`/`null`/absente -> `None`, autre type -> erreur) |
| `apps/web/src/effects/types.ts` (transport LUT, lot 9F-1 tache 2 ; etendu lot 9F-2) | `EffectPass` gagne `lutSource?: OffscreenCanvas` (2e texture facultative, non serialisee). Lot 9F-2 : + `lutId?: string` (id stable de la LUT, cle du store de textures) et `lutTextureId?: string` (champ SERIALISABLE envoye au compositeur wasm, remplace `lutSource` dans le descripteur de passe) |
| `apps/web/src/services/renderer/gpu-renderer.ts` (transport LUT, lot 9F-1 tache 2) | `applyEffect` cherche la 1re passe portant une `lutSource` (une LUT par application, ruling) et la passe en option `lutSource` a `applyEffectPasses` (lue par le pont wasm) ; `serializeEffectPasses` ne mappe toujours que `{shader, uniforms}`, donc n'inclut PAS `lutSource` dans le JSON |
| `apps/web/src/effects/index.ts` (transport LUT, lot 9F-1 tache 2) | `resolveEffectPasses` : la branche `buildPasses` retourne les passes telles quelles, ce qui preserve une `lutSource` eventuelle (commentaire ajoute) ; branche `passes.map` inchangee |
| `apps/web/src/effects/definitions/lut.ts` (nouveau, lot 9F-1 tache 2) | definition TS de l'effet `"lut"`, nom `"LUT (test)"`, keywords `["lut","etalonnage","couleur","cube"]`, params `intensite` (number, defaut 100, 0-100) + `look` (select : `identite`/`temoin`, defaut `temoin`). `genererLut(look)` genere une `OffscreenCanvas` HALD N=64 (4096×64) via `createImageData`/`putImageData` selon la CONVENTION HALD de `lut.wgsl` (pixel (b*N+x, y) = (x/(N-1), y/(N-1), b/(N-1)) pour l'identite) ; look `temoin` = inversion `1-rgb` (preuve visuelle). Cache module `look -> OffscreenCanvas` (Map) pour ne pas regenerer l'image 4096×64 a chaque frame. `buildPasses` -> passe `"lut"` avec `u_intensite=intensite/100`, `u_taille=64`, `lutSource=genererLut(look)`, et (lot 9F-2) `lutId=\`lut:${cle}\`` (id stable par look pour le store de textures du compositeur). **Lot 9F-2 tache 2** : param `look` passé en `type:"lutSelect"` (plus d'`options` statiques, choix dynamiques). `buildPasses` : si `registreLut.a(look)` (LUT importée .cube), `lutSource=registreLut.get(look)`, `lutId=look` (ex. `imported:xxxx`), `u_taille`=taille réelle via `tailleLutImportee` (store en priorité, repli `round(sqrt(canvas.width))`) car une .cube peut être N=33, pas 64 ; sinon look interne -> `genererLut(cle)` + `lutId=\`lut:${cle}\`` + `u_taille=N` (64) |
| `apps/web/src/pince/luts/lut-import-dialog.tsx` (nouveau, lot 9F-2 tache 2) | import .cube côté UI. `importerFichierCube(file)` : `file.text()` -> `parseCubeFile` -> `cubeToHaldCanvas` -> id `imported:<uuid>`, `registreLut.set(id,canvas)`, `useLutsStore.getState().ajouterLut({id,nom,taille})` ; toast sonner succès/erreur. `useImportLut(onImporte)` : câble `useFileUpload({accept:".cube", multiple})`. `DialogImportLut` : bouton « Importer .cube » + fenêtre glisser-déposer/Parcourir ; à l'import, ferme et sélectionne la LUT créée. PAS de persistance durable : les canvas HALD vivent en mémoire pour la session (IndexedDB plus tard) |
| `apps/web/src/effects/definitions/index.ts` (enregistrement, lot 9F-1 tache 2) | `lutEffectDefinition` ajouté dans `defaultEffects` |

## Sauvegarde des montages sur le serveur (`src/pince/serveur/`)
- Après chaque sauvegarde locale, le projet sérialisé (format d'OpenCut) part vers
  `PUT /api/montages/projets/<id du projet>` (2 s sans changement, une requête à la fois, la
  dernière gagne), avec `pinceMedias` : média du projet -> média pince. Avant, chaque média
  sans média pince est relié : création de la galerie (lien gardé à l'import) ou fichier envoyé
  une fois (`PUT /api/medias`, rôle selon le type). Table locale : `localStorage`
  `pince-medias:<projet>` ; version du serveur connue : `pince-serveur:<projet>`.
- À l'ouverture (`verifier`, route `GET /api/montages/projets/<id>/etat`, sans 404) : la
  copie locale est comparée par son empreinte (projet + `pinceMedias`, sans la vue de la frise,
  la date, la miniature ni la clé `id` d'IndexedDB : `empreinteMontage`). Un changement resté en
  route (onglet fermé, hors ligne) repart ; la liste des montages fait de même pour tous les
  montages locaux. Serveur plus récent et rien de changé ici : sa version est prise sans
  demander, puis l'éditeur recharge et le dit (« Version plus récente du serveur chargée »,
  marque `sessionStorage` `pince-restaure:<projet>`). `restaurerPuisRecharger`
  (`serveur/restauration-auto.ts`) : l'éditeur est bloqué par un voile (`serveur/blocage.tsx`,
  « Récupération de la version du serveur… », progression, « Annuler ») qui prend clics,
  touches et dépôts : aucune retouche, ni sauvegarde ni envoi. Tout est téléchargé en mémoire,
  puis écrit d'un bloc (médias, liens, projet, synchro ; remis comme avant en cas d'erreur),
  puis la sauvegarde d'OpenCut est arrêtée et la page recharge sans question « Quitter le
  site ? » (`serveur/rechargement.ts`). Toute sortie avant (« Annuler », erreur, éditeur
  quitté, VPN coupé) retire le voile, rien d'écrit. Jamais pendant un export. Une
  restauration à la fois par montage (`VerrousRestauration`) ; abandon sur un vrai signe
  (synchro changée, conflit ouvert). « Garder la version du serveur » passe par le même
  chemin. Éditeur fermé : vérification et relance arrêtées (`arreterVerification`) ; rouvert
  resté « Hors ligne » : relancée. Envoi en route à l'ouverture : la vérification est refaite
  après lui. Vérification en échec réseau : relancée toutes les 15 s, même sans retouche.
- Conflit (les deux côtés ont changé, ou 409) : « Garder la version du serveur » (restaure puis
  recharge) ou « Écraser avec celle-ci » (`force`).
- Média refusé par le studio : 4xx pour la session, autre 5xx (disque plein, sonde) pendant
  10 min ; le montage part sans lui et l'indicateur dit « Enregistré, un média manque » (nom
  et raison au survol). Seuls le réseau et 502, 503, 504 valent « Hors ligne ».
- Restauration incomplète : la table garde les médias non récupérés, leur lien reste sur le
  serveur (`tablePourProjet` garde tout média qu'un clip utilise, et ceux du registre
  `pince-manquants:<projet>`). L'état reste « Enregistré, un média manque » après chaque envoi,
  jusqu'à ce que le média soit dans ce navigateur.
- Ouvrir un montage présent seulement sur le serveur : chaque média est téléchargé
  (`GET /media/<n>`), passé par `processMediaAssets` et rangé sous le même identifiant de média.
- Supprimer un montage de la liste le marque supprimé sur le serveur aussi (et efface ses
  clés `pince-serveur`, `pince-medias`, `pince-liens`). Un autre navigateur qui l'ouvre encore
  le remet (jamais de travail perdu) et le dit : « Ce montage avait été supprimé sur le
  serveur. Il y est remis. »
- Tests : `bun test src/pince` (`serveur.test.ts`) ; parcours à deux navigateurs
  `node src/pince/__e2e__/serveur.cjs <playwright-core> [captures]` (crée puis SUPPRIME un
  montage « Essai serveur <horodatage> ») ; restauration automatique et son message après
  rechargement : `node src/pince/__e2e__/restauration.cjs <playwright-core> [captures]`.

## Barre rapide (`pince/barre/`)
Sous l'aperçu, une rangée d'outils selon la sélection (rien, clip vidéo ou image, texte, son,
autre, plusieurs). Un outil à valeur affiche sa valeur à la place de l'icône et ouvre le curseur
unique, qui remplace la rangée (bipolaire depuis le centre, unipolaire depuis la gauche,
double-clic = défaut, flèches, Échap ou OK). Les outils s'ajoutent par
`enregistrerOutil(...)` (`pince/barre/registre.ts`), sans toucher à la barre ; les outils de base
sont dans `outils-de-base.ts`. Chemins d'OpenCut : actions `split`, `duplicate-selected`,
`delete-selected`, `timeline.insertElement` ; réglages par `timeline.previewElements` pendant le
geste puis `timeline.updateElements` au relâchement (une étape annulable). La galerie pince a un
filtre partagé (`pince/gallery/filtre.ts`) ; « Son » ouvre l'onglet Audio (`ouvrirAudio`).
Un outil peut changer de libellé selon la sélection (`libelleSelon`, ex. Extraire / Rejoindre).
Test : `node src/pince/__e2e__/barre.cjs <playwright-core> [dossier de captures]`.

## Son : onglet Audio (`pince/son/`)
- Trois sections dépliables : Musique, Voix off, Bruitages (sortes studio `musique`, `voix`,
  `bruitage`). Modèles par `GET /api/modeles?sorte=`, plafond du studio. Bouton (`libellePrix`) :
  prix annoncé du modèle s'il en a un (musique : « Générer · ≈ 0,04 $ », « au plus 0,50 $ »
  dessous), sinon le prix de `GET /api/prix` (« Générer · 0,25 $ ») ; c'est toujours ce plafond
  qui part en `prix_max`. Intention gardée tant que la réponse est incertaine. Attente : la
  galerie lue toutes les 2 s à partir de la création (`avant = id + 1`, `attendreGeneration`,
  `creer.ts`), « Création introuvable dans la galerie (retirée ?). » après 5 lectures sans elle ;
  Annuler arrête l'attente, pas la génération. L'attente vit hors du composant (changer d'onglet
  ne la perd pas). Échec : message, rien de posé.
- Pose (`poser.ts`, `poserSon`) : à la tête de lecture du moment du clic, piste audio en
  placement automatique, un seul `insertElement` (une étape annulable), clip marqué
  `pinceSorte`. Musique : coupée à la fin du film (`finDuFilm` : fin du dernier élément visuel,
  vidéo, image, texte ou autocollant ; les sons ne comptent pas) s'il en reste au moins 1 s après
  la tête (`dureeMusique`), fondu de sortie 2 s. Voix : « Durée cible » facultative, calée par
  `retime {rate, maintainPitch: true}` si la vitesse reste entre 0,5× et 2× (`rapportCalage`),
  sinon posée sans calage avec un message.
- Remettre l'onglet « Sons » (Freesound) : créer un compte et une clé sur freesound.org, mettre
  `FREESOUND_CLIENT_ID` et `FREESOUND_API_KEY` dans `apps/web/.env.local`, ajouter `"sounds"` à
  `TAB_KEYS` (`assets-panel-store.tsx`) et `sounds: <SoundsView />` au `viewMap` (`index.tsx`,
  l'import est déjà là), reconstruire (`APP_MODE=local bun run build`) et redémarrer.
- Lot son livré (2026-12-13) : barre rapide du son (Sourdine, Fondu entrée/sortie jusqu'à 5 s,
  Extraire/Rejoindre le son d'une vidéo, « Sous la voix » : −12 dB, rampes 0,3 s, plages des
  clips `voix` et `micro` au moment du clic) ; onglet Audio (Musique, Voix off, Bruitages par le
  studio, prix dans le bouton) ; voix off au micro (WAV 48 kHz mono, compte à rebours, survit au
  repli et au changement d'onglet) ; sous-titres par pince (son du film mixé en WAV 16 kHz,
  transcription au studio, piste de texte en une étape). Le son extrait d'une vidéo garde ses
  fondus et son atténuation (`paramsGainPince`).
- Tests : `bun test src/pince` (`son-creer.test.ts`, `son-outils.test.ts`, `son-gain.test.ts`,
  `son-extraire.test.ts`, `son-micro.test.ts`, `son-wav.test.ts`, `son-sous-titres.test.ts`).
- Parcours réel : `__e2e__/son.cjs` (voir « Parcours de vérification »).

## Figer l'image et aperçu du bord (`pince/figer/`, `pince/trim/`)
- **Figer** (barre rapide, rang 90, clip vidéo, tête dans le clip) : l'image affichée à la tête
  est rendue depuis la source du clip, à sa taille (mediabunny `CanvasSink` sans réduction, même
  temps source que le rendu de l'aperçu), en PNG, puis importée par `processMediaAssets`. Un seul
  `BatchCommand` : `AddMediaAssetCommand` (média rangé avec le projet), `SplitElementsCommand` à
  la tête, `InsererImageFigeeCommand` (la suite de la piste recule de 3 s, image fixe de 3 s posée
  dans le trou, mêmes réglages communs que le clip). Un Ctrl+Z défait tout.
- **Aperçu du bord** : pendant qu'on tire une poignée, l'aperçu montre la première image (début)
  ou la dernière (fin, une image avant la fin) du clip tel qu'il est en cours de geste ; la tête
  de lecture ne bouge pas, rien n'entre dans l'historique.
- Tests : `bun test src/pince` (`figer.test.ts`) ; `node src/pince/__e2e__/figer.cjs
  <playwright-core> [captures]` (compare des captures de l'aperçu ; aucun export).

## Transitions (`pince/transitions/`)
Portée par le clip SORTANT de la piste principale : `params.pinceTransition` (type ; absent ou
`aucune` = coupe franche) et `params.pinceTransitionDuree` (0,2 à 2 s, défaut 0,5), rien d'autre
dans le format de projet. Rendu sans décaler la timeline : fenêtre centrée sur la jonction ;
le sortant continue (matière au-delà de sa fin, sinon figé sur sa dernière image), l'entrant
commence en avance (matière avant son début, sinon figé sur sa première image), vitesse
respectée ; durée bornée à la moitié du plus court des deux clips. 18 types : fondus (enchaîné,
noir, blanc), glisser ×4, pousser ×2, balayage ×4, zoom avant/arrière, rotation, flou, iris.
- Timeline : marqueur 32×24 à chaque jonction (survol, ou toujours si une transition est posée) ;
  clic = sélection du clip sortant et panneau Transitions dans la barre rapide (outil
  « Transition », rang 60) ; tuiles animées, « Aucune » d'abord ; durée au curseur. Chaque choix
  ou durée = une étape annulable. `demanderOutil` / `prendreDemande` (`pince/barre/registre.ts`)
  ouvrent un outil de la barre depuis ailleurs ; `ctx.pistes` donne la scène aux outils.
- Logique pure : `logique.ts` ; tests `bun test src/pince` (`transitions.test.ts`) ; parcours
  `node src/pince/__e2e__/transitions.cjs <playwright-core> [captures]` (compare des captures de
  l'aperçu, rend des images par le chemin de l'export via `window.__pinceEssaiRenduExport`, puis
  supprime le montage d'essai du serveur). Même vidéo des deux côtés d'une transition (voies du
  cache vidéo), aperçu après un rendu d'export, console d'un montage neuf :
  `node src/pince/__e2e__/meme-video.cjs <playwright-core> [captures]`.

## Parcours de vérification (`pince/__e2e__/`)
- Les aides `window.__pinceEssai*` (`transitions/essai-export.ts`, `animations/essai.ts`,
  `filtres/essai.ts`, `son/essai.ts`) ne sont jamais exposées en temps normal : `pince/essais.ts` les charge à
  la demande seulement si `localStorage["pince-essais"] === "1"`. Les parcours posent ce drapeau
  avant le chargement (`ctx.addInitScript`).
- Ménage commun (`menage.cjs`) : le montage d'essai (lignes `montages_projets` et
  `montages_versions`) et les médias créés pendant le parcours, s'ils ne servent nulle part
  ailleurs, sont effacés pour de bon, même en cas d'échec. Un média entrée d'une génération
  (`reglages.entrees`, son du film d'une transcription) compte comme un usage : il est gardé.
  `effacerExport` retire un film exporté (classement, `montages_exports`, fichier, dossier vide,
  média).
- `son.cjs` (lot son, argent réel) : vidéo, Sourdine, fondu, son extrait ; micro factice ; voix
  IA calée sur 3 s ; bruitage Seed Audio ; musique Lyria 3 Clip coupée à la fin du film avec
  fondu de sortie ; « Sous la voix » ; sous-titres par pince (musique et son de la vidéo en Sourdine, un sous-titre doit contenir « Réunion » ou « Bienvenue ») ; export, puis `ffprobe` (AAC) et
  `ffmpeg -af astats` : musique seule (Sourdine sur le reste), gain film / source −12 dB sous la
  voix (−12 ± 1,5 dB) et fondu de sortie (gain attendu du fondu linéaire ± 1,5 dB) mesurés. Le dossier de sortie est obligatoire. Étapes payantes : `PINCE_SON_PAYER=1` (une fois par sorte au
  plus) ou `PINCE_SON_REUTILISER=voix=<n°>,bruitage=<n°>,musique=<n°>,transcription=<n°>`
  (réponse « déjà inscrite » du studio, rien de payé) ; sans l'un ni l'autre, le parcours
  s'arrête avant le clic. Aides d'essai : `son/essai.ts` (`__pinceEssaiClips`,
  `__pinceEssaiChoisir`, `__pinceEssaiDureeTotale`).
- Attendre l'aperçu : `transitions.cjs`, `filtres.cjs` et `animations.cjs` attendent après
  chaque déplacement de la tête que `__pinceEssaiApercuPret()` soit vrai deux fois de suite
  (30 s au plus), en plus de l'ancien délai ; `filtres.cjs` attend que la tuile « Aucun » soit
  dessinée, et mesure les coins sans le liseré extérieur (poignées et contour blancs du clip
  choisi dans la capture).

## Inverser et Fusion (`pince/inverser/`, `pince/fusion/`)
- **Inverser** (barre rapide, rang 100, clip vidéo) : le média du clip est relié à un média pince
  (`mediaPinceDe`, `serveur/envoi.ts` : table `pinceMedias`, sinon création de la galerie ou
  fichier envoyé une fois), puis `POST /api/medias/<id>/inverse` : le studio calcule une fois la
  version inversée (ffmpeg `reverse`/`areverse` par segments, au plus 10 min de vidéo) et la
  garde au magasin. Le média inversé entre au projet par `processMediaAssets` (sauf s'il y est
  déjà), puis la source du clip est remplacée : la partie visible [trimStart, S − trimEnd]
  devient [trimEnd, S − trimStart] (miroir sur la durée de l'image), vitesse et durée du clip
  gardées (une fin de clip dans la queue de son seul décale le miroir de moins d'une image ou
  deux). Un seul lot (AddMediaAssetCommand + UpdateElementsCommand) : un Ctrl+Z défait tout.
  Pendant le calcul, l'outil s'appelle « Inversion… » (grisé) et un avis s'affiche ; la timeline
  reste utilisable. Le couple et les bornes d'avant sont notés sur le clip
  (`params.pinceInverseCouple`, `params.pinceInverseAvant`) : réinverser revient exactement au
  clip d'origine, sans appeler le studio.
- **Fusion** (rang 110, vidéo, image, texte) : panneau des 17 modes du moteur (`blendMode`),
  rangés par familles avec les noms de Photoshop (`fusion/modes.ts`, mêmes libellés que le
  panneau des propriétés) ; mode posé en surbrillance, survol = aperçu, clic = une étape
  annulable.
- Enregistrés par `pince/barre/outils-inverser-fusion.ts` (une ligne d'import dans
  `barre-rapide.tsx`). Tests : `bun test src/pince` (`inverser.test.ts`) ; parcours
  `node src/pince/__e2e__/inverser.cjs <playwright-core> [captures]` (compare des captures de
  l'aperçu ; aucun export ; le studio garde le média inversé, à effacer après l'essai).

## Animations (`pince/animations/`)
Rangées dans `params` du clip (vidéo, image, texte, autocollant), aucune image clé créée :
`pinceAnimEntree` / `pinceAnimEntreeDuree` (0,2 à 3 s, défaut 0,5), `pinceAnimSortie` /
`pinceAnimSortieDuree` (mêmes bornes), `pinceAnimGenerale` / `pinceAnimGeneraleDuree` (période
0,5 à 4 s, défaut 1,5, en boucle sur tout le clip). Absent ou `aucune` = rien. Entrée + sortie
bornées à la durée du clip (réduites dans la même proportion).
- Types : entrée et sortie (fondu, zoom avant/arrière, glisser ×4, rotation, rebond, flou ; nom =
  sens du mouvement à l'écran, une sortie est l'entrée du sens opposé jouée à rebours) ; générale
  (pulsation, balancement, flottement, rotation lente, battement). Courbes douces.
- Rendu (`rendu.ts`, logique pure dans `logique.ts`) : au temps local du clip, APRÈS les images
  clés : décalage ajouté (fraction × taille du projet), échelle multipliée, rotation ajoutée,
  opacité multipliée, passes de l'effet Flou ajoutées. Même chemin pour l'aperçu et l'export.
  Pendant une transition, le clip est résolu à l'instant borné dans le clip, puis le mélange
  s'ajoute : animation puis transition.
- Barre rapide : outil « Animation » (rang 50) ; onglets Entrée / Générale / Sortie, tuiles
  animées au survol, « Aucune » d'abord, durée ou période au curseur. Survol d'une tuile =
  aperçu en direct (`actions.apercu`) et la tête parcourt en boucle la partie animée, puis
  revient ; clic ou relâchement = une étape annulable. La rangée montre « E·G·S » (les
  animations posées) : champ `valeurAffichee` des outils (`barre/registre.ts`, une ligne dans
  `Rangee`).
- Timeline : bande sombre semi-transparente (9 px) en bas du clip, largeur en % de la durée, avec
  une petite flèche.
- Tests : `bun test src/pince` (`animations.test.ts`) ; parcours
  `node src/pince/__e2e__/animations.cjs <playwright-core> [captures]` (captures de l'aperçu,
  images rendues par le chemin de l'export via `__pinceEssaiRenduExport`, aucun export ; le
  montage d'essai est supprimé du serveur).

## Filtres et réglages Ajuster (`pince/filtres/`)
Rangés dans `params` du clip (vidéo, image) : `pinceFiltre` (préréglage, absent ou `aucun` = rien)
et `pinceFiltreIntensite` (0 à 100, défaut 80) ; `pinceAjusterLuminosite`, `…Contraste`,
`…Saturation`, `…Exposition`, `…Temperature`, `…Teinte`, `…Vignette` (−100 à 100, défaut 0).
- 14 préréglages originaux : Noir et blanc, Sépia, Chaud, Froid, Vintage, Vif, Doux, Nuit, Ciné,
  Pastel, Contraste fort, Délavé, Doré, Mono bleuté. L'intensité fait glisser chaque ingrédient
  du neutre vers la recette.
- Rendu (`rendu.ts`, logique pure dans `logique.ts`) : un « plan » = chaîne `ctx.filter`
  (grayscale, sepia, saturate, contrast, brightness), aplats de couleur mélangés par
  `globalCompositeOperation` (soft-light pour température et teinte, screen pour éclaircir les
  ombres), vignette en dégradé radial elliptique (calque dessiné une fois par taille et par force).
  Préréglage d'abord, Ajuster ensuite. Dessiné sur une toile de sortie À PART (une par clip et par
  moteur de rendu, réutilisée), jamais sur la toile du cache vidéo ; redessinée seulement si la
  source, sa révision ou le plan changent. Marche à la taille de l'aperçu allégé comme en pleine
  taille. Un plan neutre vaut null : aucun coût.
- Barre rapide : « Filtres » (rang 70) : tuiles avec l'image courante du clip passée par chaque
  filtre, survol = aperçu en direct, clic = une étape, intensité au curseur. « Ajuster » (rang 80) :
  sept réglages ; un clic ouvre le curseur unique (`CurseurUnique`), chaque relâchement = une
  étape ; « Remettre à zéro » = une étape. Échap revient en arrière sans désélectionner le clip.
  La rangée montre le nom court du filtre (« N&B ») et la valeur du réglage ou leur nombre.
- Tests : `bun test src/pince` (`filtres.test.ts`) ; parcours
  `node src/pince/__e2e__/filtres.cjs <playwright-core> [captures]` (pixels de l'aperçu, images
  rendues par le chemin de l'export, cadence au badge « Rendu » et chrono, Ctrl+Z ; aucun export ;
  le montage d'essai est supprimé du serveur).

| `rust/crates/effects/src/pipeline.rs` | lot 9A : `pack_effect_uniforms` route par `pass.shader` via un `match` sur `GAUSSIAN_BLUR_SHADER_ID` ; packing du flou délégué à `pack_gaussian_blur_uniforms` (comportement inchange) ; `EffectUniformBuffer` passe `Debug` ; tests unitaires intra-crate dans le module `#[cfg(test)]` |

## Défauts connus, laissés pour plus tard
- LUT importées (.cube) : pas de persistance durable. Le store `pince-luts` garde les métadonnées (id, nom, taille) en localStorage, mais le canvas HALD vit seulement dans `registreLut` (mémoire). Au rechargement, une LUT importée reste listée dans le sélecteur mais son canvas a disparu : `buildPasses` retombe sur le look témoin. La persistance IndexedDB du canvas viendra ensuite.
- `ignoreBuildErrors` masque les erreurs de types : vérifier avec `bunx tsc --noEmit -p .` (14 erreurs d'origine, aucune dans `src/pince`).
- Appels externes restants : Google Fonts (polices non système), cdn.brandfetch.io (logos des guides de plateformes), Hugging Face (modèle Whisper des sous-titres) ; routes serveur `/montage/api/feedback|sounds|contributors` joignables sans bouton.
- Exports rangés dans le classeur sous le nom du projet (`montages_exports.projet`), pas encore sous son identifiant de montage.
- Un montage du serveur ne se renomme ni ne se duplique depuis la liste avant d'avoir été ouvert une fois (le message le dit).
- Supprimer pour de bon une création (page Générer) vérifie les montages du serveur : version courante, versions gardées, montages supprimés depuis moins de 30 jours. Un montage seulement local (jamais envoyé, en conflit, hors ligne) reste invisible du serveur : son média peut être effacé. Attendre « Enregistré sur le serveur » avant d'effacer une création qu'il utilise.
- En mode server : si le proxy inverse limite la taille des requetes a 2 Go et que `TAILLE_MAX` est a 2 Gio, un 413 peut arriver sans message clair entre les deux.
- Restauration automatique (voile « Récupération de la version du serveur… ») : rechargement arrêté avec ✕ puis « Précédent », la liste peut ne plus répondre ; « Annuler » attend la fin du téléchargement en cours ; une remise en état qui échoue deux fois de suite peut laisser un média écrit. Aucune perte : recharger la page répare.
- Ménage des parcours : une version inversée qu'un parcours vient de créer, réutilisée pendant ce parcours dans un montage pas encore envoyé, peut être effacée. Ne pas monter pendant que les parcours tournent.
- Voix et bruitages du studio : environ 3 min chacun dans le parcours du 2026-12-13 (le studio attend que le fournisseur confirme le coût, « vérification en cours chez le fournisseur »), alors que la musique Lyria est revenue en 30 s. Le chrono de l'onglet Audio le montre, rien n'est perdu.
- Sous-titres par pince : tout le son du film part à la transcription. Un son de vidéo fort ou une musique chantée couvrent la voix : au premier passage du 2026-12-13, la transcription n'a rendu qu'une phrase chantée, sans doute les paroles de la musique Lyria 3 Clip (prompt sans « instrumental »), et pas la voix off. Avec la musique et le son de la vidéo en Sourdine, la voix est transcrite (« Bienvenue à la réunion, Lily. », génération n° 97). « Sous la voix » ne baisse que les musiques et bruitages, pas le son d'une vidéo. Couper ou baisser ces sons avant de sous-titrer.
- Vidéo à une seule image clé (n° 88 de la galerie, Wan 3.0, 8 s : une image clé à 0 s pour 240 images ; la n° 86 en a une toutes les 2 à 3 s) : sur un décodeur neuf (voie d'une transition, voie « tuiles » des filtres), aller à 7,6 s oblige à décoder depuis 0 s, environ 2 s en décodage logiciel. L'aperçu montre la bonne image ensuite ; pendant ce temps il garde la précédente. Ce n'est pas une erreur de rendu (le chemin de l'export et l'aperçu attendu assez longtemps donnent le bon mélange). Les parcours attendent maintenant l'image au lieu d'un délai fixe (`__pinceEssaiApercuPret`, voir « Parcours de vérification »).
- Atténuation « Sous la voix » : une musique déplacée garde ses anciennes plages jusqu'au clic sur « Recaler » (indiqué seulement quand la musique est choisie, rien à l'export) ; elle ne baisse pas le son d'une vidéo (à poser clip par clip).
- Sous-titres par pince : « Annuler » pendant le mixage ou l'envoi laisse partir la demande payante ; après une attente perdue, changer un réglage (langue) cache « Reprendre » et rend le bouton payant ; toute erreur après acceptation propose « Reprendre » même quand elle se répète (« Aucun sous-titre dans la création ») ; petite fenêtre entre la vérification du montage et la pose.
- Onglet Audio : pas de bouton « Reprendre » après une attente perdue (la création finit quand même dans la galerie) ; le compteur d'erreurs de lecture n'est pas remis à zéro ; la fin du film compte les éléments masqués.
- Messages en anglais encore possibles sur trois lectures de réponse (`api/client.ts:53`, `son/sous-titres.ts:116`, `son/micro.tsx:59`) et dans `serveur/*`, `inverser/*` (fetch brut).
- Tests : `mock.module` globaux (`son-extraire`, `son-scission`) ; mesure de temps dans `son-gain.test.ts:199-200` sensible à une machine chargée ; `attendreApercu` des parcours expire sans message.
