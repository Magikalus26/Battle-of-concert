// ============================================================================
// main.js — Boucle principale (requestAnimationFrame), Machine à états
// (BUILDER -> TRANSITION -> BATTLE -> VICTORY / DEFEAT) & Caméra dynamique
// ============================================================================

import * as THREE from 'three';
import { SoundEngine } from './audio.js';
import { ARENA_BOUNDS, BattleArena } from './battleArena.js';
import { Controls } from './controls.js';
import { DancerHero } from './dancerHero.js';
import { ENEMY_STAGE_X, PLAYER_STAGE_X, StageBuilder } from './stageBuilder.js';

class StageBattleGame {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.state = 'BUILDER'; // 'BUILDER' | 'TRANSITION' | 'BATTLE' | 'VICTORY' | 'DEFEAT'
    this.lastFrameMs = performance.now();
    this.lastStageConfig = null;

    // Transition caméra fluide Builder -> Battle
    this.transitionProgress = 0;
    this.transitionDuration = 1.35;
    this.camStartPos = new THREE.Vector3();
    this.camStartLook = new THREE.Vector3();
    this.camCurrentLook = new THREE.Vector3(PLAYER_STAGE_X, 1.4, 0);
    this.resultOrbitAngle = 0;
    this.battleTipHidden = false;

    this._initRendererAndScene();
    this._initModules();
    this._bindGlobalUI();
    this._onResize();

    this._enterBuilderPhase();
    requestAnimationFrame((t) => this._loop(t));
  }

  _initRendererAndScene() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    // Plafonnement GPU strict pour Safari iOS / iPhone 16e
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x070611);
    this.scene.fog = new THREE.FogExp2(0x070611, 0.014);

    this.camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.2, 130);

    // Éclairage concert atmosphérique (léger, sans shadow-maps lourds sur mobile)
    const hemi = new THREE.HemisphereLight(0x88b4ff, 0x160d24, 0.95);
    this.scene.add(hemi);

    const dirLight = new THREE.DirectionalLight(0xffffff, 1.15);
    dirLight.position.set(6, 22, 14);
    this.scene.add(dirLight);

    // Spots colorés sur les deux scènes + halo dynamique du héros
    this.playerStageLight = new THREE.PointLight(0x00f0ff, 26, 26, 1.4);
    this.playerStageLight.position.set(PLAYER_STAGE_X + 2, 8.5, 0);
    this.scene.add(this.playerStageLight);

    this.enemyStageLight = new THREE.PointLight(0xff2a55, 26, 26, 1.4);
    this.enemyStageLight.position.set(ENEMY_STAGE_X - 2, 8.5, 0);
    this.scene.add(this.enemyStageLight);

    this.heroLight = new THREE.PointLight(0xff2a85, 10, 12, 1.5);
    this.heroLight.position.set(-7.5, 3.2, 0);
    this.scene.add(this.heroLight);
  }

  _initModules() {
    this.audio = new SoundEngine();
    this.hero = new DancerHero(this.scene, this.audio);
    this.arena = new BattleArena(this.scene, this.audio, this.hero);

    this.builder = new StageBuilder(this.scene, this.camera, this.audio, (stageConfig) => {
      this._launchConcert(stageConfig);
    });

    this.controls = new Controls(this.canvas, this.camera, {
      onBuilderTap: (x, y, rect) => this.builder.handleTap(x, y, rect),
      onBuilderHover: (x, y, rect) => this.builder.handleHover(x, y, rect),
      getEnemyHitboxes: () => this.arena.enemyHitboxes,
      onTapEnemyModule: (mod) => this._handlePointCommand(mod),
      onPointButton: () => this._handlePointCommand(null),
      onSummon: (type) => this.arena.summonTroop('player', type),
      onToggleOrder: () => this.arena.toggleTroopOrder(),
    });

    // LED rythmique synchronisée au BPM réel
    const beatLed = document.getElementById('beat-led');
    const bpmValue = document.getElementById('bpm-value');
    this.audio.setOnBeat((_beatIdx, bpm) => {
      if (bpmValue) bpmValue.textContent = `${bpm} BPM`;
      if (beatLed) {
        beatLed.classList.add('flash');
        setTimeout(() => beatLed.classList.remove('flash'), 90);
      }
    });
  }

  _bindGlobalUI() {
    const muteBtn = document.getElementById('btn-mute');
    if (muteBtn) {
      muteBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.audio.unlock();
        const isMuted = this.audio.toggleMute();
        muteBtn.classList.toggle('muted', isMuted);
      });
    }

    const rematchBtn = document.getElementById('btn-rematch');
    if (rematchBtn) {
      rematchBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.lastStageConfig) {
          this._launchConcert(this.lastStageConfig);
        }
      });
    }

    const backBuilderBtn = document.getElementById('btn-back-builder');
    if (backBuilderBtn) {
      backBuilderBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this._enterBuilderPhase();
      });
    }

    window.addEventListener('resize', () => this._onResize());
    window.addEventListener('orientationchange', () => setTimeout(() => this._onResize(), 120));
  }

  _onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const aspect = w / Math.max(1, h);

    this.isPortrait = aspect < 0.95;
    this.camera.aspect = aspect;
    this.camera.fov = this.isPortrait ? 56 : 46;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  // ---------- Machine à états : BUILDER -> TRANSITION -> BATTLE -> RESULT ----------

  _enterBuilderPhase() {
    this.state = 'BUILDER';
    this.audio.stopMusic();
    this.controls.setMode('BUILDER');

    this.arena.clearBattleEntities();
    this.hero.setVisible(false);
    this.hero.clearEffects();
    this.builder.setVisible(true);

    document.getElementById('builder-ui')?.classList.remove('hidden');
    document.getElementById('battle-ui')?.classList.add('hidden');
    document.getElementById('result-ui')?.classList.add('hidden');
    document.getElementById('bpm-pill')?.classList.add('hidden');

    const phaseLabel = document.getElementById('phase-label');
    if (phaseLabel) phaseLabel.textContent = 'BACKSTAGE BUILDER';

    const { pos, look } = this._getBuilderCameraPose();
    this.camera.position.copy(pos);
    this.camCurrentLook.copy(look);
    this.camera.lookAt(look);
  }

  _launchConcert(stageConfig) {
    this.lastStageConfig = stageConfig;
    this.state = 'TRANSITION';
    this.transitionProgress = 0;
    this.battleTipHidden = false;

    this.audio.unlock();
    this.audio.startMusic(stageConfig.instrument);
    this.audio.playConcertLaunch();

    this.builder.setVisible(false);
    this.hero.resetForBattle(stageConfig.instrument);
    this.arena.startBattle(stageConfig);

    // Pyrotechnie d'ouverture sur la scène du joueur
    this.hero.spawnShockwave(new THREE.Vector3(PLAYER_STAGE_X + 4, 1.5, 0), 0x00f0ff, 7.0, 0.65);

    this.camStartPos.copy(this.camera.position);
    this.camStartLook.copy(this.camCurrentLook);

    document.getElementById('builder-ui')?.classList.add('hidden');
    document.getElementById('result-ui')?.classList.add('hidden');
    document.getElementById('bpm-pill')?.classList.remove('hidden');

    const phaseLabel = document.getElementById('phase-label');
    if (phaseLabel) phaseLabel.textContent = 'STAGE BATTLE';

    const tip = document.getElementById('battle-tip');
    if (tip) tip.classList.remove('fade-out');
  }

  _enterBattlePhase() {
    this.state = 'BATTLE';
    this.controls.setMode('BATTLE');
    document.getElementById('battle-ui')?.classList.remove('hidden');

    // Masquer l'astuce discrète au bout de quelques secondes pour une vue 100 % pure
    setTimeout(() => {
      if (this.state === 'BATTLE' && !this.battleTipHidden) {
        document.getElementById('battle-tip')?.classList.add('fade-out');
      }
    }, 6500);
  }

  _enterResultPhase(outcome) {
    this.state = outcome === 'victory' ? 'VICTORY' : 'DEFEAT';
    this.controls.setMode('RESULT');
    this.resultOrbitAngle = 0;

    document.getElementById('battle-ui')?.classList.add('hidden');
    document.getElementById('result-ui')?.classList.remove('hidden');

    const badge = document.getElementById('result-badge');
    const title = document.getElementById('result-title');
    const sub = document.getElementById('result-subtitle');

    if (outcome === 'victory') {
      this.audio.playVictory();
      if (badge) {
        badge.textContent = 'RAPPEL ! VICTOIRE';
        badge.classList.remove('defeat');
      }
      if (title) title.textContent = 'SCÈNE ADVERSE PULVÉRISÉE';
      if (sub) sub.textContent = 'Ton groove et ta scène ont embrasé toute la fosse !';
    } else {
      this.audio.playDefeat();
      if (badge) {
        badge.textContent = 'RIDEAU... DÉFAITE';
        badge.classList.add('defeat');
      }
      if (title) title.textContent = 'TA SCÈNE A CÉDÉ';
      if (sub) sub.textContent = 'Renforce tes défenses Pyro et Amplis en coulisses !';
    }
  }

  // ---------- Commande du "Pointé" Destructeur ----------

  _handlePointCommand(tappedModule) {
    if (this.state !== 'BATTLE') return;

    let target = tappedModule;
    if (target) {
      this.arena.selectTargetModule(target);
    } else {
      target = this.arena.getBestTargetInRange();
    }

    if (!target || target.destroyed) {
      // Si aucune cible à portée, verrouiller la plus proche pour guider le joueur
      let nearest = null;
      let bestDist = Infinity;
      for (const m of this.arena.enemyModules) {
        if (m.destroyed) continue;
        const d = this.hero.position.distanceTo(m.worldPos);
        if (d < bestDist) {
          bestDist = d;
          nearest = m;
        }
      }
      if (nearest) {
        this.arena.selectTargetModule(nearest);
        target = nearest;
      } else {
        return;
      }
    }

    // Vérifier portée (avec tolérance généreuse si le joueur a tapé directement le module)
    const maxRange = this.arena.getPlayerPointRange() + (tappedModule ? 4.5 : 1.0);
    const dist = this.hero.position.distanceTo(target.worldPos);
    if (dist > maxRange) {
      // Cible verrouillée mais trop loin : petit retour sonore subtil
      this.audio.playError();
      return;
    }

    const beatState = this.audio.getBeatState();
    const fired = this.hero.triggerPointAttack(
      target,
      beatState,
      this.arena.getPlayerAmpBonus(),
      (hitMod, dmg) => {
        this.arena.damageModule(hitMod, dmg);
      }
    );

    if (fired && !this.battleTipHidden) {
      this.battleTipHidden = true;
      document.getElementById('battle-tip')?.classList.add('fade-out');
    }
  }

  // ---------- Gestion Caméra Dynamique ----------

  _getBuilderCameraPose() {
    if (this.isPortrait) {
      return {
        pos: new THREE.Vector3(PLAYER_STAGE_X + 12.2, 14.5, 13.5),
        look: new THREE.Vector3(PLAYER_STAGE_X - 0.5, 0.8, 1.0),
      };
    }
    return {
      pos: new THREE.Vector3(PLAYER_STAGE_X + 11.5, 10.6, 11.2),
      look: new THREE.Vector3(PLAYER_STAGE_X, 1.3, 0.2),
    };
  }

  _getBattleCameraPose() {
    const hx = this.hero.position.x;
    const hz = this.hero.position.z;

    if (this.isPortrait) {
      return {
        pos: new THREE.Vector3(hx * 0.58 - 1.5, 18.8, hz * 0.42 + 21.5),
        look: new THREE.Vector3(hx * 0.45 + 3.2, 1.0, hz * 0.35),
      };
    }
    return {
      pos: new THREE.Vector3(hx * 0.52 - 1.2, 15.2, hz * 0.38 + 19.2),
      look: new THREE.Vector3(hx * 0.42 + 2.8, 1.2, hz * 0.32),
    };
  }

  _updateCamera(dt) {
    if (this.state === 'BUILDER') {
      const { pos, look } = this._getBuilderCameraPose();
      this.camera.position.lerp(pos, Math.min(1, dt * 6));
      this.camCurrentLook.lerp(look, Math.min(1, dt * 6));
      this.camera.lookAt(this.camCurrentLook);
      return;
    }

    if (this.state === 'TRANSITION') {
      this.transitionProgress = Math.min(1, this.transitionProgress + dt / this.transitionDuration);
      const t = this.transitionProgress;
      // Ease cubic in-out
      const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      const target = this._getBattleCameraPose();

      this.camera.position.lerpVectors(this.camStartPos, target.pos, ease);
      this.camera.position.y += Math.sin(ease * Math.PI) * 3.8; // Arc cinématique au-dessus de la fosse
      this.camCurrentLook.lerpVectors(this.camStartLook, target.look, ease);
      this.camera.lookAt(this.camCurrentLook);

      if (this.transitionProgress >= 1) {
        this._enterBattlePhase();
      }
      return;
    }

    if (this.state === 'BATTLE') {
      const { pos, look } = this._getBattleCameraPose();
      this.camera.position.lerp(pos, Math.min(1, dt * 5.2));
      this.camCurrentLook.lerp(look, Math.min(1, dt * 6.0));

      // Tremblement caméra diégétique lors des explosions de modules
      if (this.arena.cameraShake > 0.01) {
        const s = this.arena.cameraShake * 0.65;
        this.camera.position.x += (Math.random() - 0.5) * s;
        this.camera.position.y += (Math.random() - 0.5) * s;
      }

      this.camera.lookAt(this.camCurrentLook);
      return;
    }

    // Orbite dramatique de victoire / défaite
    this.resultOrbitAngle += dt * 0.42;
    const focusX = this.state === 'VICTORY' ? ENEMY_STAGE_X - 2 : PLAYER_STAGE_X + 2;
    const radius = this.isPortrait ? 19 : 16;
    this.camera.position.set(
      focusX + Math.cos(this.resultOrbitAngle) * radius,
      11.5,
      Math.sin(this.resultOrbitAngle) * radius
    );
    this.camCurrentLook.set(focusX, 1.8, 0);
    this.camera.lookAt(this.camCurrentLook);
  }

  // ---------- Boucle principale (deltaTime plafonné à 0.05s) ----------

  _loop(nowMs) {
    requestAnimationFrame((t) => this._loop(t));

    const dt = Math.min((nowMs - this.lastFrameMs) / 1000, 0.05);
    this.lastFrameMs = nowMs;

    const beatState = this.audio.getBeatState();

    // Pulsation des lumières de scène au BPM
    this.playerStageLight.intensity = 24 + beatState.beatPulse * 14;
    this.enemyStageLight.intensity = 24 + beatState.beatPulse * 14;

    if (this.state === 'BUILDER') {
      this.builder.update(dt, beatState);
      this.arena.update(dt, beatState, false);
    } else if (this.state === 'TRANSITION') {
      this.hero.update(dt, { x: 0, z: 0 }, beatState, false, ARENA_BOUNDS);
      this.arena.update(dt, beatState, false);
    } else if (this.state === 'BATTLE') {
      const moveInput = this.controls.getMoveInput();
      const inGeyser = this.arena.isHeroInGeyser();

      this.hero.update(dt, moveInput, beatState, inGeyser, ARENA_BOUNDS);
      this.arena.update(dt, beatState, true);

      // Halo lumineux dynamique suivant le héros
      this.heroLight.position.set(this.hero.position.x, 3.0, this.hero.position.z);
      this.heroLight.intensity = 8 + this.hero.groove * 16 + beatState.beatPulse * 6;

      if (this.arena.battleResult) {
        this._enterResultPhase(this.arena.battleResult);
      }
    } else {
      // VICTORY / DEFEAT : le héros continue de célébrer en rythme !
      this.hero.update(dt, { x: 0, z: 0 }, beatState, true, ARENA_BOUNDS);
      this.arena.update(dt, beatState, false);
    }

    this._updateCamera(dt);
    this.renderer.render(this.scene, this.camera);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new StageBattleGame();
});
