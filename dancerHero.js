// ============================================================================
// dancerHero.js — Héros Danseur 3D articulé (120 BPM), Jauge de Groove
// diégétique, "Pointé" Destructeur, projectiles & pool de particules 3D
// ============================================================================

import * as THREE from 'three';
import { INSTRUMENT_CATALOG } from './stageBuilder.js';

export class DancerHero {
  constructor(scene, audio) {
    this.scene = scene;
    this.audio = audio;

    this.instrument = 'guitar';
    this.position = new THREE.Vector3(-8.5, 0, 0);
    this.velocity = new THREE.Vector3();
    this.facingAngle = 0; // 0 = regarde vers +X (scène ennemie)
    this.moveSpeed = 7.4;

    // État diégétique Groove & Cooldown (4 temps musicaux)
    this.groove = 0.25; // 0..1
    this.cooldownBeats = 4;
    this.cooldownTimer = 0;
    this.cooldownDuration = 2.0; // Mis à jour dynamiquement = 4 * secPerBeat

    // Animation du Pointé Destructeur
    this.pointPoseTimer = 0;
    this.pointPoseDuration = 0.62;
    this.pointTargetPos = new THREE.Vector3(15, 2.5, 0);

    // Groupes & articulations
    this.root = new THREE.Group();
    this.root.position.copy(this.position);
    this.scene.add(this.root);

    this.fxGroup = new THREE.Group();
    this.scene.add(this.fxGroup);

    // Pools légers pour rester à 60 FPS sur iPhone 16e
    this.particles = [];
    this.debris = [];
    this.beams = [];
    this.shockwaves = [];
    this.projectiles = [];

    this._sharedGeos = {
      spark: new THREE.BoxGeometry(0.14, 0.14, 0.14),
      smoke: new THREE.DodecahedronGeometry(0.35, 0),
      debris: new THREE.BoxGeometry(0.34, 0.24, 0.3),
      orb: new THREE.SphereGeometry(0.28, 10, 10),
      ring: new THREE.RingGeometry(0.5, 0.85, 24),
    };
    this._sharedGeos.ring.rotateX(-Math.PI / 2);

    this._handSparkAccum = 0;
    this._tmpVecA = new THREE.Vector3();
    this._tmpVecB = new THREE.Vector3();

    this._buildRig();
    this._buildDiegeticRings();
  }

  _buildRig() {
    this.characterGroup = new THREE.Group();
    this.root.add(this.characterGroup);

    // Matériaux du héros (légers MeshStandardMaterial)
    this.suitMat = new THREE.MeshStandardMaterial({
      color: 0x1a1c30,
      roughness: 0.55,
      metalness: 0.35,
    });
    this.skinMat = new THREE.MeshStandardMaterial({
      color: 0xe6b89c,
      roughness: 0.65,
    });
    this.accentMat = new THREE.MeshStandardMaterial({
      color: 0x00f0ff,
      emissive: 0x00f0ff,
      emissiveIntensity: 1.8,
      roughness: 0.25,
    });
    this.handGlowMat = new THREE.MeshStandardMaterial({
      color: 0xff2a85,
      emissive: 0xff2a85,
      emissiveIntensity: 1.6,
      roughness: 0.2,
    });

    // Bassin (pivot central)
    this.pelvis = new THREE.Group();
    this.pelvis.position.y = 0.98;
    this.characterGroup.add(this.pelvis);

    const pelvisMesh = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.54), this.suitMat);
    this.pelvis.add(pelvisMesh);

    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.08, 0.57), this.accentMat);
    belt.position.y = 0.06;
    this.pelvis.add(belt);

    // Torse articulé
    this.torso = new THREE.Group();
    this.torso.position.y = 0.14;
    this.pelvis.add(this.torso);

    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.68, 0.62), this.suitMat);
    chest.position.y = 0.34;
    this.torso.add(chest);

    // Bandes néon sur la veste de scène
    const chestStripe = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.44, 0.16), this.accentMat);
    chestStripe.position.set(0.02, 0.36, 0);
    this.torso.add(chestStripe);

    // Épaulières stylisées
    [-0.36, 0.36].forEach((sz) => {
      const pad = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.2), this.accentMat);
      pad.position.set(0, 0.62, sz);
      this.torso.add(pad);
    });

    // Tête + visière rockstar lumineuse + crête / casque selon l'instrument
    this.head = new THREE.Group();
    this.head.position.y = 0.74;
    this.torso.add(this.head);

    const skull = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.38, 0.38), this.skinMat);
    skull.position.y = 0.19;
    this.head.add(skull);

    // Visière néon regardant vers +X
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.11, 0.41), this.accentMat);
    visor.position.set(0.17, 0.22, 0);
    this.head.add(visor);

    // Coiffure / accessoire scénique
    this.headGear = new THREE.Group();
    this.head.add(this.headGear);
    this._rebuildHeadGear('guitar');

    // Bras Gauche (-Z)
    this.leftShoulder = new THREE.Group();
    this.leftShoulder.position.set(0, 0.6, -0.4);
    this.torso.add(this.leftShoulder);

    const lUpper = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.38, 0.18), this.suitMat);
    lUpper.position.y = -0.18;
    this.leftShoulder.add(lUpper);

    this.leftElbow = new THREE.Group();
    this.leftElbow.position.y = -0.36;
    this.leftShoulder.add(this.leftElbow);

    const lFore = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.36, 0.16), this.suitMat);
    lFore.position.y = -0.17;
    this.leftElbow.add(lFore);

    this.leftHand = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), this.handGlowMat);
    this.leftHand.position.y = -0.38;
    this.leftElbow.add(this.leftHand);

    // Bras Droit (+Z) — Le bras du "Pointé" Destructeur !
    this.rightShoulder = new THREE.Group();
    this.rightShoulder.position.set(0, 0.6, 0.4);
    this.torso.add(this.rightShoulder);

    const rUpper = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.38, 0.18), this.suitMat);
    rUpper.position.y = -0.18;
    this.rightShoulder.add(rUpper);

    this.rightElbow = new THREE.Group();
    this.rightElbow.position.y = -0.36;
    this.rightShoulder.add(this.rightElbow);

    const rFore = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.36, 0.16), this.suitMat);
    rFore.position.y = -0.17;
    this.rightElbow.add(rFore);

    // Main + doigt pointeur lumineux
    this.rightHand = new THREE.Group();
    this.rightHand.position.y = -0.38;
    this.rightElbow.add(this.rightHand);

    const rFist = new THREE.Mesh(new THREE.SphereGeometry(0.125, 8, 8), this.handGlowMat);
    this.rightHand.add(rFist);

    const finger = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.045, 0.22, 6), this.accentMat);
    finger.position.y = -0.15;
    this.rightHand.add(finger);

    // Jambe Gauche (-Z)
    this.leftHip = new THREE.Group();
    this.leftHip.position.set(0, -0.06, -0.17);
    this.pelvis.add(this.leftHip);

    const lThigh = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.46, 0.21), this.suitMat);
    lThigh.position.y = -0.23;
    this.leftHip.add(lThigh);

    this.leftKnee = new THREE.Group();
    this.leftKnee.position.y = -0.45;
    this.leftHip.add(this.leftKnee);

    const lShin = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.46, 0.21), this.suitMat);
    lShin.position.y = -0.23;
    this.leftKnee.add(lShin);

    const lSole = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.22), this.accentMat);
    lSole.position.set(0.04, -0.45, 0);
    this.leftKnee.add(lSole);

    // Jambe Droite (+Z)
    this.rightHip = new THREE.Group();
    this.rightHip.position.set(0, -0.06, 0.17);
    this.pelvis.add(this.rightHip);

    const rThigh = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.46, 0.21), this.suitMat);
    rThigh.position.y = -0.23;
    this.rightHip.add(rThigh);

    this.rightKnee = new THREE.Group();
    this.rightKnee.position.y = -0.45;
    this.rightHip.add(this.rightKnee);

    const rShin = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.46, 0.21), this.suitMat);
    rShin.position.y = -0.23;
    this.rightKnee.add(rShin);

    const rSole = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.22), this.accentMat);
    rSole.position.set(0.04, -0.45, 0);
    this.rightKnee.add(rSole);
  }

  _rebuildHeadGear(instrumentId) {
    while (this.headGear.children.length > 0) {
      this.headGear.remove(this.headGear.children[0]);
    }
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x12121f, roughness: 0.5 });

    if (instrumentId === 'guitar') {
      // Crête punk-rock néon
      for (let i = 0; i < 4; i++) {
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.24, 5), i % 2 === 0 ? this.handGlowMat : hairMat);
        spike.position.set(-0.08 + i * 0.07, 0.44, 0);
        spike.rotation.z = -0.2;
        this.headGear.add(spike);
      }
    } else if (instrumentId === 'dj') {
      // Casque DJ lumineux
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.035, 6, 14, Math.PI), this.accentMat);
      band.rotation.y = Math.PI / 2;
      band.position.y = 0.25;
      this.headGear.add(band);
      [-0.22, 0.22].forEach((cz) => {
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 10), this.handGlowMat);
        cup.rotation.x = Math.PI / 2;
        cup.position.set(0, 0.21, cz);
        this.headGear.add(cup);
      });
    } else {
      // Couronne / bandeau Synthwave
      const crown = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.42), hairMat);
      crown.position.y = 0.39;
      this.headGear.add(crown);
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.028, 6, 18), this.handGlowMat);
      halo.rotation.x = Math.PI / 2;
      halo.position.y = 0.46;
      this.headGear.add(halo);
    }
  }

  _buildDiegeticRings() {
    // Halo de Groove au sol sous les pieds du héros
    this.ringGroup = new THREE.Group();
    this.ringGroup.position.y = 0.04;
    this.root.add(this.ringGroup);

    // Ombre de contact douce (zéro coût shadow-map GPU)
    const shadowGeo = new THREE.CircleGeometry(0.65, 16);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    this.ringGroup.add(new THREE.Mesh(shadowGeo, shadowMat));

    // Anneau extérieur Groove
    const grooveGeo = new THREE.RingGeometry(0.95, 1.18, 28);
    grooveGeo.rotateX(-Math.PI / 2);
    this.grooveRingMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.grooveRing = new THREE.Mesh(grooveGeo, this.grooveRingMat);
    this.ringGroup.add(this.grooveRing);

    // 4 segments diégétiques pour les 4 temps musicaux du cooldown Pointé
    this.cooldownSegments = [];
    const segArc = (Math.PI * 2) / 4 - 0.18;
    for (let i = 0; i < 4; i++) {
      const geo = new THREE.RingGeometry(0.66, 0.84, 10, 1, i * (Math.PI / 2) + 0.09, segArc);
      geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshBasicMaterial({
        color: 0xff2a85,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const seg = new THREE.Mesh(geo, mat);
      seg.position.y = 0.01;
      this.ringGroup.add(seg);
      this.cooldownSegments.push({ mesh: seg, mat });
    }
  }

  setInstrument(instrumentId) {
    const cfg = INSTRUMENT_CATALOG[instrumentId] || INSTRUMENT_CATALOG.guitar;
    this.instrument = cfg.id;
    this.accentMat.color.setHex(cfg.secondary);
    this.accentMat.emissive.setHex(cfg.secondary);
    this.handGlowMat.color.setHex(cfg.primary);
    this.handGlowMat.emissive.setHex(cfg.primary);
    this.grooveRingMat.color.setHex(cfg.secondary);
    this._rebuildHeadGear(cfg.id);
  }

  resetForBattle(instrumentId) {
    this.setInstrument(instrumentId);
    this.position.set(-7.5, 0, 0);
    this.velocity.set(0, 0, 0);
    this.facingAngle = 0;
    this.groove = 0.3;
    this.cooldownTimer = 0;
    this.pointPoseTimer = 0;
    this.root.position.copy(this.position);
    this.root.visible = true;
    this.clearEffects();
  }

  setVisible(visible) {
    this.root.visible = visible;
  }

  clearEffects() {
    const clearList = (arr) => {
      for (const item of arr) {
        if (item.mesh) this.fxGroup.remove(item.mesh);
      }
      arr.length = 0;
    };
    clearList(this.particles);
    clearList(this.debris);
    clearList(this.beams);
    clearList(this.shockwaves);
    clearList(this.projectiles);
  }

  canPoint() {
    return this.cooldownTimer <= 0.001;
  }

  getCooldownProgress() {
    if (this.cooldownDuration <= 0 || this.cooldownTimer <= 0) return 1;
    return Math.max(0, Math.min(1, 1 - this.cooldownTimer / this.cooldownDuration));
  }

  /**
   * Mécanique signature : Le "Pointé" Destructeur
   * Interrompt la danse, prend la pose bras tendu, tire l'onde énergétique depuis le doigt,
   * et déclenche un cooldown de 4 temps musicaux (2.0s à 120 BPM).
   */
  triggerPointAttack(targetModule, beatState, ampBonus = 0, onImpact = null) {
    if (!this.canPoint() || !targetModule || targetModule.destroyed) return false;

    this.cooldownDuration = this.cooldownBeats * beatState.secPerBeat;
    this.cooldownTimer = this.cooldownDuration;
    this.pointPoseTimer = this.pointPoseDuration;
    this.pointTargetPos.copy(targetModule.worldPos);
    this.pointTargetPos.y += 1.25;

    // Orientation instantanée vers le module ciblé
    const dx = this.pointTargetPos.x - this.position.x;
    const dz = this.pointTargetPos.z - this.position.z;
    this.facingAngle = Math.atan2(-dz, dx);
    this.characterGroup.rotation.y = this.facingAngle;

    // Appliquer immédiatement la pose de pointé pour lire la position exacte du doigt
    this._applyPointPose(1.0);
    this.root.updateMatrixWorld(true);

    const fingerWorld = new THREE.Vector3(0, -0.25, 0);
    this.rightHand.localToWorld(fingerWorld);

    // Dégâts renforcés par le Groove et les Caissons de Basses (Ampli)
    const damage = Math.round(92 + this.groove * 68 + ampBonus * 18);

    this.audio.playPointShot(this.groove);
    this._spawnPointBeamAndProjectile(fingerWorld, this.pointTargetPos, targetModule, damage, onImpact);
    this.spawnShockwave(fingerWorld, 0x00f0ff, 2.2, 0.3);

    return true;
  }

  _spawnPointBeamAndProjectile(origin, targetPos, targetModule, damage, onImpact) {
    const dir = new THREE.Vector3().subVectors(targetPos, origin);
    const dist = dir.length();

    // Faisceau laser néon instantané depuis le doigt du héros
    const beamGeo = new THREE.CylinderGeometry(0.08 + this.groove * 0.08, 0.16 + this.groove * 0.1, dist, 8);
    beamGeo.translate(0, dist / 2, 0);
    beamGeo.rotateX(Math.PI / 2);

    const beamMat = new THREE.MeshBasicMaterial({
      color: this.groove > 0.6 ? 0x00f0ff : 0xff2a85,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const beamMesh = new THREE.Mesh(beamGeo, beamMat);
    beamMesh.position.copy(origin);
    beamMesh.lookAt(targetPos);
    this.fxGroup.add(beamMesh);
    this.beams.push({ mesh: beamMesh, mat: beamMat, life: 0.34, maxLife: 0.34 });

    // Projectile d'onde sonore voyageant ultra-vite le long du rayon
    const projGroup = new THREE.Group();
    projGroup.position.copy(origin);
    const core = new THREE.Mesh(
      this._sharedGeos.orb,
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.45, 0.08, 6, 14),
      new THREE.MeshBasicMaterial({
        color: 0xff2a85,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
      })
    );
    projGroup.add(core, halo);
    projGroup.lookAt(targetPos);
    this.fxGroup.add(projGroup);

    this.projectiles.push({
      mesh: projGroup,
      origin: origin.clone(),
      targetPos: targetPos.clone(),
      targetModule,
      damage,
      onImpact,
      progress: 0,
      duration: Math.max(0.14, Math.min(0.28, dist / 52)),
    });
  }

  /**
   * Met à jour déplacement, jauge de Groove, danse BPM continue, pose de Pointé et particules.
   */
  update(dt, moveInput, beatState, inGeyser, arenaBounds) {
    // 1. Déplacement dans la fosse
    const inputLen = Math.hypot(moveInput.x, moveInput.z);
    const speedBoost = 1 + this.groove * 0.24;
    const speed = this.moveSpeed * speedBoost;

    if (inputLen > 0.05) {
      const nx = moveInput.x / Math.max(1, inputLen);
      const nz = moveInput.z / Math.max(1, inputLen);
      // Ralentit légèrement pendant la pose héroïque du Pointé
      const poseFactor = this.pointPoseTimer > 0 ? 0.3 : 1.0;
      this.velocity.x = nx * speed * poseFactor;
      this.velocity.z = nz * speed * poseFactor;

      this.position.x += this.velocity.x * dt;
      this.position.z += this.velocity.z * dt;

      if (this.pointPoseTimer <= 0) {
        const targetYaw = Math.atan2(-nz, nx);
        let diff = targetYaw - this.facingAngle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.facingAngle += diff * Math.min(1, dt * 12);
      }
    } else {
      this.velocity.multiplyScalar(Math.max(0, 1 - dt * 12));
    }

    // Limites de la fosse (entre les deux scènes)
    this.position.x = Math.max(arenaBounds.minX, Math.min(arenaBounds.maxX, this.position.x));
    this.position.z = Math.max(arenaBounds.minZ, Math.min(arenaBounds.maxZ, this.position.z));
    this.root.position.copy(this.position);
    this.characterGroup.rotation.y = this.facingAngle;

    // 2. Jauge de Groove : charge dans les zones lumineuses (geysers) & danse active
    if (inGeyser) {
      this.groove = Math.min(1, this.groove + dt * 0.34);
    } else if (inputLen > 0.15) {
      this.groove = Math.min(1, this.groove + dt * 0.04);
    } else {
      this.groove = Math.max(0.15, this.groove - dt * 0.055);
    }

    // 3. Cooldown du Pointé (4 temps musicaux)
    if (this.cooldownTimer > 0) {
      this.cooldownTimer = Math.max(0, this.cooldownTimer - dt);
    }

    // 4. Animation procédurale : Pose Pointé OU Danse continue 120 BPM
    if (this.pointPoseTimer > 0) {
      this.pointPoseTimer = Math.max(0, this.pointPoseTimer - dt);
      const t = this.pointPoseTimer / this.pointPoseDuration;
      this._applyPointPose(Math.min(1, t * 2.5));
    } else {
      const moveRatio = Math.min(1, Math.hypot(this.velocity.x, this.velocity.z) / this.moveSpeed);
      this._applyDanceAnimation(beatState, moveRatio);
    }

    // 5. Feedback diégétique (halo sous les pieds + étincelles & traînées sur les mains)
    this._updateDiegeticVisuals(dt, beatState);

    // 6. Mise à jour des projectiles & effets visuels
    this._updateEffects(dt);
  }

  _applyDanceAnimation(beatState, moveRatio) {
    const beats = beatState.exactBeats;
    const phase = beatState.beatPhase;
    const beatSin = Math.sin(beats * Math.PI * 2);
    const halfSin = Math.sin(beats * Math.PI);
    const bounce = Math.abs(Math.sin(phase * Math.PI));

    // Rebond rythmique constant du bassin
    const grooveAmp = 0.7 + this.groove * 0.55;
    this.pelvis.position.y = 0.94 + bounce * 0.13 * grooveAmp;
    this.pelvis.rotation.z = -moveRatio * 0.12;
    this.pelvis.rotation.y = halfSin * 0.24 * grooveAmp;

    // Chorégraphie haut du corps selon l'Instrument Maître (continue même en marchant !)
    if (this.instrument === 'guitar') {
      // Rock / Metal : headbang puissant + bras en rythme agressif
      this.torso.rotation.z = -0.14 - beatState.beatPulse * 0.16;
      this.torso.rotation.y = halfSin * 0.28;
      this.head.rotation.z = -0.18 - beatState.beatPulse * 0.35;

      this.rightShoulder.rotation.set(0.35, 0, 1.15 + beatSin * 0.55 * grooveAmp);
      this.rightElbow.rotation.set(0, 0, 0.9 + bounce * 0.45);

      this.leftShoulder.rotation.set(-0.4, 0, 0.95 - beatSin * 0.5 * grooveAmp);
      this.leftElbow.rotation.set(0, 0, 1.1 + bounce * 0.4);
    } else if (this.instrument === 'dj') {
      // Électro / Bass : pompes de bras rave + épaules rebondissantes
      this.torso.rotation.z = -0.06 - bounce * 0.12;
      this.torso.rotation.y = beatSin * 0.22;
      this.head.rotation.z = -beatState.beatPulse * 0.22;

      this.rightShoulder.rotation.set(0.25 + halfSin * 0.35, 0, 2.25 + beatSin * 0.45 * grooveAmp);
      this.rightElbow.rotation.set(0, 0, 0.55 + bounce * 0.45);

      this.leftShoulder.rotation.set(-0.25 - halfSin * 0.35, 0, 2.15 - beatSin * 0.45 * grooveAmp);
      this.leftElbow.rotation.set(0, 0, 0.65 + (1 - bounce) * 0.4);
    } else {
      // Synthwave : vagues de bras fluides & groove élégant
      this.torso.rotation.z = Math.sin(beats * Math.PI) * 0.12;
      this.torso.rotation.y = Math.cos(beats * Math.PI) * 0.32;
      this.head.rotation.z = Math.sin(beats * Math.PI * 2) * 0.14;

      this.rightShoulder.rotation.set(0.55 + Math.cos(beats * Math.PI) * 0.4, 0, 1.5 + beatSin * 0.6 * grooveAmp);
      this.rightElbow.rotation.set(0, 0, 0.75 + Math.sin(beats * Math.PI * 2 + 1) * 0.5);

      this.leftShoulder.rotation.set(-0.55 - Math.cos(beats * Math.PI) * 0.4, 0, 1.5 - beatSin * 0.6 * grooveAmp);
      this.leftElbow.rotation.set(0, 0, 0.75 + Math.cos(beats * Math.PI * 2) * 0.5);
    }

    // Jambes : mélange fluide entre foulée de course et rebond dansant
    const stride = Math.sin(beats * Math.PI * 4) * 0.68 * moveRatio;
    const danceKnee = (1 - bounce) * 0.32;

    this.leftHip.rotation.z = stride + danceKnee * 0.45;
    this.leftKnee.rotation.z = -Math.max(0, -stride * 0.9) - danceKnee;

    this.rightHip.rotation.z = -stride + danceKnee * 0.45;
    this.rightKnee.rotation.z = -Math.max(0, stride * 0.9) - danceKnee;
  }

  _applyPointPose(weight) {
    // Pose iconique : buste penché, jambes ancrées, bras droit tendu pointant vers la scène adverse !
    this.pelvis.position.y = 0.9;
    this.pelvis.rotation.set(0, -0.35 * weight, -0.1 * weight);

    this.torso.rotation.set(0, 0.35 * weight, -0.22 * weight);
    this.head.rotation.set(0, 0, 0.16 * weight);

    // Bras droit tendu droit devant (+X local = rotation.z = PI/2)
    this.rightShoulder.rotation.set(0, 0, (Math.PI / 2 + 0.14) * weight);
    this.rightElbow.rotation.set(0, 0, 0.04);

    // Bras gauche contre-balancé stylé en arrière
    this.leftShoulder.rotation.set(-0.45, 0, -0.95 * weight);
    this.leftElbow.rotation.set(0, 0, 0.55);

    // Appui héroïque
    this.leftHip.rotation.z = -0.32 * weight;
    this.leftKnee.rotation.z = -0.18 * weight;
    this.rightHip.rotation.z = 0.38 * weight;
    this.rightKnee.rotation.z = -0.32 * weight;
  }

  _updateDiegeticVisuals(dt, beatState) {
    // Intensité de l'aura sur les mains / bras selon la jauge de Groove
    const glowBoost = 1.2 + this.groove * 2.6 + beatState.beatPulse * 0.8;
    this.handGlowMat.emissiveIntensity = this.pointPoseTimer > 0 ? 4.2 : glowBoost;
    this.accentMat.emissiveIntensity = 1.2 + this.groove * 1.8 + beatState.beatPulse * 0.5;

    // Halo de Groove au sol
    const ringScale = 0.92 + this.groove * 0.48 + beatState.beatPulse * 0.08;
    this.grooveRing.scale.setScalar(ringScale);
    this.grooveRing.rotation.z += dt * (0.9 + this.groove * 2.5);
    this.grooveRingMat.opacity = 0.35 + this.groove * 0.6;

    // 4 segments de cooldown au sol (4 temps musicaux)
    const progress = this.getCooldownProgress(); // 0..1
    const litSegments = Math.floor(progress * 4 + 0.0001);
    for (let i = 0; i < 4; i++) {
      const seg = this.cooldownSegments[i];
      if (progress >= 0.999) {
        seg.mat.color.setHex(0x00f0ff);
        seg.mat.opacity = 0.72 + beatState.beatPulse * 0.25;
      } else if (i < litSegments) {
        seg.mat.color.setHex(0xff2a85);
        seg.mat.opacity = 0.85;
      } else {
        seg.mat.color.setHex(0x4b4b68);
        seg.mat.opacity = 0.22;
      }
    }

    // Étincelles & traînées néon qui jaillissent des mains quand le Groove monte
    const emitRate = 6 + this.groove * 28 + (this.pointPoseTimer > 0 ? 25 : 0);
    this._handSparkAccum += dt * emitRate;
    if (this._handSparkAccum >= 1) {
      const count = Math.min(3, Math.floor(this._handSparkAccum));
      this._handSparkAccum -= count;

      this.leftHand.getWorldPosition(this._tmpVecA);
      this.rightHand.getWorldPosition(this._tmpVecB);

      for (let i = 0; i < count; i++) {
        const origin = i % 2 === 0 ? this._tmpVecB : this._tmpVecA;
        const color = i % 2 === 0 ? this.handGlowMat.color.getHex() : this.accentMat.color.getHex();
        this.spawnSpark(origin, color, 0.3 + this.groove * 0.25, 1.4 + this.groove * 1.4);
      }
    }
  }

  // ---------- Générateurs d'effets 3D (explosions, débris, fumée, étincelles) ----------

  spawnSpark(pos, colorHex, life = 0.4, speed = 2.4) {
    if (this.particles.length > 130) return;
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this._sharedGeos.spark, mat);
    mesh.position.copy(pos);
    mesh.scale.setScalar(0.65 + Math.random() * 0.7);
    this.fxGroup.add(mesh);

    this.particles.push({
      mesh,
      mat,
      vel: new THREE.Vector3(
        (Math.random() - 0.5) * speed,
        0.8 + Math.random() * speed * 0.9,
        (Math.random() - 0.5) * speed
      ),
      gravity: 3.5,
      grow: -0.9,
      life,
      maxLife: life,
    });
  }

  spawnSmoke(pos, scale = 1.0, life = 1.15) {
    if (this.particles.length > 140) return;
    const mat = new THREE.MeshLambertMaterial({
      color: 0x161620,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this._sharedGeos.smoke, mat);
    mesh.position.copy(pos);
    mesh.scale.setScalar(scale * (0.65 + Math.random() * 0.45));
    this.fxGroup.add(mesh);

    this.particles.push({
      mesh,
      mat,
      vel: new THREE.Vector3(
        (Math.random() - 0.5) * 0.9,
        1.4 + Math.random() * 1.4,
        (Math.random() - 0.5) * 0.9
      ),
      gravity: -0.35,
      grow: 1.45,
      life,
      maxLife: life,
    });
  }

  spawnShockwave(pos, colorHex = 0xff2a85, maxScale = 4.5, life = 0.42) {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(this._sharedGeos.ring, mat);
    mesh.position.set(pos.x, Math.max(0.12, pos.y), pos.z);
    mesh.scale.setScalar(0.25);
    this.fxGroup.add(mesh);
    this.shockwaves.push({ mesh, mat, maxScale, life, maxLife: life });
  }

  /**
   * Explosion physique complète d'un module : projection de débris 3D avec gravité,
   * fumée noire, pluie d'étincelles et onde de choc.
   */
  spawnModuleExplosion(pos, big = false) {
    const debrisCount = big ? 16 : 9;
    const sparkCount = big ? 20 : 12;
    const smokeCount = big ? 9 : 5;

    this.spawnShockwave(pos, big ? 0xffae00 : 0xff2a85, big ? 7.5 : 4.8, big ? 0.6 : 0.42);

    for (let i = 0; i < debrisCount; i++) {
      if (this.debris.length > 70) break;
      const mat = new THREE.MeshStandardMaterial({
        color: i % 3 === 0 ? 0xff6a00 : 0x26293a,
        emissive: i % 3 === 0 ? 0xff3b00 : 0x000000,
        emissiveIntensity: i % 3 === 0 ? 1.5 : 0,
        roughness: 0.6,
      });
      const mesh = new THREE.Mesh(this._sharedGeos.debris, mat);
      mesh.position.set(
        pos.x + (Math.random() - 0.5) * 0.9,
        pos.y + 0.5 + Math.random() * 0.9,
        pos.z + (Math.random() - 0.5) * 0.9
      );
      mesh.scale.set(
        0.6 + Math.random() * 1.1,
        0.5 + Math.random() * 0.9,
        0.6 + Math.random() * 1.1
      );
      this.fxGroup.add(mesh);

      const angle = Math.random() * Math.PI * 2;
      const spd = (big ? 5.5 : 3.8) + Math.random() * 5.2;
      this.debris.push({
        mesh,
        vel: new THREE.Vector3(
          Math.cos(angle) * spd,
          4.2 + Math.random() * (big ? 7.5 : 5.0),
          Math.sin(angle) * spd
        ),
        rotVel: new THREE.Vector3(
          (Math.random() - 0.5) * 12,
          (Math.random() - 0.5) * 12,
          (Math.random() - 0.5) * 12
        ),
        life: 1.5 + Math.random() * 0.9,
      });
    }

    for (let i = 0; i < sparkCount; i++) {
      const col = i % 2 === 0 ? 0xffae00 : 0x00f0ff;
      this.spawnSpark(
        new THREE.Vector3(pos.x, pos.y + 0.8, pos.z),
        col,
        0.55 + Math.random() * 0.35,
        big ? 9.5 : 6.8
      );
    }

    for (let i = 0; i < smokeCount; i++) {
      this.spawnSmoke(
        new THREE.Vector3(
          pos.x + (Math.random() - 0.5) * 1.2,
          pos.y + 0.6 + Math.random() * 0.7,
          pos.z + (Math.random() - 0.5) * 1.2
        ),
        big ? 1.8 : 1.25,
        1.2 + Math.random() * 0.5
      );
    }
  }

  _updateEffects(dt) {
    // Projectiles du Pointé
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.progress += dt / p.duration;
      if (p.progress >= 1) {
        this.fxGroup.remove(p.mesh);
        this.projectiles.splice(i, 1);
        if (p.onImpact) {
          p.onImpact(p.targetModule, p.damage);
        }
      } else {
        p.mesh.position.lerpVectors(p.origin, p.targetPos, p.progress);
        p.mesh.rotation.z += dt * 18;
      }
    }

    // Faisceaux laser
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.life -= dt;
      if (b.life <= 0) {
        this.fxGroup.remove(b.mesh);
        b.mesh.geometry.dispose();
        b.mat.dispose();
        this.beams.splice(i, 1);
      } else {
        const ratio = b.life / b.maxLife;
        b.mat.opacity = ratio * 0.92;
        b.mesh.scale.set(ratio, ratio, 1);
      }
    }

    // Ondes de choc
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.fxGroup.remove(s.mesh);
        s.mat.dispose();
        this.shockwaves.splice(i, 1);
      } else {
        const t = 1 - s.life / s.maxLife;
        s.mesh.scale.setScalar(0.3 + t * s.maxScale);
        s.mat.opacity = (1 - t) * 0.85;
      }
    }

    // Particules (étincelles & fumée)
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.fxGroup.remove(p.mesh);
        p.mat.dispose();
        this.particles.splice(i, 1);
      } else {
        p.vel.y -= p.gravity * dt;
        p.mesh.position.addScaledVector(p.vel, dt);
        const ratio = p.life / p.maxLife;
        p.mat.opacity = ratio * 0.85;
        if (p.grow > 0) {
          p.mesh.scale.addScalar(dt * p.grow);
        } else {
          p.mesh.scale.multiplyScalar(Math.max(0.05, 1 + p.grow * dt));
        }
      }
    }

    // Débris physiques avec gravité & rebond au sol
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.life -= dt;
      if (d.life <= 0) {
        this.fxGroup.remove(d.mesh);
        d.mesh.material.dispose();
        this.debris.splice(i, 1);
      } else {
        d.vel.y -= 16.5 * dt;
        d.mesh.position.addScaledVector(d.vel, dt);
        d.mesh.rotation.x += d.rotVel.x * dt;
        d.mesh.rotation.y += d.rotVel.y * dt;
        d.mesh.rotation.z += d.rotVel.z * dt;
        if (d.mesh.position.y < 0.14) {
          d.mesh.position.y = 0.14;
          d.vel.y = Math.abs(d.vel.y) * 0.36;
          d.vel.x *= 0.72;
          d.vel.z *= 0.72;
        }
        if (d.life < 0.4) {
          d.mesh.scale.multiplyScalar(0.92);
        }
      }
    }
  }
}
