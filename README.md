# Stage Battle Rhythm 3D

Prototype de jeu web 3D modulaire (HTML5, CSS3, ES Modules, Three.js via `importmap`, Web Audio API procédurale) optimisé pour **Safari iOS (iPhone 16e)** et navigateur desktop.

## Architecture modulaire

| Fichier | Rôle |
| --- | --- |
| `index.html` | Structure plein écran iOS, `importmap` Three.js, conteneurs diégétiques minimaux. |
| `style.css` | Verrouillage tactile Safari (`touch-action: none`, `100dvh`), `safe-area-inset-*`, contrôles pouce droit `>= 48×48px`. |
| `audio.js` | Moteur musical procédural Web Audio API (120+ BPM, 3 pistes par Instrument Maître, intensité dynamique selon les geysers, SFX & déblocage iOS). |
| `stageBuilder.js` | Phase 1 **Backstage Builder** : grille magnétique 3D `6×4`, budget 1000 Crédits Son, catalogue de modules 3D, sauvegarde `localStorage`. |
| `dancerHero.js` | Héros danseur articulé 3D synchronisé au BPM, halo de Groove & cooldown 4 temps au sol, pose signature **Pointé Destructeur**, rayon énergétique et débris physiques. |
| `battleArena.js` | Phase 2 **Stage Battle** : fosse 3D, 3 geysers de Fans, scène ennemie procédurale, troupes (Roadies & Bagarreurs), IA ennemie et dégâts 100 % diégétiques. |
| `controls.js` | Joystick virtuel multi-touch (`changedTouches` par `identifier`), Raycasting tactile élargi, boutons d'action rapides et clavier Bluetooth (`ZQSD` / `WASD` / Flèches + `Espace`). |
| `main.js` | Boucle principale (`requestAnimationFrame`, `dt <= 0.05s`, `pixelRatio <= 2`), machine à états (`BUILDER -> TRANSITION -> BATTLE -> VICTORY/DEFEAT`) et caméra dynamique portrait/paysage. |

## Lancer en local

```bash
python3 -m http.server 8080
```

Puis ouvrir `http://localhost:8080` dans votre navigateur (ou déployer directement sur GitHub Pages, aucun bundler requis).