# Audit des dependances natives - barre d'edition

Date : 2026-12-15. Lot 0 de la refonte de la barre d'edition.
Lecture seule - aucune modification de code.

---

## Q1 : `commitPreview` par champ (bloque lot 8)

**Chaine exacte**

`ElementParamsTab` → `ElementParamField` → `useKeyframedParamProperty` → `onCommit`
→ `editor.timeline.commitPreview()` → `TracksSnapshotCommand` dans l'historique.

Preuves :
- `src/components/editor/panels/properties/hooks/use-keyframed-param-property.ts:150`
  `onCommit: () => editor.timeline.commitPreview()`
- `src/components/editor/panels/properties/components/property-param-field.tsx:97`
  (boolean) : `onPreview(checked); onCommit();` - immediate, en un seul evenement
- `src/components/editor/panels/properties/components/property-param-field.tsx:107`
  (select) : meme pattern immédiat
- `src/components/editor/panels/properties/components/property-param-field.tsx:132`
  (color) : `onCommit()` dans `onChangeEnd`
- `src/components/editor/panels/properties/hooks/use-property-draft.ts:63`
  (number) : `onCommit()` dans `onBlur` - au relachement/perte de focus
- `src/components/editor/panels/properties/components/property-param-field.tsx:219`
  (number scrub) : `onScrubEnd={onCommit}` - au relachement de la poignee
- `src/core/managers/timeline-manager.ts:744-756`
  `commitPreview()` cree un `TracksSnapshotCommand` et le pousse dans `editor.command` - une entree d'historique par appel.

**Verdict** : chaque champ natif ecrit une entree d'historique independante a sa validation (scrub fin, blur, select change, color change end). `ElementParamsTab` ne groupe pas.

**Trois voies etudiees**

(a) **Tampon au niveau `buildBaseUpdates`** : `buildBaseUpdates` est une fonction pure `(value) => Partial<TimelineElement>` passee en parametre ; elle ne touche pas au commit. La tamponner supposerait d'intercepter le chemin `editor.timeline.commitPreview()` appelee par le hook, ce qui revient a modifier le hook ou son appelant - c'est la voie (b).

(b) **Drapeau/contexte sur `useKeyframedParamProperty`** : le hook expose `onCommit: () => editor.timeline.commitPreview()` a la ligne 150. Ajouter un parametre `differerCommit?: boolean` permettrait de remplacer `commitPreview()` par un no-op pendant la session, et d'appeler `commitPreview()` au OK depuis la session. Cela exige une accroche courte dans OpenCut (le fichier `use-keyframed-param-property.ts`) et une propagation du parametre depuis `ElementParamField` → `ElementParamsTab`. Reste compatible avec le lot 5 (un champ = une etape : `differerCommit` absent ou false).

(c) **Couche de champs propre a Transformer** : recreer les cinq champs (positionX/Y, scaleX/Y, rotate) dans `src/pince/barre/proprietes/transformer.tsx`, sans passer par `ElementParamsTab`. La couche appelle `previewElements` pendant l'interaction et `discardPreview` + `updateElements` au OK. Elle ne touche aucun fichier OpenCut. Mais elle duplique la logique d'images cles et la gestion des bornes du clip natif.

**Decision recommandee** : voie (b) si le hook se laisse parametrer proprement (un parametre optionnel, les autres usages inchanges), sinon voie (c) limitee a Transformer (lot 8 seulement, les autres onglets - Masques, Effets, Texte - passent en lot 5 ou 6 ou chaque champ = une etape reste acceptable).

---

## Q2 : Poignees de masque - `activeTabPerType` dans l'overlay

**Lecture du signal**

`src/preview/components/preview-interaction-overlay.tsx:17`
```
const activeTabPerType = usePropertiesStore((s) => s.activeTabPerType);
```
`src/preview/components/preview-interaction-overlay.tsx:28-30`
```
const isMaskMode = activeElement
  ? activeTabPerType[activeElement.type] === "masks"
  : false;
```
`src/preview/components/preview-interaction-overlay.tsx:93-98`
```
isMaskMode ? <MaskHandles .../> : <TransformHandles .../>
```

Le signal est `usePropertiesStore` (Zustand, `src/components/editor/panels/properties/stores/properties-store.ts`). Il est ecrit par `setActiveTab({ elementType, tabId })` appelee uniquement depuis `PropertiesPanel` (clic sur un onglet) et depuis `timeline-element.tsx` via `EffectsButton` (tabId `"effects"`). Si `PropertiesPanel` est retire, le store peut continuer d'exister : il est deja independant du panneau.

**Deux options pour le signal unique apres retrait**

Option A (penchant de la spec) : l'overlay lit le signal d'outil ouvert de pince (`ouvert` dans `BarreRapide`). La barre ecrit `setActiveTab({ elementType, tabId: "masks" })` quand l'outil Masques s'ouvre, et `setActiveTab({ elementType, tabId: config.defaultTab })` quand il se ferme - `usePropertiesStore` reste la source partagee, la barre ecrit dedans. Avantage : zero changement dans l'overlay, zero nouveau store.

Option B : l'overlay lit un nouveau signal `useOutilOuvertStore(s => s.outilActif)` gere par la barre. L'overlay ignore `usePropertiesStore`. Plus propre architecturalement, mais un fichier OpenCut de plus a toucher.

**Decision** : Option A. Reutiliser `usePropertiesStore.setActiveTab` comme pont : la barre l'ecrit quand l'outil Masques s'ouvre/se ferme, l'overlay continue de le lire. Pas de nouveau store. Fichier OpenCut a ajouter dans `PINCE.md` : `preview-interaction-overlay.tsx` n'est pas touche.

---

## Q3 : `EffectsButton` de la timeline

**Localisation exacte**

`src/timeline/components/timeline-element.tsx:1071-1098` : composant `EffectsButton`.

```
// ligne 1079
const setActiveTab = usePropertiesStore((s) => s.setActiveTab);
// ligne 1083-1086
editor.selection.setSelectedElements({
  elements: [{ trackId: track.id, elementId: element.id }],
});
setActiveTab({ elementType: element.type, tabId: "effects" });
```

`EffectsButton` est rendu uniquement quand `hasElementEffects({ element })` est vrai
(`src/timeline/components/timeline-element.tsx:1143`).

**Apres retrait du panneau**

`setActiveTab` sur un `PropertiesPanel` absent ne fait rien de visible - le bouton devient inopérant. Le spec le confirme : "ce geste ne fait plus rien".

**`demanderOutil` existe et convient**

`src/pince/barre/registre.ts:194-198` :
```
export function demanderOutil(outil: string, elementId: string): void {
  demande = { outil, selection: elementId };
  version += 1;
  for (const f of abonnes) f();
}
```
`BarreRapide` lit `prendreDemande(cleSelection)` et ouvre l'outil demande des que la selection correspond. C'est exactement le mecanisme deja utilise par les marqueurs de jonction de transition.

**Decision** : remplacer dans `EffectsButton` le `setActiveTab` par `demanderOutil("effets", element.id)` (en verifiant que l'id de l'outil Effets dans la barre est bien `"effets"`). Ce changement est declare dans `PINCE.md` sous `timeline-element.tsx`.

---

## Q4 : `panel-store` / `PANEL_CONFIG`

**Fichier `panel-store.ts`**

`src/editor/panel-store.ts` - code OpenCut (pas dans `src/pince/`).
Version de migration : `version: 2` (ligne 44).

**`PANEL_CONFIG` : fichier OpenCut**

`src/panels/layout.ts` - aussi cote OpenCut :
```
export const PANEL_CONFIG = {
  panels: {
    tools: 25,
    preview: 50,
    properties: 25,
    mainContent: 50,
    timeline: 50,
  },
} as const;
```
La cle `properties: 25` est presente. Les deux fichiers (`panel-store.ts` et `panels/layout.ts`) devront etre declares dans `PINCE.md`.

**Ce que fait `resetPanels()`**

`src/editor/panel-store.ts:40` :
```
resetPanels: () => set({ ...PANEL_CONFIG }),
```
Il relit `PANEL_CONFIG` directement. Si `PANEL_CONFIG` garde `properties: 25`, un reset restaure la disposition a trois colonnes. C'est le piege identifie dans la spec.

**Migration des tailles**

Strategie recommandee : passer en `version: 3` avec une migration qui redistribue `properties` sur `preview`
(`preview_v3 = preview_v2 + properties_v2`). Modifier `PANEL_CONFIG` : retirer `properties`, reduire a
`tools: 25, preview: 75, mainContent: 50, timeline: 50`. `resetPanels()` recalibrera alors sur la bonne valeur. `PanelSizes` et `PanelId` perdront la cle `properties`. L'hydratation des anciennes donnees : la migration v2→v3 redistribue.

---

## Q5 : Producteurs concurrents de `previewElements()` / `discardPreview()`

Inventaire complet des appelants trouves dans `src/` :

| Producteur | Fichier |
|---|---|
| Champs de parametres natifs (scrub, blur, select, color) | `use-keyframed-param-property.ts`, `property-param-field.tsx` |
| Effets du clip (scrub des params d'effet) | `effects-tab.tsx` via `useElementPreview` |
| Masques (apercu de masque, pose) | `masks-tab.tsx`, `use-mask-handles.ts` |
| Vitesse (SpeedTab) | `speed-tab.tsx` |
| Poignees de transformation (drag dans l'apercu) | `preview-interaction-controller.ts`, `transform-handle-controller.ts`, `use-transform-handles.ts`, `use-preview-interaction.ts` |
| Redimensionnement timeline (trim) | `resize-controller.ts`, `use-timeline-resize.ts` |
| Ligne de volume audio (drag de la ligne) | `audio-volume-line.tsx` |
| Editeur de courbes (bezier graph) | `graph-editor/use-controller.ts` |
| Texte en ligne (double-clic dans l'apercu) | `text-edit-overlay.tsx` |
| Barre rapide pince (apercu outil valeur/panneau) | `barre-rapide.tsx` |
| Menu preview (hover de sous-menu) | `use-menu-preview.ts` |

Soit 11 producteurs distincts. La propriete centrale : un seul appel `commitPreview()` ou `discardPreview()` purge TOUS les overlays en cours, quelle que soit leur source (`src/core/managers/timeline-manager.ts:744-768`). Un producteur qui oublie d'appeler `discardPreview` avant de laisser la main laisse un overlay residuel.

**Decision** : le gestionnaire d'apercu de session (lot 8, `gestionnaire-apercu.ts`) devra verifier `isPreviewActive()` a chaque debut de session pour detecter un overlay residuel, et vider explicitement avant de commencer. A la fermeture du panneau flottant, appeler `discardPreview()` systematiquement (meme principe que `PanneauTexte` : `enCours.current` → `actions.abandonner()` au démontage).

---

## Q6 : `ElementParamsTab` et ses hooks de brouillon - quand les commandes sont ecrites

**Moment du commit selon le type de champ**

| Type de champ | Moment du commit (`commitPreview()` appele) |
|---|---|
| `number` (scrub) | Fin du scrub : `onScrubEnd={onCommit}` (`property-param-field.tsx:219`) |
| `number` (saisie clavier) | `onBlur` : sortie du champ ou perte de focus (`use-property-draft.ts:63`) |
| `number` (reset) | Immédiat : `onPreview(param.default); onCommit()` (`property-param-field.tsx:206-208`) |
| `boolean` (switch) | Immédiat : toggle → `onPreview(checked); onCommit()` (`property-param-field.tsx:97-98`) |
| `select` | Immédiat : `onValueChange` → `onPreview(selected); onCommit()` (`property-param-field.tsx:107-109`) |
| `color` | Fin du picker : `onChangeEnd` → `onPreview; onCommit()` (`property-param-field.tsx:131-134`) |
| `text` / `font` | `onBlur` (`property-param-field.tsx:144`, `property-param-field.tsx:155`) |

**Apercu en cours**

L'apercu (`onPreview` → `previewElements`) est appele a chaque changement intermediaire (scrub continu, frappe clavier, deplacement du picker). Le brouillon React (`usePropertyDraft`) est local au composant : `isEditing` et `draft` ne survivent pas a un demontage.

**Pas de tampon global** : il n'existe pas de session de brouillon partagee entre les champs de `ElementParamsTab`. Chaque champ opere independamment.

---

## Q7 : `PanneauTexte` vs `TEXT_PARAM_KEYS`

**Ce que couvre `PanneauTexte` (notre panneau)**

`src/pince/barre/panneau-texte.tsx` : un seul champ `<input>` pour `params.content` (le texte brut). Apercu en direct sur chaque frappe ; validation au OK ou Entrée ; abandon a Echap.

**Ce que couvre `TEXT_PARAM_KEYS` (onglet Texte natif)**

`src/components/editor/panels/properties/registry.tsx:42-60` :
```
const TEXT_PARAM_KEYS = [
  "content",           // texte brut (deja dans PanneauTexte)
  "fontFamily",        // famille de police
  "fontSize",          // taille
  "color",             // couleur
  "textAlign",         // alignement
  "fontWeight",        // graisse
  "fontStyle",         // italique
  "textDecoration",    // soulignement/barré
  "letterSpacing",     // espacement lettres
  "lineHeight",        // interligne
  "background.enabled",    // fond actif
  "background.color",      // couleur du fond
  "background.cornerRadius",  // rayon des coins
  "background.paddingX",   // marge horizontale
  "background.paddingY",   // marge verticale
  "background.offsetX",    // decalage horizontal du fond
  "background.offsetY",    // decalage vertical du fond
]
```

**Ce qui manque dans `PanneauTexte`**

Typographie (fontFamily, fontSize, color, textAlign, fontWeight, fontStyle, textDecoration, letterSpacing, lineHeight) et fond/marges (7 cles `background.*`) soit 16 parametres sur 17.

**Decision** : pour le lot 6, exposer `buildTextTab({ element })` via `PanneauNatif` dans le cadre flottant. `PanneauTexte` reste pour le cas `"modifier-texte"` (saisie rapide du contenu) ; il ne se substitue pas a l'onglet Texte natif complet.

---

## Q8 : Ajuster vs onglet Effets natif - equivalence ou non

**Ajuster (pince, `src/pince/filtres/`)**

Parametres dans `element.params` : `pinceFiltre`, `pinceFiltreIntensite`, `pinceAjusterLuminosite`, `pinceAjusterContraste`, `pinceAjusterSaturation`, `pinceAjusterExposition`, `pinceAjusterTemperature`, `pinceAjusterTeinte`, `pinceAjusterVignette`. Rendu : `ctx.filter` CSS + aplats canvas (`rendu.ts`). 14 preréglages + 7 reglages. Chemin apercu = chemin export.

**Onglet Effets natif (`ClipEffectsTab`)**

`src/effects/definitions/index.ts` : un seul effet enregistre, `blurEffectDefinition` (Flou gaussien, un parametre `intensity`). L'onglet affiche la liste des effets du clip (`element.effects`) : il ne gere pas les preréglages de couleur ni les reglages Ajuster.

**Equivalence**

Les deux surfaces sont orthogonales :
- Ajuster : reglages colorimétriques (luminosite, contraste, saturation, exposition, temperature, teinte, vignette) + preréglages de style. Ne fait pas de flou gaussien.
- Effets natif : flou gaussien (et tout effet futur ajoute au registre `effectsRegistry`). Ne fait pas de reglages colorimétriques.

Ajuster n'a PAS de flou gaussien. L'onglet Effets natif n'a PAS les reglages de couleur ni les preréglages.

**Decision** : les deux doivent coexister dans la barre. L'outil "Ajuster" (rang 80, deja dans la barre) couvre les reglages. Un outil "Effets" a ajouter via `PanneauNatif` → `buildClipEffectsTab()` pour exposer le flou et les effets futurs. Aucun remplacement de l'un par l'autre possible.

---

## Synthese des decisions

| Q | Fichiers OpenCut a ajouter dans `PINCE.md` | Lot impacte |
|---|---|---|
| Q1 | `use-keyframed-param-property.ts` (si voie b) | Lot 8 |
| Q2 | aucun (overlay lit toujours `usePropertiesStore`) | Lots 6/7 |
| Q3 | `timeline-element.tsx` | Lot 6 avant retrait |
| Q4 | `panel-store.ts`, `panels/layout.ts` | Lot 7 |
| Q5 | aucun (gestion dans le gestionnaire de session pince) | Lot 8 |
| Q6 | aucun (constat, action en lot 8) | Lot 8 |
| Q7 | aucun (lot 6 reexpose le natif via passerelle) | Lot 6 |
| Q8 | aucun (les deux surfaces sont complementaires) | Lots 6/9 |
