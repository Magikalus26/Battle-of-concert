// ============================================================================
// battleArena.js — Fosse 3D, 3 Geysers de Fans, Scène Ennemie procédurale,
// Troupes (Roadies & Bagarreurs), IA ennemie & Dégâts 100 % Diégétiques
// ============================================================================

import * as THREE from 'three';
import {
  CELL_SIZE,
  ENEMY_STAGE_X,
  GRID_COLS,
  GRID_ROWS,
  INSTRUMENT_CATALOG,
  MASTER_SLOTS,
  MODULE_CATALOG,
  PLAYER_STAGE_X,
  STAGE_DECK_Y,
  createModuleMesh,
  createStagePlatform,
  gridToWorld,
  isMasterSlot,
} from './stageBuilder.js';

export const TROOP_COSTS = {
  brawler: 35,
  roadie: 60,
};

export const ARENA_BOUNDS = {
  minX: -10.4,
  maxX: 10.4,
  minZ: -9.8,
  maxZ: 9.8,
};

export class BattleArena {
  constructor(scene, audio, hero) {
    this.scene = scene;
    this.audio = audio;
    this.hero = hero;

    this.staticGroup = new THREE.Group();
    this.scene.add(this.staticGroup);

    this.battleGroup = new THREE.Group();
    this.scene.add(this.battleGroup);

    this.playerModules = [];
    this.enemyModules = [];
    this.enemyHitboxes = []; // Hitboxes élargies pour Raycasting tactile iPhone

    this.geysers = [];
    this.troops = [];
    this.fanOrbs = [];
    this.pyroBlasts = [];
    this.crowdMembers = [];

    this.playerFans = 50;
    this.enemyFans = 40;
    this.troopOrder = 'charge'; // 'charge' | 'rally'
    this.lockedTarget = null;

    this.cameraShake = 0;
    this.enemyAiTimer = 2.5;
    this.battleResult = null; // null | 'victory' | 'defeat'
    this.pendingTimers = [];

    this._buildEnvironment();
    this._buildGeysers();
    this._buildTargetReticle();
  }

  _buildEnvironment() {
    // Sol de la fosse (sombre, brillance concert)
    const floorGeo = new THREE.PlaneGeometry(54, 34);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x0b0a16,
      roughness: 0.62,
      metalness: 0.25,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    this.staticGroup.add(floor);

    // Lignes lumineuses subtiles de la fosse
    const gridHelper = new THREE.GridHelper(32, 16, 0x241d42, 0x15122b);
    gridHelper.position.y = 0.015;
    gridHelper.scale.set(1.15, 1, 0.72);
    this.staticGroup.add(gridHelper);

    // Plateformes scéniques permanentes (Gauche = Joueur, Droite = Ennemi)
    this.playerPlatform = createStagePlatform('player');
    this.staticGroup.add(this.playerPlatform.group);

    this.enemyPlatform = createStagePlatform('enemy');
    this.staticGroup.add(this.enemyPlatform.group);

    // Barrières de sécurité + silhouettes de la foule qui sautent au BPM !
    const barrierMat = new THREE.MeshStandardMaterial({ color: 0x222436, metalness: 0.6, roughness: 0.5 });
    const crowdGeo = new THREE.BoxGeometry(0.42, 1.05, 0.36);
    const stickGeo = new THREE.BoxGeometry(0.08, 0.35, 0.08);

    [-11.6, 11.6].forEach((zPos, sideIdx) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(24, 0.85, 0.2), barrierMat);
      rail.position.set(0, 0.42, zPos);
      this.staticGroup.add(rail);

      for (let i = 0; i < 22; i++) {
        const x = -10.5 + i * 1.0 + (Math.random() - 0.5) * 0.3;
        const z = zPos + (sideIdx === 0 ? -1.1 - Math.random() * 1.8 : 1.1 + Math.random() * 1.8);
        const bodyMat = new THREE.MeshLambertMaterial({ color: 0x161426 });
        const fanGroup = new THREE.Group();
        fanGroup.position.set(x, 0, z);

        const body = new THREE.Mesh(crowdGeo, bodyMat);
        body.position.y = 0.52;
        fanGroup.add(body);

        if (i % 2 === 0) {
          const glowCol = i % 4 === 0 ? 0x00f0ff : 0xff2a85;
          const stick = new THREE.Mesh(
            stickGeo,
            new THREE.MeshBasicMaterial({ color: glowCol })
          );
          stick.position.set(0, 1.22, 0);
          fanGroup.add(stick);
        }

        this.staticGroup.add(fanGroup);
        this.crowdMembers.push({
          group: fanGroup,
          phaseOffset: Math.random() * Math.PI * 2,
          jumpAmp: 0.16 + Math.random() * 0.22,
        });
      }
    });
  }

  _buildGeysers() {
    const positions = [
      new THREE.Vector3(0, 0, -6.4),
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, 6.4),
    ];

    positions.forEach((pos, idx) => {
      const group = new THREE.Group();
      group.position.copy(pos);

      // Socle lumineux au sol
      const baseRing = new THREE.Mesh(
        new THREE.RingGeometry(1.9, 2.55, 28),
        new THREE.MeshBasicMaterial({
          color: 0xaad8ff,
          transparent: true,
          opacity: 0.65,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      baseRing.rotation.x = -Math.PI / 2;
      baseRing.position.y = 0.03;
      group.add(baseRing);

      // Cœur lumineux
      const coreDisc = new THREE.Mesh(
        new THREE.CircleGeometry(1.45, 24),
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.26,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      coreDisc.rotation.x = -Math.PI / 2;
      coreDisc.position.y = 0.02;
      group.add(coreDisc);

      // Colonne de lumière ascendante
      const beamHeight = 9.5;
      const beamMat = new THREE.MeshBasicMaterial({
        color: 0xb8e6ff,
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.65, 1.75, beamHeight, 16, 1, true),
        beamMat
      );
      beam.position.y = beamHeight / 2;
      group.add(beam);

      // Anneau rotatif flottant
      const haloMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.7,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const halo = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.07, 6, 20), haloMat);
      halo.rotation.x = Math.PI / 2;
      halo.position.y = 1.6;
      group.add(halo);

      this.staticGroup.add(group);

      this.geysers.push({
        id: idx,
        position: pos,
        radius: 2.85,
        owner: 'neutral', // 'neutral' | 'player' | 'enemy'
        captureProgress: 0, // -1 (enemy) .. 0 (neutral) .. +1 (player)
        fanAccum: 0,
        group,
        baseMat: baseRing.material,
        coreMat: coreDisc.material,
        beamMat,
        beam,
        halo,
        haloMat,
      });
    });
  }

  _buildTargetReticle() {
    // Viseur diégétique 3D qui verrouille le module ennemi ciblé
    this.reticleGroup = new THREE.Group();
    this.reticleGroup.visible = false;

    const outer = new THREE.Mesh(
      new THREE.RingGeometry(1.15, 1.38, 24),
      new THREE.MeshBasicMaterial({
        color: 0x00f0ff,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    outer.rotation.x = -Math.PI / 2;
    this.reticleGroup.add(outer);

    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.95, 5.2, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xff2a85,
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    beacon.position.y = 2.6;
    this.reticleGroup.add(beacon);

    this.scene.add(this.reticleGroup);
  }

  /**
   * Initialise une nouvelle Bataille de Concert à partir de la scène du joueur
   * et génère procéduralement une scène ennemie modulaire à droite.
   */
  startBattle(playerStageConfig) {
    this.clearBattleEntities();
    this.battleResult = null;
    this.playerFans = 55;
    this.enemyFans = 40;
    this.troopOrder = 'charge';
    this.enemyAiTimer = 2.2;
    this.lockedTarget = null;
    this.cameraShake = 0;

    // Réinitialiser les 3 geysers
    for (const g of this.geysers) {
      g.owner = 'neutral';
      g.captureProgress = 0;
      g.fanAccum = 0;
    }

    // 1. Construire la scène du joueur à gauche
    this._spawnStageModules('player', playerStageConfig);

    // 2. Générer procéduralement la scène ennemie à droite
    const enemyConfig = this._generateProceduralEnemyStage(playerStageConfig.instrument);
    this._spawnStageModules('enemy', enemyConfig);

    this.battleGroup.visible = true;
    this.audio.setIntensity(0);
    this._syncOrderUI();
  }

  clearBattleEntities() {
    for (const id of this.pendingTimers) clearTimeout(id);
    this.pendingTimers = [];
    while (this.battleGroup.children.length > 0) {
      this.battleGroup.remove(this.battleGroup.children[0]);
    }
    this.playerModules = [];
    this.enemyModules = [];
    this.enemyHitboxes = [];
    this.troops = [];
    this.fanOrbs = [];
    this.pyroBlasts = [];
    this.reticleGroup.visible = false;
  }

  _generateProceduralEnemyStage(playerInstrument) {
    const instKeys = Object.keys(INSTRUMENT_CATALOG);
    const rivalPool = instKeys.filter((k) => k !== playerInstrument);
    const enemyInst = rivalPool[Math.floor(Math.random() * rivalPool.length)] || 'guitar';

    // Budget ennemi ~1050 Crédits Son pour un duel équilibré et dynamique
    let budget = 1050;
    const occupied = new Set();
    const modules = [];

    const tryAdd = (col, row, type) => {
      const key = `${col},${row}`;
      const cost = MODULE_CATALOG[type].cost;
      if (occupied.has(key) || isMasterSlot(col, row) || budget < cost) return false;
      occupied.add(key);
      budget -= cost;
      modules.push({ col, row, type });
      return true;
    };

    // Toujours 1 Pyro + 1 Ampli + 1 Laser garantis sur des emplacements variés
    const frontCols = [0, 1, 2, 3, 4, 5].sort(() => Math.random() - 0.5);
    tryAdd(frontCols[0], 3, 'pyro');
    tryAdd(frontCols[1], 3, 'amp');
    tryAdd(frontCols[2], 2, 'laser');

    // Compléter procéduralement le reste du budget
    const types = ['structure', 'amp', 'laser', 'pyro'];
    let guard = 0;
    while (budget >= 100 && guard < 40) {
      guard++;
      const col = Math.floor(Math.random() * GRID_COLS);
      const row = Math.random() < 0.65 ? 3 : Math.random() < 0.7 ? 2 : 0;
      const type = types[Math.floor(Math.random() * types.length)];
      tryAdd(col, row, type);
    }

    return { instrument: enemyInst, modules };
  }

  _spawnStageModules(owner, config) {
    const list = owner === 'player' ? this.playerModules : this.enemyModules;

    // Bonus de résistance globale apporté par les modules Socle & Structure
    const structureCount = config.modules.filter((m) => m.type === 'structure').length;
    const hpMultiplier = 1 + structureCount * 0.14;

    // Instrument Maître central
    const masterVisual = createModuleMesh('master', owner, config.instrument);
    const p1 = gridToWorld(MASTER_SLOTS[0].col, MASTER_SLOTS[0].row, owner);
    const p2 = gridToWorld(MASTER_SLOTS[1].col, MASTER_SLOTS[1].row, owner);
    const masterPos = new THREE.Vector3((p1.x + p2.x) / 2, STAGE_DECK_Y, (p1.z + p2.z) / 2);
    masterVisual.group.position.copy(masterPos);
    this.battleGroup.add(masterVisual.group);

    const masterMod = this._registerModule(owner, 'master', masterPos, masterVisual, MODULE_CATALOG.master.hp * hpMultiplier, true);
    list.push(masterMod);

    // Modules construits sur la grille 6x4
    for (const m of config.modules) {
      const spec = MODULE_CATALOG[m.type];
      if (!spec) continue;
      const visual = createModuleMesh(m.type, owner, config.instrument);
      const pos = gridToWorld(m.col, m.row, owner);
      visual.group.position.copy(pos);
      this.battleGroup.add(visual.group);

      const mod = this._registerModule(owner, m.type, pos, visual, spec.hp * hpMultiplier, false);
      list.push(mod);
    }
  }

  _registerModule(owner, type, worldPos, visual, maxHp, isMaster) {
    const mod = {
      owner,
      type,
      isMaster,
      worldPos: worldPos.clone(),
      baseY: worldPos.y,
      baseRotY: visual.group.rotation.y,
      visual,
      hp: maxHp,
      maxHp,
      destroyed: false,
      actionCooldown: 1.5 + Math.random() * 1.5,
      smokeTimer: 0,
      sparkTimer: 0,
      hitFlash: 0,
      hitbox: null,
    };

    // Hitbox invisible élargie pour le ciblage tactile au doigt sur iPhone
    if (owner === 'enemy') {
      const hbGeo = isMaster
        ? new THREE.BoxGeometry(2.6, 3.8, 4.4)
        : new THREE.BoxGeometry(2.35, 3.0, 2.35);
      const hbMat = new THREE.MeshBasicMaterial({ visible: false });
      const hitbox = new THREE.Mesh(hbGeo, hbMat);
      hitbox.position.set(worldPos.x, worldPos.y + 1.3, worldPos.z);
      hitbox.userData.enemyModule = mod;
      this.battleGroup.add(hitbox);
      this.enemyHitboxes.push(hitbox);
      mod.hitbox = hitbox;
    }

    return mod;
  }

  // ---------- Statistiques dynamiques issues des modules actifs ----------

  getActiveCount(owner, type) {
    const list = owner === 'player' ? this.playerModules : this.enemyModules;
    let count = 0;
    for (const m of list) {
      if (!m.destroyed && m.type === type) count++;
    }
    return count;
  }

  getPlayerPointRange() {
    // Portée de base généreuse + bonus de chaque Caisson de Basses (Ampli) actif
    return 19.5 + this.getActiveCount('player', 'amp') * 2.8;
  }

  getPlayerAmpBonus() {
    return this.getActiveCount('player', 'amp');
  }

  getControlledGeyserCount(owner) {
    let c = 0;
    for (const g of this.geysers) {
      if (g.owner === owner) c++;
    }
    return c;
  }

  isHeroInGeyser() {
    for (const g of this.geysers) {
      const dx = this.hero.position.x - g.position.x;
      const dz = this.hero.position.z - g.position.z;
      if (dx * dx + dz * dz <= g.radius * g.radius) {
        return true;
      }
    }
    return false;
  }

  // ---------- Ciblage & Dégâts 100 % Diégétiques ----------

  selectTargetModule(mod) {
    if (mod && !mod.destroyed && mod.owner === 'enemy') {
      this.lockedTarget = mod;
      return true;
    }
    return false;
  }

  getBestTargetInRange() {
    const maxRange = this.getPlayerPointRange();
    if (
      this.lockedTarget &&
      !this.lockedTarget.destroyed &&
      this.hero.position.distanceTo(this.lockedTarget.worldPos) <= maxRange + 2.5
    ) {
      return this.lockedTarget;
    }

    let best = null;
    let bestDist = Infinity;
    for (const m of this.enemyModules) {
      if (m.destroyed) continue;
      const d = this.hero.position.distanceTo(m.worldPos);
      if (d <= maxRange && d < bestDist) {
        bestDist = d;
        best = m;
      }
    }
    this.lockedTarget = best;
    return best;
  }

  damageModule(mod, amount) {
    if (!mod || mod.destroyed || this.battleResult) return;

    // Si l'Instrument Maître est protégé par d'autres modules, il subit légèrement moins de dégâts
    let finalDmg = amount;
    if (mod.isMaster) {
      const list = mod.owner === 'player' ? this.playerModules : this.enemyModules;
      const escorts = list.filter((m) => !m.destroyed && !m.isMaster).length;
      if (escorts > 0) {
        finalDmg *= 0.72;
      }
    }

    mod.hp = Math.max(0, mod.hp - finalDmg);
    mod.hitFlash = 0.18;

    // Étincelles d'impact immédiates
    this.hero.spawnSpark(
      new THREE.Vector3(mod.worldPos.x, mod.worldPos.y + 1.2, mod.worldPos.z),
      0xffae00,
      0.45,
      5.5
    );

    if (mod.hp <= 0) {
      this._destroyModule(mod);
    } else {
      this.audio.playExplosion(false);
      this.cameraShake = Math.max(this.cameraShake, 0.22);
    }
  }

  _destroyModule(mod) {
    mod.destroyed = true;
    mod.hp = 0;

    if (this.lockedTarget === mod) {
      this.lockedTarget = null;
    }
    if (mod.hitbox) {
      const idx = this.enemyHitboxes.indexOf(mod.hitbox);
      if (idx >= 0) this.enemyHitboxes.splice(idx, 1);
      this.battleGroup.remove(mod.hitbox);
    }

    // Explosion physique + extinction complète des lumières du module
    this.hero.spawnModuleExplosion(mod.worldPos, mod.isMaster);
    this.audio.playExplosion(true);
    this.cameraShake = Math.max(this.cameraShake, mod.isMaster ? 0.85 : 0.45);

    // Extinction diégétique des matériaux lumineux & affaissement carbonisé
    for (const em of mod.visual.emissives) {
      em.mat.emissive.setHex(0x000000);
      em.mat.emissiveIntensity = 0;
      em.mat.color.setHex(0x18181f);
    }
    if (mod.visual.animData.laserBeam) {
      mod.visual.animData.laserBeam.visible = false;
    }
    mod.visual.group.traverse((child) => {
      if (child.isMesh && child.material && child.material.color) {
        child.material.color.multiplyScalar(0.32);
      }
    });
    mod.visual.group.scale.y = 0.34;
    mod.visual.group.position.y = mod.baseY - 0.12;
    mod.visual.group.rotation.z = (Math.random() - 0.5) * 0.45;
    mod.visual.group.rotation.x = (Math.random() - 0.5) * 0.45;

    // Vérifier condition de Victoire / Défaite
    this._checkStageCollapse();
  }

  _checkStageCollapse() {
    if (this.battleResult) return;

    const enemyAlive = this.enemyModules.filter((m) => !m.destroyed);
    const enemyMaster = this.enemyModules.find((m) => m.isMaster);
    if (enemyAlive.length === 0 || (enemyMaster && enemyMaster.destroyed)) {
      this.battleResult = 'victory';
      // Réaction en chaîne pyrotechnique sur le reste de la scène ennemie !
      enemyAlive.forEach((m, i) => {
        const tid = setTimeout(() => {
          if (!m.destroyed) {
            this.hero.spawnModuleExplosion(m.worldPos, true);
            m.visual.group.scale.y = 0.25;
            for (const em of m.visual.emissives) em.mat.emissiveIntensity = 0;
          }
        }, 120 * (i + 1));
        this.pendingTimers.push(tid);
      });
      return;
    }

    const playerAlive = this.playerModules.filter((m) => !m.destroyed);
    const playerMaster = this.playerModules.find((m) => m.isMaster);
    if (playerAlive.length === 0 || (playerMaster && playerMaster.destroyed)) {
      this.battleResult = 'defeat';
    }
  }

  // ---------- Troupes (Roadies démolisseurs & Bagarreurs de fosse) ----------

  summonTroop(owner, type) {
    const cost = TROOP_COSTS[type] || 35;
    if (owner === 'player') {
      if (this.playerFans < cost) {
        this.audio.playError();
        return false;
      }
      this.playerFans -= cost;
      this.audio.playSummon();
    } else {
      if (this.enemyFans < cost) return false;
      this.enemyFans -= cost;
    }

    const isPlayer = owner === 'player';
    const isRoadie = type === 'roadie';
    const spawnX = isPlayer ? PLAYER_STAGE_X + 5.1 : ENEMY_STAGE_X - 5.1;
    const spawnZ = (Math.random() - 0.5) * 8.5;

    const group = new THREE.Group();
    group.position.set(spawnX, 0, spawnZ);

    const teamColor = isPlayer ? (isRoadie ? 0x00f0ff : 0x39ff9c) : (isRoadie ? 0xff3050 : 0xff9500);
    const bodyMat = new THREE.MeshStandardMaterial({
      color: isPlayer ? 0x1c2540 : 0x381724,
      roughness: 0.6,
    });
    const neonMat = new THREE.MeshStandardMaterial({
      color: teamColor,
      emissive: teamColor,
      emissiveIntensity: 1.5,
    });

    if (isRoadie) {
      // Roadie démolisseur : silhouette massive + marteau-ampli néon
      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.05, 0.92), bodyMat);
      torso.position.y = 0.85;
      group.add(torso);

      const head = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.42, 0.45), neonMat);
      head.position.y = 1.62;
      group.add(head);

      const hammer = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.55, 0.42), neonMat);
      hammer.position.set(0.68, 1.05, 0.35);
      group.add(hammer);
    } else {
      // Bagarreur de fosse : agile, crête lumineuse
      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.82, 0.58), bodyMat);
      torso.position.y = 0.68;
      group.add(torso);

      const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), neonMat);
      head.position.y = 1.28;
      group.add(head);

      const crest = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.12), neonMat);
      crest.position.y = 1.52;
      group.add(crest);
    }

    this.battleGroup.add(group);
    this.hero.spawnShockwave(new THREE.Vector3(spawnX, 0.15, spawnZ), teamColor, 2.0, 0.3);

    this.troops.push({
      owner,
      type,
      group,
      position: group.position,
      vel: new THREE.Vector3(),
      hp: isRoadie ? 170 : 88,
      maxHp: isRoadie ? 170 : 88,
      speed: isRoadie ? 3.4 : 5.4,
      damage: isRoadie ? 34 : 18,
      attackRange: isRoadie ? 2.3 : 1.7,
      attackCd: 0,
      phase: Math.random() * Math.PI * 2,
    });

    return true;
  }

  toggleTroopOrder() {
    this.troopOrder = this.troopOrder === 'charge' ? 'rally' : 'charge';
    this.audio.playOrder(this.troopOrder);
    this.hero.spawnShockwave(
      this.hero.position,
      this.troopOrder === 'rally' ? 0x39ff9c : 0xff2a85,
      4.2,
      0.45
    );
    this._syncOrderUI();
    return this.troopOrder;
  }

  _syncOrderUI() {
    const btn = document.getElementById('btn-order');
    const icon = document.getElementById('order-icon');
    const label = document.getElementById('order-label');
    if (!btn || !icon || !label) return;
    if (this.troopOrder === 'charge') {
      btn.classList.add('order-charge');
      btn.classList.remove('order-rally');
      icon.textContent = '⚔️';
      label.textContent = 'CHARGE';
    } else {
      btn.classList.add('order-rally');
      btn.classList.remove('order-charge');
      icon.textContent = '🛡️';
      label.textContent = 'RALLIER';
    }
  }

  // ---------- Boucle principale de l'arène ----------

  update(dt, beatState, isBattleActive) {
    // 1. Animation foule & lumières des arches scéniques au BPM
    const bounce = Math.abs(Math.sin(beatState.beatPhase * Math.PI));
    for (const fan of this.crowdMembers) {
      fan.group.position.y = Math.abs(Math.sin(beatState.exactBeats * Math.PI + fan.phaseOffset)) * fan.jumpAmp;
    }

    const pulseIntensity = 1.2 + beatState.beatPulse * 1.1;
    this.playerPlatform.trimMat.emissiveIntensity = pulseIntensity;
    this.enemyPlatform.trimMat.emissiveIntensity = pulseIntensity;

    // 2. Décroissance du tremblement caméra
    if (this.cameraShake > 0) {
      this.cameraShake = Math.max(0, this.cameraShake - dt * 2.4);
    }

    if (!isBattleActive) return;

    // 3. Mise à jour des 3 Geysers de Fans
    this._updateGeysers(dt, beatState);

    // 4. Modules des 2 scènes (dégâts diégétiques + défenses auto Pyro & Ampli)
    this._updateStageModules(dt, beatState, this.playerModules);
    this._updateStageModules(dt, beatState, this.enemyModules);

    // 5. Troupes & IA ennemie
    this._updateTroops(dt, beatState);
    this._updateEnemyAI(dt);
    this._updatePyroBlasts(dt);
    this._updateFanOrbs(dt);

    // 6. Viseur diégétique 3D sur la cible verrouillée
    const target = this.getBestTargetInRange();
    if (target) {
      this.reticleGroup.visible = true;
      this.reticleGroup.position.set(target.worldPos.x, target.worldPos.y + 0.12, target.worldPos.z);
      this.reticleGroup.rotation.y += dt * 2.2;
      const s = 1 + bounce * 0.12;
      this.reticleGroup.scale.set(s, 1, s);
    } else {
      this.reticleGroup.visible = false;
    }

    // 7. Synchro discrète des boutons tactiles (Fans & disponibilité)
    this._updateTacticalUI();
  }

  _updateGeysers(dt, beatState) {
    const playerLasers = this.getActiveCount('player', 'laser');
    const enemyLasers = this.getActiveCount('enemy', 'laser');

    for (const g of this.geysers) {
      let playerPower = 0;
      let enemyPower = 0;

      // Héros dans le geyser
      const hDx = this.hero.position.x - g.position.x;
      const hDz = this.hero.position.z - g.position.z;
      if (hDx * hDx + hDz * hDz <= g.radius * g.radius) {
        playerPower += 0.62;
      }

      // Troupes dans le geyser
      for (const t of this.troops) {
        const dx = t.position.x - g.position.x;
        const dz = t.position.z - g.position.z;
        if (dx * dx + dz * dz <= g.radius * g.radius) {
          if (t.owner === 'player') playerPower += 0.24;
          else enemyPower += 0.24;
        }
      }

      const prevOwner = g.owner;
      g.captureProgress += (playerPower - enemyPower) * dt;
      g.captureProgress = Math.max(-1, Math.min(1, g.captureProgress));

      if (g.captureProgress >= 0.95) g.owner = 'player';
      else if (g.captureProgress <= -0.95) g.owner = 'enemy';
      else if (Math.abs(g.captureProgress) < 0.2) g.owner = 'neutral';

      if (g.owner !== prevOwner && g.owner !== 'neutral') {
        this.audio.playGeyserCapture(g.owner === 'player');
        this.hero.spawnShockwave(
          g.position,
          g.owner === 'player' ? 0x00f0ff : 0xff3050,
          4.8,
          0.5
        );
        this.audio.setIntensity(this.getControlledGeyserCount('player'));
      }

      // Couleur diégétique des faisceaux selon la capture
      const targetColor = new THREE.Color(0xb8e6ff);
      if (g.captureProgress > 0) {
        targetColor.lerp(new THREE.Color(0x00f0ff), g.captureProgress);
      } else if (g.captureProgress < 0) {
        targetColor.lerp(new THREE.Color(0xff3050), -g.captureProgress);
      }
      g.baseMat.color.copy(targetColor);
      g.coreMat.color.copy(targetColor);
      g.beamMat.color.copy(targetColor);
      g.haloMat.color.copy(targetColor);

      // Pulsation rythmique des geysers
      const pScale = 1 + beatState.beatPulse * 0.15;
      g.beam.scale.set(pScale, 1, pScale);
      g.beamMat.opacity = 0.16 + Math.abs(g.captureProgress) * 0.22 + beatState.beatPulse * 0.08;
      g.halo.rotation.z += dt * (1.2 + Math.abs(g.captureProgress) * 2.5);
      g.halo.position.y = 1.4 + Math.sin(beatState.exactBeats * Math.PI + g.id) * 0.35;

      // Génération continue de Fans (accélérée par les Projecteurs Lasers de la scène !)
      if (g.owner === 'player') {
        const rate = 6.5 * (1 + playerLasers * 0.28);
        this.playerFans = Math.min(250, this.playerFans + rate * dt);
        g.fanAccum += rate * dt;
        if (g.fanAccum >= 10) {
          g.fanAccum -= 10;
          this._spawnFanOrb(g.position, 'player');
        }
      } else if (g.owner === 'enemy') {
        const rate = 5.5 * (1 + enemyLasers * 0.25);
        this.enemyFans = Math.min(250, this.enemyFans + rate * dt);
        g.fanAccum += rate * dt;
        if (g.fanAccum >= 10) {
          g.fanAccum -= 10;
          this._spawnFanOrb(g.position, 'enemy');
        }
      }
    }

    // Revenu minimal passif pour éviter tout blocage
    this.playerFans = Math.min(250, this.playerFans + 1.8 * dt);
    this.enemyFans = Math.min(250, this.enemyFans + 2.0 * dt);
  }

  _spawnFanOrb(origin, owner) {
    const color = owner === 'player' ? 0x00f0ff : 0xff3050;
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.2, 8, 8),
      new THREE.MeshBasicMaterial({ color })
    );
    mesh.position.set(origin.x, 1.4, origin.z);
    this.battleGroup.add(mesh);

    const dest = new THREE.Vector3(owner === 'player' ? PLAYER_STAGE_X + 3 : ENEMY_STAGE_X - 3, 2.8, 0);
    this.fanOrbs.push({ mesh, start: mesh.position.clone(), dest, progress: 0 });
  }

  _updateFanOrbs(dt) {
    for (let i = this.fanOrbs.length - 1; i >= 0; i--) {
      const o = this.fanOrbs[i];
      o.progress += dt * 1.15;
      if (o.progress >= 1) {
        this.battleGroup.remove(o.mesh);
        o.mesh.geometry.dispose();
        o.mesh.material.dispose();
        this.fanOrbs.splice(i, 1);
      } else {
        o.mesh.position.lerpVectors(o.start, o.dest, o.progress);
        o.mesh.position.y += Math.sin(o.progress * Math.PI) * 3.2;
      }
    }
  }

  _updateStageModules(dt, beatState, moduleList) {
    for (const mod of moduleList) {
      if (mod.destroyed) {
        // Fumée résiduelle légère sur les décombres
        mod.smokeTimer -= dt;
        if (mod.smokeTimer <= 0) {
          mod.smokeTimer = 0.7 + Math.random() * 0.7;
          this.hero.spawnSmoke(mod.worldPos, 0.7, 1.0);
        }
        continue;
      }

      const hpRatio = mod.hp / mod.maxHp;
      const a = mod.visual.animData;

      // 1. Animations scéniques rythmiques
      if (a.cones.length > 0) {
        const pump = 1 + beatState.beatPulse * 0.22;
        a.cones.forEach((c) => c.scale.set(1, pump, 1));
      }
      if (a.laserHead) {
        a.laserHead.rotation.y = Math.sin(beatState.exactBeats * 0.55 + mod.worldPos.z) * 0.52;
        a.laserHead.rotation.z = -0.22 + Math.cos(beatState.exactBeats * 0.35) * 0.08;
      }
      if (a.platters.length > 0) {
        a.platters.forEach((p, idx) => { p.rotation.y += dt * (idx === 0 ? 3.5 : -3.5); });
      }
      if (a.floatObj) {
        a.floatObj.rotation.y = Math.sin(beatState.exactBeats * 0.55) * 0.4;
      }

      // 2. Lecture 100 % DIÉGÉTIQUE de la santé du module (zéro barre de vie !)
      if (mod.hitFlash > 0) {
        mod.hitFlash -= dt;
      }

      const isFlickering = hpRatio < 0.65;
      const isCritical = hpRatio < 0.36;

      for (const em of mod.visual.emissives) {
        if (mod.hitFlash > 0) {
          em.mat.emissive.setHex(0xffffff);
          em.mat.emissiveIntensity = 3.5;
        } else {
          em.mat.emissive.setHex(em.baseHex);
          if (isCritical) {
            // Grésillement intense & extinctions fréquentes
            const sputter = Math.random() > 0.68 ? 0.9 : 0.08;
            em.mat.emissiveIntensity = em.baseIntensity * sputter;
          } else if (isFlickering) {
            // Projecteurs qui grésillent
            const flicker = Math.random() > 0.22 ? 0.72 : 0.15;
            em.mat.emissiveIntensity = em.baseIntensity * flicker;
          } else {
            em.mat.emissiveIntensity = em.baseIntensity * (0.9 + beatState.beatPulse * 0.35);
          }
        }
      }

      if (a.laserBeamMat) {
        a.laserBeamMat.opacity = isCritical
          ? (Math.random() > 0.7 ? 0.14 : 0.0)
          : isFlickering
            ? (Math.random() > 0.25 ? 0.16 : 0.03)
            : 0.18 + beatState.beatPulse * 0.07;
      }

      // Affaissement mécanique progressif avant explosion
      if (hpRatio < 0.65) {
        const dmgFactor = 1 - hpRatio / 0.65;
        mod.visual.group.rotation.z = dmgFactor * 0.26 * (mod.owner === 'player' ? 1 : -1);
        mod.visual.group.position.y = mod.baseY - dmgFactor * 0.22;

        // Étincelles électriques
        mod.sparkTimer -= dt;
        if (mod.sparkTimer <= 0) {
          mod.sparkTimer = isCritical ? 0.18 + Math.random() * 0.22 : 0.55 + Math.random() * 0.6;
          this.hero.spawnSpark(
            new THREE.Vector3(mod.worldPos.x, mod.worldPos.y + 1.1, mod.worldPos.z),
            0xffae00,
            0.35,
            3.5
          );
        }
      }

      // Fumée noire épaisse quand le module est gravement endommagé
      if (isCritical) {
        mod.smokeTimer -= dt;
        if (mod.smokeTimer <= 0) {
          mod.smokeTimer = 0.24 + Math.random() * 0.22;
          this.hero.spawnSmoke(
            new THREE.Vector3(mod.worldPos.x, mod.worldPos.y + 1.3, mod.worldPos.z),
            1.1,
            1.25
          );
        }
      }

      // 3. Capacités automatiques des modules (Ampli & Canon Pyrotechnique)
      mod.actionCooldown -= dt;
      if (mod.actionCooldown <= 0) {
        if (mod.type === 'amp') {
          this._triggerAmpShockwave(mod);
        } else if (mod.type === 'pyro') {
          this._triggerPyroDefense(mod);
        }
      }
    }
  }

  _triggerAmpShockwave(mod) {
    // Repousse les unités adverses s'approchant de la scène
    const range = 7.5;
    let pushed = false;
    const pushDirX = mod.owner === 'player' ? 1 : -1;

    for (const t of this.troops) {
      if (t.owner === mod.owner) continue;
      if (t.position.distanceTo(mod.worldPos) <= range) {
        t.vel.x += pushDirX * 11;
        t.hp -= 12;
        pushed = true;
      }
    }

    if (pushed) {
      mod.actionCooldown = 2.6;
      this.audio.playAmpPulse();
      this.hero.spawnShockwave(
        new THREE.Vector3(mod.worldPos.x + pushDirX * 1.4, 0.35, mod.worldPos.z),
        mod.owner === 'player' ? 0x00f0ff : 0xff3050,
        5.5,
        0.45
      );
    } else {
      mod.actionCooldown = 0.7;
    }
  }

  _triggerPyroDefense(mod) {
    // Défense automatique qui tire une boule de feu sur l'ennemi le plus proche
    const range = 11.5;
    let targetPos = null;
    let targetTroop = null;
    let bestDist = range;

    for (const t of this.troops) {
      if (t.owner === mod.owner) continue;
      const d = t.position.distanceTo(mod.worldPos);
      if (d < bestDist) {
        bestDist = d;
        targetTroop = t;
        targetPos = t.position.clone();
      }
    }

    if (targetPos) {
      mod.actionCooldown = 2.3;
      this.audio.playPyroShot();

      if (mod.visual.animData.turret) {
        const angle = Math.atan2(-(targetPos.z - mod.worldPos.z), targetPos.x - mod.worldPos.x);
        mod.visual.animData.turret.rotation.y = angle - mod.baseRotY;
      }

      const start = new THREE.Vector3(mod.worldPos.x, mod.worldPos.y + 1.4, mod.worldPos.z);
      const orb = new THREE.Mesh(
        new THREE.SphereGeometry(0.32, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xff7700 })
      );
      orb.position.copy(start);
      this.battleGroup.add(orb);

      this.pyroBlasts.push({
        owner: mod.owner,
        mesh: orb,
        start,
        dest: targetPos.setY(0.8),
        targetTroop,
        progress: 0,
      });
    } else {
      mod.actionCooldown = 0.5;
    }
  }

  _updatePyroBlasts(dt) {
    for (let i = this.pyroBlasts.length - 1; i >= 0; i--) {
      const b = this.pyroBlasts[i];
      b.progress += dt * 2.5;
      if (b.progress >= 1) {
        this.battleGroup.remove(b.mesh);
        b.mesh.geometry.dispose();
        b.mesh.material.dispose();
        this.pyroBlasts.splice(i, 1);

        // Explosion enflammée de zone
        this.hero.spawnShockwave(b.dest, 0xff6a00, 3.2, 0.35);
        for (let k = 0; k < 6; k++) {
          this.hero.spawnSpark(b.dest, 0xffae00, 0.4, 5.0);
        }
        for (const t of this.troops) {
          if (t.owner !== b.owner && t.position.distanceTo(b.dest) <= 2.9) {
            t.hp -= 38;
          }
        }
      } else {
        b.mesh.position.lerpVectors(b.start, b.dest, b.progress);
        b.mesh.position.y += Math.sin(b.progress * Math.PI) * 2.0;
      }
    }
  }

  _updateTroops(dt, beatState) {
    for (let i = this.troops.length - 1; i >= 0; i--) {
      const t = this.troops[i];
      if (t.hp <= 0) {
        this.hero.spawnSpark(t.position, t.owner === 'player' ? 0x00f0ff : 0xff3050, 0.4, 4.5);
        this.battleGroup.remove(t.group);
        this.troops.splice(i, 1);
        continue;
      }

      if (t.attackCd > 0) t.attackCd -= dt;

      // Appliquer l'impulsion de recul (Caisson de Basses)
      t.position.addScaledVector(t.vel, dt);
      t.vel.multiplyScalar(Math.max(0, 1 - dt * 6));

      // Déterminer la cible selon le camp et l'ordre (Ralliement / Charge)
      const isPlayer = t.owner === 'player';
      let targetPoint = null;
      let targetTroop = null;
      let targetModule = null;

      // 1. Chercher une troupe ennemie proche à engager
      let nearestTroopDist = isPlayer && this.troopOrder === 'rally' ? 5.2 : 6.8;
      for (const other of this.troops) {
        if (other.owner === t.owner || other.hp <= 0) continue;
        const d = t.position.distanceTo(other.position);
        if (d < nearestTroopDist) {
          nearestTroopDist = d;
          targetTroop = other;
        }
      }

      if (targetTroop && (t.type === 'brawler' || nearestTroopDist < 2.8)) {
        targetPoint = targetTroop.position;
      } else if (isPlayer && this.troopOrder === 'rally') {
        // Ralliement : suivre & escorter le héros danseur
        const offsetAngle = t.phase;
        targetPoint = new THREE.Vector3(
          this.hero.position.x + Math.cos(offsetAngle) * 2.4,
          0,
          this.hero.position.z + Math.sin(offsetAngle) * 2.4
        );
      } else {
        // Charge : Bagarreurs capturent les geysers non possédés, Roadies foncent démolir la scène !
        if (t.type === 'brawler') {
          let bestGeyser = null;
          let bestGDist = Infinity;
          for (const g of this.geysers) {
            if (g.owner !== t.owner) {
              const d = t.position.distanceTo(g.position);
              if (d < bestGDist) {
                bestGDist = d;
                bestGeyser = g;
              }
            }
          }
          if (bestGeyser && bestGDist < 12) {
            targetPoint = bestGeyser.position;
          }
        }

        if (!targetPoint) {
          // Attaquer le module vivant le plus proche de la scène adverse
          const enemyList = isPlayer ? this.enemyModules : this.playerModules;
          let bestModDist = Infinity;
          for (const m of enemyList) {
            if (m.destroyed) continue;
            const d = t.position.distanceTo(m.worldPos);
            if (d < bestModDist) {
              bestModDist = d;
              targetModule = m;
            }
          }
          if (targetModule) {
            targetPoint = targetModule.worldPos;
          }
        }
      }

      // Mouvement ou Attaque
      if (targetPoint) {
        const dx = targetPoint.x - t.position.x;
        const dz = targetPoint.z - t.position.z;
        const dist = Math.hypot(dx, dz);

        if (dist > 0.1) {
          t.group.rotation.y = Math.atan2(-dz, dx);
        }

        if (targetTroop && dist <= t.attackRange) {
          if (t.attackCd <= 0) {
            targetTroop.hp -= t.damage;
            t.attackCd = 0.85;
            this.hero.spawnSpark(
              new THREE.Vector3(targetTroop.position.x, 1.0, targetTroop.position.z),
              0xffffff,
              0.25,
              3.5
            );
          }
        } else if (targetModule && dist <= t.attackRange + 1.55) {
          if (t.attackCd <= 0) {
            this.damageModule(targetModule, t.damage * (t.type === 'roadie' ? 1.45 : 0.75));
            t.attackCd = 1.05;
          }
        } else if (dist > 0.8) {
          t.position.x += (dx / dist) * t.speed * dt;
          t.position.z += (dz / dist) * t.speed * dt;
        }
      }

      // Limites de la fosse pour les troupes
      t.position.x = Math.max(ARENA_BOUNDS.minX - 1.2, Math.min(ARENA_BOUNDS.maxX + 1.2, t.position.x));
      t.position.z = Math.max(ARENA_BOUNDS.minZ, Math.min(ARENA_BOUNDS.maxZ, t.position.z));

      // Rebond de marche au BPM
      t.group.position.y = Math.abs(Math.sin(beatState.exactBeats * Math.PI * 2 + t.phase)) * 0.16;
    }
  }

  _updateEnemyAI(dt) {
    this.enemyAiTimer -= dt;
    if (this.enemyAiTimer > 0) return;

    const enemyTroopCount = this.troops.filter((t) => t.owner === 'enemy').length;
    if (enemyTroopCount >= 7) {
      this.enemyAiTimer = 2.0;
      return;
    }

    if (this.enemyFans >= TROOP_COSTS.roadie && Math.random() < 0.45) {
      this.summonTroop('enemy', 'roadie');
      this.enemyAiTimer = 3.8 + Math.random() * 1.8;
    } else if (this.enemyFans >= TROOP_COSTS.brawler) {
      this.summonTroop('enemy', 'brawler');
      this.enemyAiTimer = 3.0 + Math.random() * 1.6;
    } else {
      this.enemyAiTimer = 1.2;
    }
  }

  _updateTacticalUI() {
    const fanEl = document.getElementById('fan-count');
    if (fanEl) fanEl.textContent = String(Math.floor(this.playerFans));

    const brawlerBtn = document.getElementById('btn-summon-brawler');
    if (brawlerBtn) {
      const ok = this.playerFans >= TROOP_COSTS.brawler;
      brawlerBtn.classList.toggle('disabled', !ok);
      brawlerBtn.classList.toggle('ready', ok);
    }

    const roadieBtn = document.getElementById('btn-summon-roadie');
    if (roadieBtn) {
      const ok = this.playerFans >= TROOP_COSTS.roadie;
      roadieBtn.classList.toggle('disabled', !ok);
      roadieBtn.classList.toggle('ready', ok);
    }

    const pointBtn = document.getElementById('btn-point');
    const cdRing = document.getElementById('point-cd-ring');
    if (pointBtn && cdRing) {
      const prog = this.hero.getCooldownProgress();
      const circum = 276.46;
      cdRing.style.strokeDashoffset = String(circum * (1 - prog));
      const ready = this.hero.canPoint();
      pointBtn.classList.toggle('cooldown', !ready);
      pointBtn.classList.toggle('locked', ready && !!this.lockedTarget);
    }
  }
}
