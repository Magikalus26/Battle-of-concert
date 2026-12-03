// ============================================================================
// controls.js — Contrôles hybrides multi-touch (changedTouches par identifier),
// Joystick virtuel pouce gauche, Raycasting tactile élargi & Clavier Bluetooth
// ============================================================================

import * as THREE from 'three';

export class Controls {
  constructor(canvas, camera, callbacks) {
    this.canvas = canvas;
    this.camera = camera;
    this.callbacks = callbacks;

    this.mode = 'BUILDER'; // 'BUILDER' | 'BATTLE' | 'RESULT'
    this.raycaster = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();

    // Joystick virtuel multi-touch (suivi strict par touch.identifier)
    this.joystickZone = document.getElementById('joystick-zone');
    this.joystickBase = document.getElementById('joystick-base');
    this.joystickKnob = document.getElementById('joystick-knob');
    this.joystickTouchId = null;
    this.joystickMouseDown = false;
    this.joyOrigin = { x: 0, y: 0 };
    this.joyVector = { x: 0, z: 0 };
    this.joyMaxRadius = 46;

    // Suivi multi-touch indépendant pour les taps directs sur le canvas 3D
    this.canvasTouches = new Map(); // identifier -> { startX, startY, time }

    // Clavier Bluetooth (ZQSD / WASD / Flèches + Espace)
    this.keysDown = new Set();

    this._bindTouchAndMouse();
    this._bindActionButtons();
    this._bindKeyboard();
  }

  setMode(mode) {
    this.mode = mode;
    if (mode !== 'BATTLE') {
      this._resetJoystick();
    }
  }

  getMoveInput() {
    let x = this.joyVector.x;
    let z = this.joyVector.z;

    // Clavier Bluetooth AZERTY (ZQSD), QWERTY (WASD) et Flèches directionnelles
    if (this.keysDown.has('KeyD') || this.keysDown.has('key:d') || this.keysDown.has('ArrowRight')) x += 1;
    if (this.keysDown.has('KeyQ') || this.keysDown.has('KeyA') || this.keysDown.has('key:q') || this.keysDown.has('key:a') || this.keysDown.has('ArrowLeft')) x -= 1;
    if (this.keysDown.has('KeyZ') || this.keysDown.has('KeyW') || this.keysDown.has('key:z') || this.keysDown.has('key:w') || this.keysDown.has('ArrowUp')) z -= 1;
    if (this.keysDown.has('KeyS') || this.keysDown.has('key:s') || this.keysDown.has('ArrowDown')) z += 1;

    const len = Math.hypot(x, z);
    if (len > 1) {
      x /= len;
      z /= len;
    }
    return { x, z };
  }

  _resetJoystick() {
    this.joystickTouchId = null;
    this.joystickMouseDown = false;
    this.joyVector.x = 0;
    this.joyVector.z = 0;
    if (this.joystickBase) this.joystickBase.classList.add('hidden');
    if (this.joystickKnob) this.joystickKnob.style.transform = 'translate(-50%, -50%)';
  }

  _updateJoystickFromClient(clientX, clientY) {
    const dx = clientX - this.joyOrigin.x;
    const dy = clientY - this.joyOrigin.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, this.joyMaxRadius);
    const angle = Math.atan2(dy, dx);

    const nx = dist > 2 ? (Math.cos(angle) * clamped) / this.joyMaxRadius : 0;
    const ny = dist > 2 ? (Math.sin(angle) * clamped) / this.joyMaxRadius : 0;

    this.joyVector.x = nx;
    this.joyVector.z = ny;

    if (this.joystickKnob) {
      const ox = Math.cos(angle) * clamped;
      const oy = Math.sin(angle) * clamped;
      this.joystickKnob.style.transform = `translate(calc(-50% + ${ox.toFixed(1)}px), calc(-50% + ${oy.toFixed(1)}px))`;
    }
  }

  _bindTouchAndMouse() {
    // ---------- Joystick virtuel (Touch multi-doigts par identifier) ----------
    if (this.joystickZone) {
      this.joystickZone.addEventListener(
        'touchstart',
        (e) => {
          if (this.mode !== 'BATTLE') return;
          e.preventDefault();
          for (const touch of e.changedTouches) {
            if (this.joystickTouchId === null) {
              this.joystickTouchId = touch.identifier;
              this.joyOrigin.x = touch.clientX;
              this.joyOrigin.y = touch.clientY;
              this.joystickBase.style.left = `${touch.clientX}px`;
              this.joystickBase.style.top = `${touch.clientY}px`;
              this.joystickBase.classList.remove('hidden');
              this._updateJoystickFromClient(touch.clientX, touch.clientY);
              break;
            }
          }
        },
        { passive: false }
      );

      this.joystickZone.addEventListener(
        'touchmove',
        (e) => {
          if (this.joystickTouchId === null) return;
          e.preventDefault();
          for (const touch of e.changedTouches) {
            if (touch.identifier === this.joystickTouchId) {
              this._updateJoystickFromClient(touch.clientX, touch.clientY);
              break;
            }
          }
        },
        { passive: false }
      );

      const endJoyTouch = (e) => {
        if (this.joystickTouchId === null) return;
        for (const touch of e.changedTouches) {
          if (touch.identifier === this.joystickTouchId) {
            this._resetJoystick();
            break;
          }
        }
      };
      this.joystickZone.addEventListener('touchend', endJoyTouch, { passive: false });
      this.joystickZone.addEventListener('touchcancel', endJoyTouch, { passive: false });

      // Support souris sur la zone joystick (test desktop)
      this.joystickZone.addEventListener('mousedown', (e) => {
        if (this.mode !== 'BATTLE') return;
        this.joystickMouseDown = true;
        this.joyOrigin.x = e.clientX;
        this.joyOrigin.y = e.clientY;
        this.joystickBase.style.left = `${e.clientX}px`;
        this.joystickBase.style.top = `${e.clientY}px`;
        this.joystickBase.classList.remove('hidden');
        this._updateJoystickFromClient(e.clientX, e.clientY);
      });
      window.addEventListener('mousemove', (e) => {
        if (this.joystickMouseDown) {
          this._updateJoystickFromClient(e.clientX, e.clientY);
        }
      });
      window.addEventListener('mouseup', () => {
        if (this.joystickMouseDown) this._resetJoystick();
      });
    }

    // ---------- Tap direct sur le canvas 3D (Builder & Ciblage Ennemi) ----------
    this.canvas.addEventListener(
      'touchstart',
      (e) => {
        e.preventDefault();
        for (const touch of e.changedTouches) {
          if (touch.identifier === this.joystickTouchId) continue;
          this.canvasTouches.set(touch.identifier, {
            startX: touch.clientX,
            startY: touch.clientY,
            time: performance.now(),
          });
        }
      },
      { passive: false }
    );

    this.canvas.addEventListener(
      'touchend',
      (e) => {
        e.preventDefault();
        for (const touch of e.changedTouches) {
          const rec = this.canvasTouches.get(touch.identifier);
          if (!rec) continue;
          this.canvasTouches.delete(touch.identifier);

          const moveDist = Math.hypot(touch.clientX - rec.startX, touch.clientY - rec.startY);
          if (moveDist < 28) {
            this._handleCanvasTap(touch.clientX, touch.clientY);
          }
        }
      },
      { passive: false }
    );

    this.canvas.addEventListener(
      'touchcancel',
      (e) => {
        for (const touch of e.changedTouches) {
          this.canvasTouches.delete(touch.identifier);
        }
      },
      { passive: true }
    );

    // Souris (desktop)
    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') return; // Déjà géré par changedTouches multi-touch
      this._handleCanvasTap(e.clientX, e.clientY);
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      if (this.mode === 'BUILDER' && this.callbacks.onBuilderHover) {
        this.callbacks.onBuilderHover(e.clientX, e.clientY, this.canvas.getBoundingClientRect());
      }
    });
  }

  _handleCanvasTap(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();

    if (this.mode === 'BUILDER') {
      if (this.callbacks.onBuilderTap) {
        this.callbacks.onBuilderTap(clientX, clientY, rect);
      }
      return;
    }

    if (this.mode === 'BATTLE' && this.callbacks.getEnemyHitboxes) {
      const hitboxes = this.callbacks.getEnemyHitboxes();
      if (!hitboxes || hitboxes.length === 0) return;

      this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      this.raycaster.setFromCamera(this.ndc, this.camera);

      const hits = this.raycaster.intersectObjects(hitboxes, false);
      if (hits.length > 0 && hits[0].object.userData.enemyModule) {
        if (this.callbacks.onTapEnemyModule) {
          this.callbacks.onTapEnemyModule(hits[0].object.userData.enemyModule);
        }
        return;
      }

      // Tolérance doigt iPhone : si le tap est juste à côté d'un module ennemi,
      // on sélectionne le module le plus proche dans un rayon d'écran de 68px.
      let closestMod = null;
      let closestPx = 68;
      const proj = new THREE.Vector3();

      for (const hb of hitboxes) {
        const mod = hb.userData.enemyModule;
        if (!mod || mod.destroyed) continue;
        proj.copy(hb.position).project(this.camera);
        if (proj.z > 1) continue;
        const sx = (proj.x * 0.5 + 0.5) * rect.width + rect.left;
        const sy = (-proj.y * 0.5 + 0.5) * rect.height + rect.top;
        const pxDist = Math.hypot(sx - clientX, sy - clientY);
        if (pxDist < closestPx) {
          closestPx = pxDist;
          closestMod = mod;
        }
      }

      if (closestMod && this.callbacks.onTapEnemyModule) {
        this.callbacks.onTapEnemyModule(closestMod);
      }
    }
  }

  _bindFastTap(element, handler) {
    if (!element) return;
    let lastTouchTime = 0;
    element.addEventListener(
      'touchstart',
      (e) => {
        e.preventDefault();
        e.stopPropagation();
        lastTouchTime = performance.now();
        handler();
      },
      { passive: false }
    );
    element.addEventListener('click', (e) => {
      e.stopPropagation();
      // Éviter le double déclenchement juste après touchstart sur Safari iOS
      if (performance.now() - lastTouchTime < 450) return;
      handler();
    });
  }

  _bindActionButtons() {
    this._bindFastTap(document.getElementById('btn-point'), () => {
      if (this.mode === 'BATTLE' && this.callbacks.onPointButton) {
        this.callbacks.onPointButton();
      }
    });

    this._bindFastTap(document.getElementById('btn-summon-brawler'), () => {
      if (this.mode === 'BATTLE' && this.callbacks.onSummon) {
        this.callbacks.onSummon('brawler');
      }
    });

    this._bindFastTap(document.getElementById('btn-summon-roadie'), () => {
      if (this.mode === 'BATTLE' && this.callbacks.onSummon) {
        this.callbacks.onSummon('roadie');
      }
    });

    this._bindFastTap(document.getElementById('btn-order'), () => {
      if (this.mode === 'BATTLE' && this.callbacks.onToggleOrder) {
        this.callbacks.onToggleOrder();
      }
    });
  }

  _bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      if (e.code) this.keysDown.add(e.code);
      if (e.key) this.keysDown.add(`key:${e.key.toLowerCase()}`);
      if (this.mode !== 'BATTLE') return;

      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        if (this.callbacks.onPointButton) this.callbacks.onPointButton();
      } else if (e.code === 'Digit1' || e.key === '1') {
        if (this.callbacks.onSummon) this.callbacks.onSummon('brawler');
      } else if (e.code === 'Digit2' || e.key === '2') {
        if (this.callbacks.onSummon) this.callbacks.onSummon('roadie');
      } else if (e.code === 'KeyE' || e.code === 'KeyR' || e.key?.toLowerCase() === 'e' || e.key?.toLowerCase() === 'r') {
        if (this.callbacks.onToggleOrder) this.callbacks.onToggleOrder();
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.code) this.keysDown.delete(e.code);
      if (e.key) this.keysDown.delete(`key:${e.key.toLowerCase()}`);
    });

    window.addEventListener('blur', () => {
      this.keysDown.clear();
      this._resetJoystick();
    });
  }
}
