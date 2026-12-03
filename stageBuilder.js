// ============================================================================
// stageBuilder.js — Éditeur de Scène 3D ("Backstage Builder") + Catalogue 3D
// Grille magnétique 6x4, budget 1000 Crédits Son, sauvegarde localStorage
// ============================================================================

import * as THREE from 'three';

export const GRID_COLS = 6;
export const GRID_ROWS = 4;
export const CELL_SIZE = 2.1;
export const STAGE_DECK_Y = 1.1;
export const MAX_BUDGET = 1000;
export const PLAYER_STAGE_X = -15.0;
export const ENEMY_STAGE_X = 15.0;

const STORAGE_KEY = 'stage_battle_rhythm_stage_v1';

// Emplacements réservés au centre pour l'Instrument Maître (gratuit)
export const MASTER_SLOTS = [
  { col: 2, row: 1 },
  { col: 3, row: 1 },
];

export const MODULE_CATALOG = {
  structure: {
    id: 'structure',
    name: 'Socle & Structure',
    cost: 100,
    hp: 260,
    color: 0x8ea4cc,
    accent: 0x00f0ff,
  },
  amp: {
    id: 'amp',
    name: 'Caisson de Basses',
    cost: 200,
    hp: 195,
    color: 0x00d8ff,
    accent: 0x00f0ff,
  },
  laser: {
    id: 'laser',
    name: 'Projecteur Laser',
    cost: 150,
    hp: 165,
    color: 0xd938ff,
    accent: 0xff2a85,
  },
  pyro: {
    id: 'pyro',
    name: 'Canon Pyrotechnique',
    cost: 250,
    hp: 185,
    color: 0xff6a00,
    accent: 0xffd000,
  },
  master: {
    id: 'master',
    name: 'Instrument Maître',
    cost: 0,
    hp: 420,
    color: 0xff2a85,
    accent: 0x00f0ff,
  },
};

export const INSTRUMENT_CATALOG = {
  guitar: {
    id: 'guitar',
    name: 'Guitare Électrique',
    genre: 'Rock / Metal',
    primary: 0xff2a85,
    secondary: 0x00f0ff,
  },
  dj: {
    id: 'dj',
    name: 'Platines DJ',
    genre: 'Électro / Bass',
    primary: 0x00f0ff,
    secondary: 0x9d4dff,
  },
  synth: {
    id: 'synth',
    name: 'Synthétiseur',
    genre: 'Synthwave',
    primary: 0xb64dff,
    secondary: 0xffae00,
  },
};

export function isMasterSlot(col, row) {
  return MASTER_SLOTS.some((s) => s.col === col && s.row === row);
}

/**
 * Convertit une coordonnée de grille (col 0..5, row 0..3) en position monde 3D.
 * Pour le joueur (à gauche), row=3 est le bord avant vers la fosse (+X).
 * Pour l'ennemi (à droite), miroir : row=3 est le bord avant vers la fosse (-X).
 */
export function gridToWorld(col, row, owner = 'player') {
  const stageX = owner === 'player' ? PLAYER_STAGE_X : ENEMY_STAGE_X;
  const dir = owner === 'player' ? 1 : -1;
  const localX = (row - (GRID_ROWS - 1) / 2) * CELL_SIZE * dir;
  const localZ = (col - (GRID_COLS - 1) / 2) * CELL_SIZE;
  return new THREE.Vector3(stageX + localX, STAGE_DECK_Y, localZ);
}

/**
 * Crée la plateforme scénique complète (estrade, bordure néon, arche truss).
 */
export function createStagePlatform(owner = 'player') {
  const group = new THREE.Group();
  const isPlayer = owner === 'player';
  const stageX = isPlayer ? PLAYER_STAGE_X : ENEMY_STAGE_X;
  const neonColor = isPlayer ? 0x00f0ff : 0xff3050;
  const secondaryColor = isPlayer ? 0xff2a85 : 0xff9500;
  const dir = isPlayer ? 1 : -1;

  group.position.set(stageX, 0, 0);

  const widthX = GRID_ROWS * CELL_SIZE + 1.4;
  const depthZ = GRID_COLS * CELL_SIZE + 1.4;

  // Socle principal
  const deckGeo = new THREE.BoxGeometry(widthX, STAGE_DECK_Y, depthZ);
  const deckMat = new THREE.MeshStandardMaterial({
    color: 0x151524,
    roughness: 0.72,
    metalness: 0.35,
  });
  const deck = new THREE.Mesh(deckGeo, deckMat);
  deck.position.y = STAGE_DECK_Y / 2;
  group.add(deck);

  // Bande lumineuse frontale vers la fosse
  const trimGeo = new THREE.BoxGeometry(0.18, 0.22, depthZ + 0.06);
  const trimMat = new THREE.MeshStandardMaterial({
    color: neonColor,
    emissive: neonColor,
    emissiveIntensity: 1.6,
    roughness: 0.25,
  });
  const trim = new THREE.Mesh(trimGeo, trimMat);
  trim.position.set((widthX / 2) * dir, STAGE_DECK_Y - 0.14, 0);
  group.add(trim);

  // Bordures latérales néon
  const sideTrimGeo = new THREE.BoxGeometry(widthX, 0.14, 0.14);
  const sideTrimMat = new THREE.MeshStandardMaterial({
    color: secondaryColor,
    emissive: secondaryColor,
    emissiveIntensity: 1.2,
  });
  [-1, 1].forEach((side) => {
    const sTrim = new THREE.Mesh(sideTrimGeo, sideTrimMat);
    sTrim.position.set(0, STAGE_DECK_Y - 0.12, (depthZ / 2) * side);
    group.add(sTrim);
  });

  // Arche métallique arrière (Truss de concert)
  const trussMat = new THREE.MeshStandardMaterial({
    color: 0x26293d,
    metalness: 0.65,
    roughness: 0.45,
  });
  const backX = -(widthX / 2 - 0.35) * dir;
  const pillarGeo = new THREE.BoxGeometry(0.36, 6.2, 0.36);

  [-1, 1].forEach((side) => {
    const pillar = new THREE.Mesh(pillarGeo, trussMat);
    pillar.position.set(backX, STAGE_DECK_Y + 3.1, (depthZ / 2 - 0.45) * side);
    group.add(pillar);
  });

  const crossbarGeo = new THREE.BoxGeometry(0.42, 0.42, depthZ - 0.5);
  const crossbar = new THREE.Mesh(crossbarGeo, trussMat);
  crossbar.position.set(backX, STAGE_DECK_Y + 6.1, 0);
  group.add(crossbar);

  // Rampe de spots sur l'arche
  const bulbGeo = new THREE.SphereGeometry(0.22, 8, 8);
  const bulbs = [];
  for (let i = -2; i <= 2; i++) {
    const bMat = new THREE.MeshStandardMaterial({
      color: i % 2 === 0 ? neonColor : secondaryColor,
      emissive: i % 2 === 0 ? neonColor : secondaryColor,
      emissiveIntensity: 1.8,
    });
    const bulb = new THREE.Mesh(bulbGeo, bMat);
    bulb.position.set(backX + 0.25 * dir, STAGE_DECK_Y + 5.75, i * 2.4);
    group.add(bulb);
    bulbs.push(bMat);
  }

  return { group, trimMat, bulbs };
}

/**
 * Fabrique un module 3D optimisé (Matériaux légers MeshStandard/MeshLambert)
 * Retourne { group, emissives, animData } pour les animations BPM et dégâts diégétiques.
 */
export function createModuleMesh(type, owner = 'player', instrumentId = 'guitar') {
  const isPlayer = owner === 'player';
  const primaryNeon = isPlayer ? 0x00f0ff : 0xff3050;
  const secondaryNeon = isPlayer ? 0xff2a85 : 0xff9a00;
  const bodyDark = isPlayer ? 0x1d2238 : 0x2a1824;

  const group = new THREE.Group();
  // Orientation vers la fosse (+X pour le joueur, -X pour l'ennemi)
  group.rotation.y = isPlayer ? 0 : Math.PI;

  const emissives = [];
  const animData = { type, cones: [], laserBeam: null, turret: null, platters: [], floatObj: null };

  const darkMat = new THREE.MeshStandardMaterial({
    color: bodyDark,
    roughness: 0.65,
    metalness: 0.4,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x454e6b,
    roughness: 0.42,
    metalness: 0.72,
  });

  const makeNeonMat = (hex, intensity = 1.6) => {
    const m = new THREE.MeshStandardMaterial({
      color: hex,
      emissive: hex,
      emissiveIntensity: intensity,
      roughness: 0.25,
    });
    emissives.push({ mat: m, baseIntensity: intensity, baseHex: hex });
    return m;
  };

  if (type === 'structure') {
    // Socle & Structure renforcée : blindage truss + barres de renfort lumineuses
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.55, 1.75), darkMat);
    base.position.y = 0.275;
    group.add(base);

    const shield = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.25, 1.65), metalMat);
    shield.position.set(0.68, 0.85, 0);
    group.add(shield);

    const neonBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.92, 1.35),
      makeNeonMat(primaryNeon, 1.35)
    );
    neonBar.position.set(0.84, 0.85, 0);
    group.add(neonBar);

    // Pylônes d'angle
    const postGeo = new THREE.BoxGeometry(0.18, 1.3, 0.18);
    [[-0.65, -0.65], [-0.65, 0.65]].forEach(([px, pz]) => {
      const p = new THREE.Mesh(postGeo, metalMat);
      p.position.set(px, 0.9, pz);
      group.add(p);
    });
  } else if (type === 'amp') {
    // Caisson de Basses / Ampli : double subwoofer vibrant au BPM
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.45, 2.05, 1.75), darkMat);
    cab.position.y = 1.025;
    group.add(cab);

    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 1.9, 1.65),
      makeNeonMat(primaryNeon, 1.45)
    );
    frame.position.set(0.71, 1.025, 0);
    group.add(frame);

    const innerFace = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.72, 1.45), metalMat);
    innerFace.position.set(0.73, 1.025, 0);
    group.add(innerFace);

    // Deux cônes de basses qui pompent au rythme
    const coneGeo = new THREE.CylinderGeometry(0.46, 0.22, 0.22, 14);
    coneGeo.rotateZ(-Math.PI / 2);
    const coneMat = new THREE.MeshStandardMaterial({ color: 0x0d0f1a, roughness: 0.5 });
    const ringGeo = new THREE.TorusGeometry(0.45, 0.05, 8, 16);
    ringGeo.rotateY(Math.PI / 2);
    const ringMat = makeNeonMat(secondaryNeon, 1.9);

    [0.58, 1.46].forEach((cy) => {
      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.position.set(0.82, cy, 0);
      group.add(cone);
      animData.cones.push(cone);

      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.set(0.83, cy, 0);
      group.add(ring);
    });
  } else if (type === 'laser') {
    // Projecteur Laser / Spot : tourelle spot + faisceau lumineux volumétrique
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.72, 0.6, 10), darkMat);
    pedestal.position.y = 0.3;
    group.add(pedestal);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 1.45, 8), metalMat);
    pole.position.y = 1.25;
    group.add(pole);

    const headGroup = new THREE.Group();
    headGroup.position.set(0, 2.05, 0);
    group.add(headGroup);

    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.55, 0.58), darkMat);
    headGroup.add(housing);

    const lens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, 0.14, 12),
      makeNeonMat(secondaryNeon, 2.4)
    );
    lens.rotation.z = Math.PI / 2;
    lens.position.set(0.38, 0, 0);
    headGroup.add(lens);

    // Cône laser additif qui balaie la fosse
    const beamLen = 13.5;
    const beamGeo = new THREE.ConeGeometry(2.1, beamLen, 12, 1, true);
    beamGeo.translate(0, -beamLen / 2, 0);
    beamGeo.rotateZ(Math.PI / 2);
    const beamMat = new THREE.MeshBasicMaterial({
      color: isPlayer ? 0xd938ff : 0xff3b30,
      transparent: true,
      opacity: 0.18,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(0.42, 0, 0);
    headGroup.add(beam);

    animData.laserHead = headGroup;
    animData.laserBeam = beam;
    animData.laserBeamMat = beamMat;
  } else if (type === 'pyro') {
    // Canon Pyrotechnique : défense automatique qui brûle les ennemis proches
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.85, 0.55, 10), darkMat);
    base.position.y = 0.275;
    group.add(base);

    const turret = new THREE.Group();
    turret.position.y = 0.72;
    group.add(turret);

    const body = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.72, 1.05), metalMat);
    body.position.y = 0.32;
    turret.add(body);

    const barrelGeo = new THREE.CylinderGeometry(0.18, 0.22, 1.15, 10);
    barrelGeo.rotateZ(-Math.PI / 2);
    const emberMat = makeNeonMat(0xff6a00, 2.2);

    [-0.28, 0.28].forEach((bz) => {
      const barrel = new THREE.Mesh(barrelGeo, darkMat);
      barrel.position.set(0.68, 0.42, bz);
      turret.add(barrel);

      const nozzle = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.055, 8, 12), emberMat);
      nozzle.rotation.y = Math.PI / 2;
      nozzle.position.set(1.25, 0.42, bz);
      turret.add(nozzle);
    });

    const core = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 10), makeNeonMat(0xffae00, 2.4));
    core.position.set(0, 0.82, 0);
    turret.add(core);

    animData.turret = turret;
  } else if (type === 'master') {
    // Instrument Maître central (occupe 2 cases en Z)
    const inst = INSTRUMENT_CATALOG[instrumentId] || INSTRUMENT_CATALOG.guitar;
    const instPrimary = isPlayer ? inst.primary : 0xff2848;
    const instSecondary = isPlayer ? inst.secondary : 0xffae00;

    // Podium central lumineux
    const podium = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.75, 3.85), darkMat);
    podium.position.y = 0.375;
    group.add(podium);

    const podiumTrim = new THREE.Mesh(
      new THREE.BoxGeometry(1.96, 0.16, 3.92),
      makeNeonMat(instPrimary, 1.9)
    );
    podiumTrim.position.y = 0.72;
    group.add(podiumTrim);

    const centerpiece = new THREE.Group();
    centerpiece.position.y = 0.8;
    group.add(centerpiece);

    if (instrumentId === 'guitar') {
      // Guitare Électrique Flying-V géante iconique
      const gGroup = new THREE.Group();
      gGroup.position.y = 1.65;
      gGroup.rotation.z = -0.18;

      const wingGeo = new THREE.BoxGeometry(0.26, 1.45, 0.56);
      const bodyMat = makeNeonMat(instPrimary, 1.75);
      const wingL = new THREE.Mesh(wingGeo, bodyMat);
      wingL.position.set(0, -0.35, -0.42);
      wingL.rotation.x = 0.42;
      gGroup.add(wingL);

      const wingR = new THREE.Mesh(wingGeo, bodyMat);
      wingR.position.set(0, -0.35, 0.42);
      wingR.rotation.x = -0.42;
      gGroup.add(wingR);

      const neck = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.95, 0.28), metalMat);
      neck.position.set(0, 1.15, 0);
      gGroup.add(neck);

      const headstock = new THREE.Mesh(
        new THREE.BoxGeometry(0.2, 0.52, 0.44),
        makeNeonMat(instSecondary, 2.0)
      );
      headstock.position.set(0, 2.25, 0);
      gGroup.add(headstock);

      centerpiece.add(gGroup);
      animData.floatObj = gGroup;
    } else if (instrumentId === 'dj') {
      // Console Platines DJ futuriste avec 2 vinyles lumineux rotatifs
      const desk = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.15, 3.2), darkMat);
      desk.position.y = 0.58;
      centerpiece.add(desk);

      const frontEq = new THREE.Mesh(
        new THREE.BoxGeometry(0.1, 0.75, 2.8),
        makeNeonMat(instPrimary, 1.85)
      );
      frontEq.position.set(0.62, 0.62, 0);
      centerpiece.add(frontEq);

      const platterGeo = new THREE.CylinderGeometry(0.56, 0.56, 0.12, 16);
      const platterMat = makeNeonMat(instSecondary, 1.9);
      [-0.85, 0.85].forEach((pz) => {
        const platter = new THREE.Mesh(platterGeo, platterMat);
        platter.position.set(0, 1.22, pz);
        const marker = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.08), darkMat);
        marker.position.x = 0.2;
        platter.add(marker);
        centerpiece.add(platter);
        animData.platters.push(platter);
      });

      const arch = new THREE.Mesh(
        new THREE.TorusGeometry(1.45, 0.09, 8, 24, Math.PI),
        makeNeonMat(instPrimary, 2.0)
      );
      arch.rotation.y = Math.PI / 2;
      arch.position.set(-0.2, 1.35, 0);
      centerpiece.add(arch);
    } else {
      // Synthétiseur double clavier + halo Synthwave
      const stand = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.1, 2.9), metalMat);
      stand.position.y = 0.55;
      centerpiece.add(stand);

      const lowerDeck = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.24, 3.1), darkMat);
      lowerDeck.position.set(0.12, 1.18, 0);
      lowerDeck.rotation.z = -0.15;
      centerpiece.add(lowerDeck);

      const keys = new THREE.Mesh(
        new THREE.BoxGeometry(0.45, 0.12, 2.75),
        makeNeonMat(instSecondary, 2.1)
      );
      keys.position.set(0.32, 1.28, 0);
      keys.rotation.z = -0.15;
      centerpiece.add(keys);

      const sun = new THREE.Mesh(
        new THREE.CylinderGeometry(1.15, 1.15, 0.16, 20),
        makeNeonMat(instPrimary, 2.0)
      );
      sun.rotation.z = Math.PI / 2;
      sun.position.set(-0.45, 2.35, 0);
      centerpiece.add(sun);
      animData.floatObj = sun;
    }
  }

  return { group, emissives, animData };
}

/**
 * Classe StageBuilder : gère la Phase 1 ("Backstage Builder")
 * Grille magnétique 6x4, placement/retrait tactile, budget 1000 Crédits Son, localStorage.
 */
export class StageBuilder {
  constructor(scene, camera, audio, onLaunchCallback) {
    this.scene = scene;
    this.camera = camera;
    this.audio = audio;
    this.onLaunchCallback = onLaunchCallback;

    this.active = true;
    this.selectedModule = 'structure';
    this.selectedInstrument = 'guitar';
    this.budget = MAX_BUDGET;

    // Map "col,row" -> { col, row, type, visual, animScale }
    this.placedModules = new Map();
    this.gridTiles = [];
    this.masterVisual = null;
    this.hoveredTile = null;

    this.rootGroup = new THREE.Group();
    this.scene.add(this.rootGroup);

    this.modulesGroup = new THREE.Group();
    this.rootGroup.add(this.modulesGroup);

    this.gridGroup = new THREE.Group();
    this.rootGroup.add(this.gridGroup);

    this.raycaster = new THREE.Raycaster();
    this.pointerNdc = new THREE.Vector2();

    this._buildMagneticGrid();
    this._bindUI();
    this._loadFromStorage();
    this._rebuildMasterVisual();
    this._syncUI();
  }

  _buildMagneticGrid() {
    const tileGeo = new THREE.PlaneGeometry(CELL_SIZE - 0.18, CELL_SIZE - 0.18);
    tileGeo.rotateX(-Math.PI / 2);

    for (let row = 0; row < GRID_ROWS; row++) {
      for (let col = 0; col < GRID_COLS; col++) {
        const master = isMasterSlot(col, row);
        const pos = gridToWorld(col, row, 'player');

        const mat = new THREE.MeshBasicMaterial({
          color: master ? 0xff2a85 : 0x00f0ff,
          transparent: true,
          opacity: master ? 0.24 : 0.16,
          side: THREE.DoubleSide,
        });

        const tile = new THREE.Mesh(tileGeo, mat);
        tile.position.set(pos.x, STAGE_DECK_Y + 0.025, pos.z);
        tile.userData = { col, row, isMaster: master, baseOpacity: master ? 0.24 : 0.16 };

        // Cadre magnétique fin autour de chaque emplacement
        const borderGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(CELL_SIZE - 0.16, 0.02, CELL_SIZE - 0.16));
        const borderMat = new THREE.LineBasicMaterial({
          color: master ? 0xff2a85 : 0x00f0ff,
          transparent: true,
          opacity: master ? 0.55 : 0.42,
        });
        const border = new THREE.LineSegments(borderGeo, borderMat);
        tile.add(border);

        this.gridGroup.add(tile);
        this.gridTiles.push(tile);
      }
    }
  }

  _bindUI() {
    // VU-mètre de Crédits Son (20 segments)
    const vuContainer = document.getElementById('budget-vu');
    if (vuContainer && vuContainer.children.length === 0) {
      for (let i = 0; i < 20; i++) {
        const seg = document.createElement('div');
        seg.className = 'vu-seg';
        if (i >= 12 && i < 16) seg.classList.add('mid');
        if (i >= 16) seg.classList.add('hot');
        vuContainer.appendChild(seg);
      }
    }

    // Sélection d'Instrument Maître
    document.querySelectorAll('#instrument-picker .inst-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const inst = btn.dataset.instrument;
        this.setInstrument(inst);
      });
    });

    // Sélection de module
    document.querySelectorAll('#module-picker .mod-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.selectedModule = btn.dataset.module;
        this.audio.unlock();
        this._syncUI();
      });
    });

    // Bouton Auto-Scène rapide
    const autoBtn = document.getElementById('btn-auto-stage');
    if (autoBtn) {
      autoBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.applyAutoPreset();
      });
    }

    // Bouton Vider
    const clearBtn = document.getElementById('btn-clear-stage');
    if (clearBtn) {
      clearBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.clearAllModules();
      });
    }

    // Bouton diégétique LANCER LE CONCERT
    const launchBtn = document.getElementById('btn-launch-concert');
    if (launchBtn) {
      launchBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.saveToStorage();
        if (this.onLaunchCallback) {
          this.onLaunchCallback(this.getStageConfig());
        }
      });
    }
  }

  setInstrument(instrumentId) {
    if (!INSTRUMENT_CATALOG[instrumentId]) return;
    this.selectedInstrument = instrumentId;
    this.audio.setInstrument(instrumentId);
    this.audio.playInstrumentPreview(instrumentId);
    this._rebuildMasterVisual();
    this.saveToStorage();
    this._syncUI();
  }

  _rebuildMasterVisual() {
    if (this.masterVisual) {
      this.modulesGroup.remove(this.masterVisual.group);
    }
    const visual = createModuleMesh('master', 'player', this.selectedInstrument);
    const p1 = gridToWorld(MASTER_SLOTS[0].col, MASTER_SLOTS[0].row, 'player');
    const p2 = gridToWorld(MASTER_SLOTS[1].col, MASTER_SLOTS[1].row, 'player');
    visual.group.position.set((p1.x + p2.x) / 2, STAGE_DECK_Y, (p1.z + p2.z) / 2);
    this.modulesGroup.add(visual.group);
    this.masterVisual = visual;
  }

  _key(col, row) {
    return `${col},${row}`;
  }

  placeOrToggleAt(col, row, silent = false) {
    if (isMasterSlot(col, row)) {
      // Toucher l'Instrument Maître au centre fait défiler les 3 instruments
      const keys = Object.keys(INSTRUMENT_CATALOG);
      const nextIdx = (keys.indexOf(this.selectedInstrument) + 1) % keys.length;
      this.setInstrument(keys[nextIdx]);
      return;
    }

    const key = this._key(col, row);
    const existing = this.placedModules.get(key);

    if (existing) {
      // Retirer le module et rembourser son coût
      this.modulesGroup.remove(existing.visual.group);
      this.placedModules.delete(key);
      this.budget += MODULE_CATALOG[existing.type].cost;
      if (!silent) {
        this.audio.playRemoveModule();
        this.saveToStorage();
      }
      this._syncUI();
      return;
    }

    const spec = MODULE_CATALOG[this.selectedModule];
    if (!spec) return;

    if (this.budget < spec.cost) {
      if (!silent) this.audio.playError();
      const valEl = document.getElementById('budget-value');
      if (valEl) {
        valEl.classList.remove('shake');
        void valEl.offsetWidth;
        valEl.classList.add('shake');
      }
      return;
    }

    const visual = createModuleMesh(spec.id, 'player', this.selectedInstrument);
    const pos = gridToWorld(col, row, 'player');
    visual.group.position.copy(pos);
    visual.group.scale.setScalar(silent ? 1 : 0.01);
    this.modulesGroup.add(visual.group);

    this.placedModules.set(key, {
      col,
      row,
      type: spec.id,
      visual,
      animScale: silent ? 1 : 0.01,
    });
    this.budget -= spec.cost;
    if (!silent) {
      this.audio.playPlaceModule(spec.id);
      this.saveToStorage();
    }
    this._syncUI();
  }

  clearAllModules(silent = false) {
    for (const entry of this.placedModules.values()) {
      this.modulesGroup.remove(entry.visual.group);
    }
    this.placedModules.clear();
    this.budget = MAX_BUDGET;
    if (!silent) {
      this.audio.playRemoveModule();
      this.saveToStorage();
    }
    this._syncUI();
  }

  applyAutoPreset(silent = false) {
    this.clearAllModules(true);
    // Configuration équilibrée (950 / 1000 Crédits Son) :
    // 2 Socles (200) + 1 Ampli (200) + 2 Lasers (300) + 1 Pyro (250)
    const preset = [
      { col: 1, row: 3, type: 'amp' },
      { col: 4, row: 3, type: 'pyro' },
      { col: 0, row: 2, type: 'laser' },
      { col: 5, row: 2, type: 'laser' },
      { col: 2, row: 3, type: 'structure' },
      { col: 3, row: 3, type: 'structure' },
    ];
    for (const item of preset) {
      this.selectedModule = item.type;
      this.placeOrToggleAt(item.col, item.row, silent);
    }
    this.selectedModule = 'structure';
    if (!silent) this.saveToStorage();
    this._syncUI();
  }

  handleTap(clientX, clientY, canvasRect) {
    if (!this.active) return false;
    this.pointerNdc.x = ((clientX - canvasRect.left) / canvasRect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - canvasRect.top) / canvasRect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);

    const hits = this.raycaster.intersectObjects(this.gridTiles, false);
    if (hits.length > 0) {
      const { col, row } = hits[0].object.userData;
      this.placeOrToggleAt(col, row);
      return true;
    }
    return false;
  }

  handleHover(clientX, clientY, canvasRect) {
    if (!this.active) return;
    this.pointerNdc.x = ((clientX - canvasRect.left) / canvasRect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - canvasRect.top) / canvasRect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);

    const hits = this.raycaster.intersectObjects(this.gridTiles, false);
    const nextTile = hits.length > 0 ? hits[0].object : null;

    if (this.hoveredTile && this.hoveredTile !== nextTile) {
      this.hoveredTile.material.opacity = this.hoveredTile.userData.baseOpacity;
    }
    this.hoveredTile = nextTile;
    if (this.hoveredTile) {
      this.hoveredTile.material.opacity = 0.48;
    }
  }

  setVisible(visible) {
    this.active = visible;
    this.rootGroup.visible = visible;
    if (visible) {
      this._syncUI();
    }
  }

  update(dt, beatState) {
    if (!this.active) return;

    // Animation ressort des modules fraîchement posés + pulsation au rythme
    for (const entry of this.placedModules.values()) {
      if (entry.animScale < 1) {
        entry.animScale = Math.min(1, entry.animScale + dt * 7.5);
        const s = 1 + Math.sin(entry.animScale * Math.PI) * 0.18 * (1 - entry.animScale);
        const finalScale = entry.animScale * s;
        entry.visual.group.scale.setScalar(finalScale);
      }
      this._animateModuleIdle(entry.visual, beatState, dt);
    }

    if (this.masterVisual) {
      this._animateModuleIdle(this.masterVisual, beatState, dt);
    }
  }

  _animateModuleIdle(visual, beatState, dt) {
    const a = visual.animData;
    if (a.cones.length > 0) {
      const pump = 1 + beatState.beatPulse * 0.16;
      a.cones.forEach((c) => c.scale.set(1, pump, 1));
    }
    if (a.laserHead) {
      a.laserHead.rotation.y = Math.sin(beatState.exactBeats * 0.65) * 0.45;
      a.laserHead.rotation.z = -0.18 + Math.cos(beatState.exactBeats * 0.4) * 0.08;
    }
    if (a.platters.length > 0) {
      a.platters.forEach((p, idx) => {
        p.rotation.y += dt * (idx === 0 ? 3.2 : -3.2);
      });
    }
    if (a.floatObj) {
      a.floatObj.rotation.y = Math.sin(beatState.exactBeats * 0.5) * 0.35;
    }
  }

  getStageConfig() {
    const modules = [];
    for (const entry of this.placedModules.values()) {
      modules.push({ col: entry.col, row: entry.row, type: entry.type });
    }
    return {
      instrument: this.selectedInstrument,
      modules,
    };
  }

  saveToStorage() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.getStageConfig()));
    } catch (_) {
      // Navigation privée iOS : ignorer silencieusement
    }
  }

  _loadFromStorage() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        // Premier lancement : pré-remplir une scène prête à jouer (modifiable librement)
        this.applyAutoPreset(true);
        return;
      }
      const parsed = JSON.parse(raw);
      if (parsed.instrument && INSTRUMENT_CATALOG[parsed.instrument]) {
        this.selectedInstrument = parsed.instrument;
        this.audio.setInstrument(this.selectedInstrument);
      }
      this.clearAllModules(true);
      if (Array.isArray(parsed.modules)) {
        for (const m of parsed.modules) {
          if (
            MODULE_CATALOG[m.type] &&
            m.type !== 'master' &&
            Number.isInteger(m.col) &&
            Number.isInteger(m.row) &&
            m.col >= 0 && m.col < GRID_COLS &&
            m.row >= 0 && m.row < GRID_ROWS &&
            !isMasterSlot(m.col, m.row) &&
            this.budget >= MODULE_CATALOG[m.type].cost
          ) {
            const visual = createModuleMesh(m.type, 'player', this.selectedInstrument);
            visual.group.position.copy(gridToWorld(m.col, m.row, 'player'));
            this.modulesGroup.add(visual.group);
            this.placedModules.set(this._key(m.col, m.row), {
              col: m.col,
              row: m.row,
              type: m.type,
              visual,
              animScale: 1,
            });
            this.budget -= MODULE_CATALOG[m.type].cost;
          }
        }
      }
    } catch (_) {
      this.applyAutoPreset();
    }
  }

  _syncUI() {
    const budgetEl = document.getElementById('budget-value');
    if (budgetEl) {
      budgetEl.textContent = String(this.budget);
      budgetEl.classList.toggle('low', this.budget < 150);
    }

    const vuSegs = document.querySelectorAll('#budget-vu .vu-seg');
    const litCount = Math.round((this.budget / MAX_BUDGET) * vuSegs.length);
    vuSegs.forEach((seg, idx) => {
      seg.classList.toggle('lit', idx < litCount);
    });

    document.querySelectorAll('#instrument-picker .inst-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.instrument === this.selectedInstrument);
    });

    document.querySelectorAll('#module-picker .mod-btn').forEach((btn) => {
      const mod = btn.dataset.module;
      const spec = MODULE_CATALOG[mod];
      btn.classList.toggle('active', mod === this.selectedModule);
      btn.classList.toggle('unaffordable', spec && this.budget < spec.cost);
    });
  }
}
