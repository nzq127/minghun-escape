import * as THREE from 'three';
import { config } from '../config';
import { Input } from './input';
import { startLoop } from './loop';
import { Player } from '../entities/player';
import { buildMansion, type MansionBuild } from '../scene/mansion';
import { Lighting } from '../scene/lighting';
import type { PropCtx } from '../scene/props';
import type { PropRefs } from '../scene/decor';
import { Screens } from '../ui/screens';
import { HUD } from '../ui/hud';
import { CluesPanel } from '../ui/clues';
import { Interact } from '../systems/interact';
import { Inventory } from '../systems/inventory';
import { DaySystem } from '../systems/days';
import { Puzzles } from '../systems/puzzles';
import { ITEM_DEFS, CLUE_TEXTS, CLUE_ENDING, HOTBAR_ITEM_IDS } from '../entities/items';
import { HandCandle } from '../entities/handcandle';
import { HidingMask } from '../entities/hidingmask';
import { Minimap } from '../ui/minimap';
import { SettingsPanel } from '../ui/settings';
import {
  SPAWN, ROOMS, roomAtFloor, roomLabel, ITEM_PLACEMENTS, NICHE_PLACEMENTS,
  HIDE_SPOTS, DOOR_ANCHORS, STAIR_LINKS, FLOOR_Y,
  type FloorId,
} from '../scene/layout';
import { selfCheck, type CheckResult } from '../scene/wallgen';
import { Bride } from '../entities/bride';
import { BrideAI, type BrideState, type BrideWorld } from '../ai/brideAI';
import { NavGraph } from '../ai/waypoints';
import { Perception } from '../ai/perception';
import { Hiding } from '../systems/hiding';
import { Barring } from '../systems/barring';
import { AudioEngine, type SfxKind } from '../audio/engine';
import type { Box } from '../scene/collision';
import type { Session } from '../net/session';
import { RemotePlayerSim, makeLantern } from '../net/remotePlayer';
import {
  PROTOCOL_VERSION, decode, isSnapshot, isIntent, isAction, isEvent,
  type Snapshot, type ActionMsg, type EventMsg, type EventKind, type GameMsg,
  type PlayerSnap, type BarrierSnap,
} from '../net/protocol';
import type { MoveIntent } from '../net/movement';
import type { PlayerTarget } from '../ai/perception';

export type GameState = 'menu' | 'playing' | 'inspect' | 'paused' | 'won' | 'lost';
export type GameMode = 'single' | 'host' | 'client';

export class Game {
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private hidingMask!: HidingMask;
  private input!: Input;
  private player!: Player;
  private screens!: Screens;
  private hud!: HUD;
  private clues!: CluesPanel;
  private lighting!: Lighting;
  private interact!: Interact;
  private inventory = new Inventory();
  private days!: DaySystem;
  private puzzles!: Puzzles;
  private ctx!: PropCtx;
  private checkResult!: CheckResult;
  private handCandle!: HandCandle;
  private candleLit = false;
  private minimap!: Minimap;
  private settings!: SettingsPanel;
  private minimapEnabled = true;
  private discoveredRooms = new Set<string>();
  private discoveredPoints = new Set<string>();
  private mapTimer = 0;
  private lastRoomId = '';
  private boxes!: Box[];
  private bride!: Bride;
  private brideAI!: BrideAI;
  private nav!: NavGraph;
  private perception!: Perception;
  private hiding = new Hiding();
  private barring!: Barring;
  private audio!: AudioEngine;
  private humAudio: THREE.PositionalAudio | null = null;
  private brideState: BrideState = 'patrol';
  private emitTimer = 0;
  private creakTimer = 12;
  private rustleTimer = 9;
  private crackleTimer = 6;
  private shakeTimer = 0;
  private caughtSequence = 0;
  private sleepSequence = 0;
  private hideCooldown = 0;
  private stairSequence = 0;
  private stairTarget: { level: FloorId; x: number; z: number } | null = null;
  private wellCooldown = 0;
  private heartTimer = 0;
  private basinRef!: THREE.Object3D;
  private fireAudio: THREE.PositionalAudio | null = null;
  private ambientAudio: THREE.PositionalAudio | null = null;
  private state: GameState = 'menu';
  private elapsed = 0;
  private clueTexts: string[] = [];
  private itemMeshes = new Map<string, THREE.Object3D>();
  private codeInput: string | null = null;
  private storeDoorOpen = false;
  private storeDoorRef!: { mesh: THREE.Mesh; collider: Box };
  private frags = new Set<string>();
  private readGenealogy = false;
  private guardUntil = 0;
  private propRefs!: PropRefs;
  private latticeTimer = 20;

  // ===== 联机（M2） =====
  private netMode: GameMode;
  private session: Session | null;
  private myId = 'host';
  private remoteSims = new Map<string, RemotePlayerSim>();
  private lanterns = new Map<string, THREE.Group>();
  private latestIntent = new Map<string, { intent: MoveIntent; holdBreath: boolean }>();
  private latestSnapshot: Snapshot | null = null;
  private taken = new Set<string>();
  private veilUntil = new Map<string, number>();
  private inventories = new Map<string, Inventory>();
  private snapTimer = 0;
  private intentTimer = 0;
  private brideTarget = new THREE.Vector3();
  private brideTargetFacing = new THREE.Vector3(0, 0, 1);
  private dayAnnounced = 1;
  private lastUiSig = '';
  private escaped = new Set<string>();
  private firstEscapeAt: number | null = null;
  private victorySettled = false;
  private localEscaped = false;

  constructor(netMode: GameMode = 'single', session: Session | null = null) {
    this.netMode = netMode;
    this.session = session;
    if (netMode === 'client' && session) this.myId = session.getMyClientId();
    else this.myId = 'host';
  }

  init(): void {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    document.getElementById('app')!.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(config.world.background);
    this.scene.fog = new THREE.FogExp2(config.world.fogColor, config.world.fogDensity);

    this.camera = new THREE.PerspectiveCamera(
      config.player.fov,
      window.innerWidth / window.innerHeight,
      0.05,
      150,
    );
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    const mansion: MansionBuild = buildMansion(this.scene);
    this.ctx = mansion.ctx;
    this.propRefs = mansion.refs;
    this.basinRef = mansion.refs.basin;
    this.player = new Player(this.camera, mansion.boxes);
    this.lighting = new Lighting(this.scene, mansion.lightAnchors);
    this.handCandle = new HandCandle(mansion.ctx.m);
    this.camera.add(this.handCandle.group);
    this.handCandle.setHeld(false);
    this.hidingMask = new HidingMask(mansion.ctx.m);
    this.camera.add(this.hidingMask.group);

    this.puzzles = new Puzzles(mansion.ctx, mansion.refs.gate, mansion.refs.cabinetDoor);
    this.puzzles.onCabinetOpen = () => {
      this.interact.unregister(mansion.refs.cabinetDoor.mesh);
      this.spawnNicheItems();
    };
    this.days = new DaySystem(config.days.total);

    this.boxes = mansion.boxes;
    this.nav = new NavGraph();
    this.perception = new Perception();
    this.audio = new AudioEngine();
    this.audio.attach(this.camera, this.scene);
    this.barring = new Barring(mansion.ctx);
    this.bride = new Bride(mansion.ctx.m);
    this.scene.add(this.bride.group);
    this.brideAI = new BrideAI(this.bride, this.nav, this.perception, {
      onCapture: (id) => this.caught(id),
      onFootstep: (pos, vol) => this.audio.playOnce('footstep', pos, 0.85 * vol),
      onState: (s) => {
        this.brideState = s;
        if (s === 'trapped') this.audio.playOnce('rustle', this.brideAI.position, 0.5);
      },
    });

    this.interact = new Interact(this.camera);
    this.interact.register(mansion.refs.ritualTable, 'table', '摆放供品');
    this.interact.register(mansion.refs.basin, 'basin', '焚契');
    this.interact.register(mansion.refs.cabinetDoor.mesh, 'cabinet', '查看 祠堂木柜');
    this.interact.register(mansion.refs.gate.panelL, 'gate', '查看 大门');
    this.interact.register(mansion.refs.gate.panelR, 'gate', '查看 大门');
    this.spawnWorldItems(mansion);

    for (const anchor of DOOR_ANCHORS) {
      if (anchor.id === 'd_gate' || anchor.id === 'd_store_n') continue;
      const w = anchor.width ?? config.doors.width;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, 2.2), mansion.ctx.m.invisible);
      mesh.position.set(anchor.x, 1.1, anchor.z);
      if (anchor.dir === 'z') mesh.rotation.y = Math.PI / 2;
      this.ctx.scene.add(mesh);
      this.interact.register(mesh, `door:${anchor.id}`, '闩门');
    }
    for (const target of mansion.refs.hideTargets) {
      const spot = HIDE_SPOTS.find((s) => s.id === target.spotId);
      if (!spot) continue;
      for (const mesh of target.meshes) {
        this.interact.register(mesh, `hide:${spot.id}`, `躲入${spot.label}`);
      }
    }
    for (const link of STAIR_LINKS) {
      const dnMesh = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.4, 1.6), mansion.ctx.m.invisible);
      dnMesh.position.set(link.ground.x, 1.2, link.ground.z);
      this.ctx.scene.add(dnMesh);
      this.interact.register(
        dnMesh,
        `stair:${link.id}:g`,
        link.other.level === 'cellar' ? '掀开暗门·下地窖' : '扶梯·上阁楼',
      );
      const upMesh = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.4, 1.6), mansion.ctx.m.invisible);
      upMesh.position.set(link.other.x, FLOOR_Y[link.other.level] + 1.2, link.other.z);
      this.ctx.scene.add(upMesh);
      this.interact.register(
        upMesh,
        `stair:${link.id}:o`,
        link.other.level === 'cellar' ? '爬回一层' : '下回厢房',
      );
    }
    const wellMesh = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.0, 1.6), mansion.ctx.m.invisible);
    wellMesh.position.set(-2.6, 0.5, 2.6);
    this.ctx.scene.add(wellMesh);
    this.interact.register(wellMesh, 'well', '掷石入井');

    this.interact.register(mansion.refs.genealogy, 'genealogy', '查看 族谱');
    this.storeDoorRef = mansion.refs.storeDoor;
    this.interact.register(mansion.refs.storeDoor.mesh, 'store_door', '偏门（四位码锁）');
    const thresholdMesh = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.0, 1.0), mansion.ctx.m.invisible);
    thresholdMesh.position.set(0, 0.5, 17.7);
    this.ctx.scene.add(thresholdMesh);
    this.interact.register(thresholdMesh, 'threshold', '撒雄黄于门槛');

    const bedSpot = HIDE_SPOTS.find((s) => s.id === 'bed_a')!;
    const sleepMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 0.35, 0.45),
      mansion.ctx.m.invisible,
    );
    sleepMesh.position.set(bedSpot.x - 0.6, 1.12, bedSpot.z);
    this.ctx.scene.add(sleepMesh);
    this.interact.register(sleepMesh, 'sleep:bed_a', '入睡');
    this.applyDayEnvironment();

    this.input = new Input(this.renderer.domElement);
    this.input.onLockChange = (locked) => {
      if (!locked && this.state === 'playing') this.pause();
    };
    this.input.onEscape = () => {
      if (this.settings.visible) {
        this.settings.hide();
        return;
      }
      if (this.codeInput !== null) {
        this.cancelCode();
        return;
      }
      if (this.state === 'inspect') {
        this.closeInspect();
        return;
      }
      if (this.state === 'paused') this.resume();
    };
    this.input.onDigit = (n) => {
      if (this.codeInput !== null) {
        if (this.codeInput.length < 4) this.codeInput += String(n);
        this.updateCodeHint();
        return;
      }
      this.useSlot(n);
    };
    this.input.onCodeKey = (key) => {
      if (this.codeInput === null) return;
      if (key === 'back') {
        this.codeInput = this.codeInput.slice(0, -1);
        this.updateCodeHint();
      } else {
        this.submitCode();
      }
    };
    this.input.onInteract = () => this.handleInteract();
    this.input.onTab = () => this.toggleClues();
    this.input.onDebugDay = () => this.debugNextDay();
    this.input.onDebugWalls = () => this.debugWalls();
    this.input.onMap = () => this.toggleMinimap();

    const uiRoot = document.getElementById('ui-root')!;
    this.hud = new HUD(uiRoot);
    this.clues = new CluesPanel(uiRoot);
    this.minimap = new Minimap(uiRoot, mansion.walls);
    this.settings = new SettingsPanel(uiRoot, {
      onVolume: (v) => this.audio.setMasterVolume(v),
      onDifficulty: (tier) => {
        config.difficulty.tier = tier;
      },
      onSensitivity: (v) => {
        config.player.mouseSensitivity = 0.0022 * (v / 100);
      },
    });
    this.screens = new Screens(uiRoot, {
      onStart: () => this.start(),
      onResume: () => this.resume(),
      onSettings: () => this.settings.show(),
    });
    this.hud.setStamina(1);
    this.hud.setDay(this.days.day, config.days.total);
    this.refreshCluePanel();

    this.checkResult = selfCheck();
    console.log('【墙体封闭自检】');
    for (const line of this.checkResult.lines) console.log(line);
    console.log(this.checkResult.ok ? '自检结论：全部通过' : '自检结论：存在失败项（F10 可查看）');

    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });

    this.inventories.set(this.myId, this.inventory);
    if (this.netMode !== 'single' && this.session) {
      this.session.setGameHandler((msg, from) => this.onGameMessage(msg, from));
      this.session.onPeerChange = (clientId, open) => this.onPeerChange(clientId, open);
      this.start();
    }

    startLoop((dt) => {
      if (this.state === 'playing') {
        this.elapsed += dt;
        this.lighting.update(this.elapsed);

        if (this.caughtSequence > 0) {
          this.caughtSequence -= dt;
          this.shakeTimer = Math.max(0, this.shakeTimer - dt);
          this.bride.update(dt, this.elapsed, false);
          this.hud.setFade(Math.min(1, (1.4 - this.caughtSequence) / 0.5));
          this.applyShake();
          if (this.caughtSequence <= 0) {
            this.hud.setFade(0);
            this.advanceDay(false);
          }
        } else if (this.sleepSequence > 0) {
          this.sleepSequence -= dt;
          this.hud.setFade(Math.min(1, (1.0 - this.sleepSequence) / 0.45));
          if (this.sleepSequence <= 0) {
            this.hud.setFade(0);
            this.advanceDay(true);
          }
        } else if (this.stairSequence > 0) {
          this.stairSequence -= dt;
          this.hud.setFade(Math.min(1, (0.9 - this.stairSequence) / 0.4));
          if (this.stairSequence <= 0) {
            this.hud.setFade(0);
            const t = this.stairTarget;
            this.stairTarget = null;
            if (t) {
              this.hiding.exit();
              this.hidingMask.hide();
              this.player.clearHidden();
              this.player.floor = t.level;
              this.player.position.set(t.x, 0, t.z);
              this.player.pitch = 0;
              this.interact.clearTarget();
              this.hud.setHeart(null);
              this.hud.setHideHint(null);
            }
          }
        } else {
        if (this.netMode === 'client') this.sendLocalIntent(dt);

        const brideActive = this.days.day >= config.bride.activeFromDay;
        const myVeiled = this.elapsed < (this.veilUntil.get(this.myId) ?? 0);
        if (!this.localEscaped) {
          this.player.update(
            dt,
            this.input,
            myVeiled ? { speedFactor: config.items.veilSpeedFactor, noRun: true } : undefined,
          );
        }

        if (this.netMode === 'host') this.stepRemoteSims(dt);
        if (this.netMode === 'client') this.renderClientWorld(dt);

        if (this.netMode !== 'client') this.puzzles.update(this.elapsed);
        this.hud.setStamina(this.player.stamina / config.player.staminaMax);
        const room = roomAtFloor(this.player.position.x, this.player.position.z, this.player.floor);
        this.hud.setZone(room ? roomLabel(room) : '深宅');
        if (room && room.id !== this.lastRoomId) {
          this.lastRoomId = room.id;
          this.discoveredRooms.add(room.id);
        }
        this.handCandle.update(this.elapsed, this.player.running, this.days.day);
        this.updateHotbar();

        const hidden = this.hiding.active !== null;
        if (hidden) {
          const spot = this.hiding.active!;
          this.player.position.set(spot.x, 0, spot.z);
          const holdBreath = this.input.keys.has('Space');
          const bridePos = this.netMode === 'client' ? this.brideTarget : this.brideAI.position;
          const discovered = this.hiding.update(dt, bridePos, this.brideState, holdBreath);
          this.hud.setHeart(this.hiding.meter);
          this.hud.setHideHint('躲藏中 · [Space] 屏息 · [E] 离开躲藏处');
          this.hud.setPrompt('[E] 离开躲藏处');
          if (this.hiding.meter > 0.15) {
            this.heartTimer -= dt;
            if (this.heartTimer <= 0) {
              this.heartTimer = THREE.MathUtils.lerp(
                config.audio.heartbeatMin,
                config.audio.heartbeatMax,
                this.hiding.meter,
              );
              this.audio.playOnce(
                'heartbeat',
                this.player.position,
                0.5 + this.hiding.meter * 0.5,
              );
            }
          } else {
            this.heartTimer = 0;
          }
          if (discovered && this.netMode !== 'client') this.caught(this.myId);
        } else {
          this.hud.setHeart(null);
          this.hud.setHideHint(null);
          this.heartTimer = 0;
          if (this.netMode !== 'client' && this.player.moving) {
            const mode = this.player.running ? 'run' : this.player.crouching ? 'crouch' : 'walk';
            this.emitTimer += dt;
            if (this.emitTimer >= config.bride.emitInterval[mode]) {
              this.emitTimer = 0;
              this.perception.emit(
                this.player.position.x,
                this.player.position.z,
                config.bride.hearing[mode],
                mode,
                this.elapsed,
                this.player.floor,
              );
            }
          } else {
            this.emitTimer = 0;
          }
          const hit = this.interact.update();
          this.hud.setPrompt(hit ? `[E] ${hit.prompt}` : null);
        }

        if (this.netMode !== 'client') {
          const broken = this.barring.update(dt, this.brideAI.position);
          if (broken) {
            const anchor = DOOR_ANCHORS.find((a) => a.id === broken);
            if (anchor) {
              this.audio.playOnce('creak', new THREE.Vector3(anchor.x, 1, anchor.z), 1);
              this.hud.toast('门闩被撞开了！', config.items.toastMs);
              this.sendEvent({ evt: 'sfx', sfx: 'creak', x: anchor.x, z: anchor.z });
            }
          }

          this.bride.group.visible = brideActive;
          if (brideActive) {
            const players: PlayerTarget[] = [
              { id: this.myId, pos: this.player.position, hidden, veiled: myVeiled, level: this.player.floor },
            ];
            if (this.netMode === 'host') {
              for (const [id, sim] of this.remoteSims) {
                players.push({ id, pos: sim.position, hidden: sim.hidden, veiled: sim.veiled, level: 'ground' });
              }
            }
            if (this.puzzles.state.contractBurned && this.guardUntil === 0) {
              this.guardUntil = this.elapsed + config.bride.guardWindowSec;
            }
            const world: BrideWorld = {
              players,
              boxes: this.boxes,
              blockedDoors: this.puzzles.blockedDoorIds(),
              trapDoors: this.puzzles.trapDoorList(this.elapsed),
              barredDoors: this.barring.list(),
              bannerPoint: this.puzzles.bannerPoint,
              guardPoint:
                this.guardUntil > 0
                  ? { x: 0, z: 20, until: this.guardUntil }
                  : null,
              now: this.elapsed,
              day: this.days.day,
            };
            this.brideAI.update(dt, world);
            this.bride.group.position.set(this.brideAI.position.x, this.brideAI.position.y, this.brideAI.position.z);
            this.bride.group.rotation.y = Math.atan2(this.brideAI.facing.x, this.brideAI.facing.z);
            this.bride.update(dt, this.elapsed, this.brideAI.moving);
            if (this.humAudio) this.humAudio.setVolume(config.bride.hum[this.brideState]);
          } else if (this.humAudio) {
            this.humAudio.setVolume(0);
          }

          if (this.netMode === 'host') {
            this.snapTimer += dt;
            if (this.snapTimer >= 1 / config.net.game.snapshotRateHz) {
              this.snapTimer = 0;
              this.broadcastSnapshot();
            }
          }
        } else {
          this.bride.group.visible = brideActive;
          this.bride.group.position.lerp(
            this.brideTarget,
            Math.min(1, dt * config.net.game.brideLerp),
          );
          this.bride.group.position.y = 0;
          this.bride.group.rotation.y = Math.atan2(this.brideTargetFacing.x, this.brideTargetFacing.z);
          this.bride.update(dt, this.elapsed, true);
          if (this.humAudio) {
            this.humAudio.setVolume(brideActive ? config.bride.hum[this.brideState] : 0);
          }
        }

        let threat = 0;
        if (brideActive) {
          const bridePosForThreat =
            this.netMode === 'client' ? this.brideTarget : this.brideAI.position;
          const dist = bridePosForThreat.distanceTo(this.player.position);
          threat = THREE.MathUtils.clamp(1 - dist / config.audio.threatRange, 0, 1);
          if (this.brideState === 'chase') threat = Math.max(threat, 0.65);
          if (hidden) threat *= 0.7;
        }
        this.handCandle.setThreat(threat);
        this.hud.setThreat(threat);

        this.hideCooldown = Math.max(0, this.hideCooldown - dt);
        this.wellCooldown = Math.max(0, this.wellCooldown - dt);
        this.creakTimer -= dt;
        if (this.creakTimer <= 0) {
          this.creakTimer =
            config.audio.creakMin + Math.random() * (config.audio.creakMax - config.audio.creakMin);
          const anchor = DOOR_ANCHORS[Math.floor(Math.random() * DOOR_ANCHORS.length)];
          this.audio.playOnce('creak', new THREE.Vector3(anchor.x, 1.2, anchor.z), 0.4);
        }
        this.rustleTimer -= dt;
        if (this.rustleTimer <= 0) {
          this.rustleTimer =
            config.audio.rustleMin + Math.random() * (config.audio.rustleMax - config.audio.rustleMin);
          const anchor = DOOR_ANCHORS[Math.floor(Math.random() * DOOR_ANCHORS.length)];
          this.audio.playOnce('rustle', new THREE.Vector3(anchor.x, 1.0, anchor.z), 0.35);
        }
        this.updateDynamicProps(dt);
        this.crackleTimer -= dt;
        if (this.crackleTimer <= 0) {
          this.crackleTimer =
            config.audio.crackleMin + Math.random() * (config.audio.crackleMax - config.audio.crackleMin);
          const p = this.player.position;
          this.audio.playOnce(
            'fire',
            new THREE.Vector3(p.x + (Math.random() - 0.5) * 0.4, 0.4, p.z + (Math.random() - 0.5) * 0.4),
            0.16,
          );
        }

        this.mapTimer += dt;
        if (this.mapTimer >= 1 / config.minimap.throttleHz) {
          this.mapTimer = 0;
          if (this.minimap.isVisible) {
            this.minimap.draw(
              this.player.position.x,
              this.player.position.z,
              this.player.yaw,
              this.discoveredRooms,
              this.discoveredPoints,
              this.player.floor,
            );
          }
          if (this.clues.visible) this.updateSketch();
        }
        this.checkVictory();
        }
      }
      this.renderer.render(this.scene, this.camera);
    });
  }

  private spawnWorldItems(mansion: MansionBuild): void {
    const byId = new Map(ITEM_DEFS.map((d) => [d.id, d]));
    for (const spot of ITEM_PLACEMENTS) {
      const def = byId.get(spot.itemId);
      if (!def || this.taken.has(spot.itemId)) continue;
      const holder = new THREE.Group();
      holder.position.set(spot.x, spot.y, spot.z);
      holder.rotation.y = spot.rotY ?? 0;
      holder.add(def.build(mansion.ctx.m));
      const proxy = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 6), mansion.ctx.m.invisible);
      proxy.position.y = 0.25;
      holder.add(proxy);
      this.ctx.scene.add(holder);
      this.interact.register(holder, `item:${def.id}`, `拾取 ${def.name}`);
      this.itemMeshes.set(def.id, holder);
    }
  }

  private spawnNicheItems(): void {
    const byId = new Map(ITEM_DEFS.map((d) => [d.id, d]));
    for (const spot of NICHE_PLACEMENTS) {
      const def = byId.get(spot.itemId);
      if (!def || this.taken.has(spot.itemId)) continue;
      const holder = new THREE.Group();
      holder.position.set(spot.x, spot.y, spot.z);
      holder.add(def.build(this.ctx.m));
      const proxy = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 6), this.ctx.m.invisible);
      proxy.position.y = 0.25;
      holder.add(proxy);
      this.ctx.scene.add(holder);
      this.interact.register(holder, `item:${def.id}`, `拾取 ${def.name}`);
      this.itemMeshes.set(def.id, holder);
    }
  }

  private handleInteract(): void {
    if (this.state !== 'playing') return;
    if (this.netMode === 'client') {
      if (this.hiding.active) {
        this.session?.sendGame({ v: PROTOCOL_VERSION, t: 'act', act: 'unhide' });
        this.hiding.exit();
        this.hidingMask.hide();
        this.player.clearHidden();
        this.hud.setHeart(null);
        this.hud.setHideHint(null);
        return;
      }
      const hit = this.interact.target;
      if (!hit) return;
      this.session?.sendGame({ v: PROTOCOL_VERSION, t: 'act', act: 'interact', target: hit.id });
      return;
    }
    if (this.hiding.active) {
      const spot = this.hiding.active;
      this.hiding.exit();
      this.hidingMask.hide();
      this.player.clearHidden();
      const room = ROOMS.find((r) => r.id === spot.roomId);
      if (room) {
        const dx = (room.x1 + room.x2) / 2 - spot.x;
        const dz = (room.z1 + room.z2) / 2 - spot.z;
        const len = Math.hypot(dx, dz) || 1;
        const nx = THREE.MathUtils.clamp(spot.x + (dx / len) * 1.1, room.x1 + 0.45, room.x2 - 0.45);
        const nz = THREE.MathUtils.clamp(spot.z + (dz / len) * 1.1, room.z1 + 0.45, room.z2 - 0.45);
        this.player.position.set(nx, 0, nz);
      }
      this.interact.clearTarget();
      this.hideCooldown = 1.0;
      this.hud.setHeart(null);
      this.hud.setHideHint(null);
      this.hud.setPrompt(null);
      this.hud.toast('你离开了躲藏处。', config.items.toastMs);
      return;
    }
    const hit = this.interact.target;
    if (this.codeInput !== null) {
      if (hit && hit.id === 'store_door') this.cancelCode();
      return;
    }
    if (!hit) return;
    if (hit.id.startsWith('item:')) {
      this.pickupItem(hit.id.slice(5));
      return;
    }
    if (hit.id.startsWith('hide:')) {
      if (this.hideCooldown > 0) return;
      const spot = HIDE_SPOTS.find((s) => `hide:${s.id}` === hit.id);
      if (!spot) return;
      if (spot.requireCrouch && !this.player.crouching) {
        this.hud.toast('需要蹲伏才能钻入。', config.items.toastMs);
        return;
      }
      this.hiding.enter(spot);
      this.hidingMask.show(spot.id);
      this.player.yaw = spot.facing;
      this.player.pitch = 0;
      this.player.floor = spot.level ?? 'ground';
      this.player.setHidden(spot.eyeHeight);
      this.hud.toast(`你躲进了${spot.label}。按住 Space 屏息。`, config.items.toastMs);
      return;
    }
    if (hit.id.startsWith('sleep:')) {
      if (this.days.day > config.days.lastSleepableDay) {
        this.hud.toast('今天是第七天——那东西守在门外，你不敢入睡。', config.items.toastMs);
        return;
      }
      if (this.sleepSequence > 0 || this.caughtSequence > 0) return;
      this.sleepSequence = 1.0;
      this.hud.setPrompt(null);
      this.hud.setHeart(null);
      this.hud.setHideHint(null);
      return;
    }
    if (hit.id === 'genealogy') {
      if (!this.readGenealogy) {
        this.readGenealogy = true;
        this.clueTexts.push(CLUE_TEXTS.genealogy);
      }
      this.hud.toast(CLUE_TEXTS.genealogy, config.items.toastMs);
      this.refreshCluePanel();
      return;
    }
    if (hit.id === 'store_door') {
      if (this.storeDoorOpen) {
        this.hud.toast('偏门已开。', config.items.toastMs);
        return;
      }
      this.codeInput = '';
      this.updateCodeHint();
      this.hud.setPrompt(null);
      return;
    }
    if (hit.id === 'threshold') {
      const before = this.puzzles.state.thresholdPurified;
      const msg = this.puzzles.sprinkleRealgar((id) => this.inventory.has(id));
      if (!before && this.puzzles.state.thresholdPurified) this.consumeItem('realgar');
      this.hud.toast(msg, config.items.toastMs);
      this.refreshCluePanel();
      return;
    }
    if (hit.id.startsWith('stair:')) {
      const parts = hit.id.split(':');
      const link = STAIR_LINKS.find((l) => l.id === parts[1]);
      if (!link) return;
      if (this.stairSequence > 0 || this.sleepSequence > 0 || this.caughtSequence > 0) return;
      if (parts[2] === 'g') {
        if (link.other.level === 'cellar' && !this.taken.has('diary')) {
          this.hud.toast('西壁纸幔后似乎有空腔，但你还不敢撬开——日记的页脚应该写着什么。先去厢房甲拾取丫鬟日记。', config.items.toastMs);
          return;
        }
        this.stairTarget = { level: link.other.level, x: link.other.x, z: link.other.z };
      } else {
        this.stairTarget = { level: 'ground', x: link.ground.x, z: link.ground.z };
      }
      this.stairSequence = 0.9;
      this.hud.setPrompt(null);
      return;
    }
    if (hit.id === 'well') {
      if (this.wellCooldown > 0) return;
      this.wellCooldown = 6;
      this.audio.playOnce('bell', new THREE.Vector3(-2.6, 0.4, 2.6), 0.8);
      this.perception.emit(-2.6, 2.6, config.bride.hearing.bell, 'bell', this.elapsed, this.player.floor);
      this.hud.toast('你把石子掷入古井。回声从井口荡开——那东西会朝井边望去。', config.items.toastMs);
      return;
    }
    if (hit.id.startsWith('door:')) {
      const anchor = DOOR_ANCHORS.find((a) => `door:${a.id}` === hit.id);
      if (!anchor) return;
      if (this.barring.canBar(anchor)) {
        this.barring.bar(anchor);
        this.hud.toast('门闩闩上了，新娘需数秒破门。', config.items.toastMs);
      } else {
        this.hud.toast('这扇门今天已经闩过了。', config.items.toastMs);
      }
      return;
    }
    const pointMap: Record<string, string> = {
      table: 'p_table',
      basin: 'p_basin',
      cabinet: 'p_cabinet',
      gate: 'p_gate',
    };
    const pid = pointMap[hit.id];
    if (pid) this.discoveredPoints.add(pid);
    const msg = this.puzzles.interact(hit.id, (id) => this.inventory.has(id));
    if (msg) this.hud.toast(msg, config.items.toastMs);
    this.refreshCluePanel();
  }

  private pickupItem(id: string): void {
    const def = ITEM_DEFS.find((d) => d.id === id);
    if (!def) return;
    if (id === 'yin_contract' && !this.puzzles.state.thresholdPurified) {
      this.hud.toast('柜中阴婚契被一股焦灼之气逼住，手触不到。先去撒雄黄于祠堂门槛。', config.items.toastMs);
      return;
    }
    const mesh = this.itemMeshes.get(id);
    if (mesh) {
      this.interact.unregister(mesh);
      this.ctx.scene.remove(mesh);
      this.itemMeshes.delete(id);
    }
    if (def.kind === 'clue') {
      this.clueTexts.push(CLUE_TEXTS[id] ?? def.desc);
      if (id.startsWith('frag_')) this.frags.add(id);
      this.hud.toast(
        id.startsWith('frag_')
          ? `获得线索：${def.name}（残页 ${this.frags.size}/4）`
          : `获得线索：${def.name}`,
        config.items.toastMs,
      );
    } else {
      this.inventory.add(def.id, def.name, def.usable);
      if (def.id === 'candle') {
        this.handCandle.setHeld(true);
        this.handCandle.setLit(false);
        this.hud.toast('获得油烛——按 [1] 点亮或熄灭。', config.items.toastMs);
      } else {
        this.hud.toast(`获得：${def.name}`, config.items.toastMs);
      }
    }
    this.refreshCluePanel();
  }

  private updateHotbar(): void {
    const states = HOTBAR_ITEM_IDS.map((id) => {
      const def = ITEM_DEFS.find((d) => d.id === id);
      const owned = this.inventory.has(id);
      return {
        name: def?.name ?? id,
        owned,
        lit: id === 'candle' ? owned && this.candleLit : undefined,
      };
    });
    this.hud.setHotbar(states);
  }

  private useSlot(n: number): void {
    if (this.state !== 'playing' && this.state !== 'inspect') return;
    const id = HOTBAR_ITEM_IDS[n - 1];
    if (!id) return;
    if (!this.inventory.has(id)) return;
    if (id === 'candle') {
      this.candleLit = !this.candleLit;
      this.handCandle.setLit(this.candleLit);
      this.hud.toast(this.candleLit ? '你点亮了油烛。' : '你熄了油烛。', config.items.toastMs);
      this.updateHotbar();
      return;
    }
    if (this.netMode === 'client') {
      if (id === 'red_veil') {
        this.veilUntil.set(this.myId, this.elapsed + config.items.veilDuration);
      }
      this.session?.sendGame({
        v: PROTOCOL_VERSION,
        t: 'act',
        act: 'use',
        item: id,
        x: this.player.position.x,
        z: this.player.position.z,
      });
      return;
    }
    if (id === 'red_veil') {
      this.veilUntil.set(this.myId, this.elapsed + config.items.veilDuration);
      this.hud.toast('你披上红盖头。步履迟缓——此刻无法奔跑。', config.items.toastMs);
      this.inventory.remove(id);
      this.refreshCluePanel();
      return;
    }
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    const msg = this.puzzles.useItem(id, this.player.position.x, this.player.position.z, this.elapsed);
    if (msg === null) return;
    if (id === 'copper_bell') {
      const d = config.items.bellThrowDistance;
      const lx = this.player.position.x + dir.x * d;
      const lz = this.player.position.z + dir.z * d;
      this.audio.playOnce('bell', new THREE.Vector3(lx, 0.3, lz), 1);
      this.perception.emit(lx, lz, config.bride.hearing.bell, 'bell', this.elapsed, this.player.floor);
    } else if (id === 'soul_banner' || id === 'cinnabar_talisman' || id === 'ink_line') {
      this.perception.emit(
        this.player.position.x,
        this.player.position.z,
        config.bride.hearing.drop,
        'drop',
        this.elapsed,
        this.player.floor,
      );
    }
    this.hud.toast(msg, config.items.toastMs);
    this.inventory.remove(id);
    this.refreshCluePanel();
  }

  private toggleClues(): void {
    if (this.state === 'playing') {
      this.refreshCluePanel();
      this.updateSketch();
      this.clues.show();
      this.hud.setPrompt(null);
      this.hud.setCrosshair(false);
      this.input.clearMouse();
      this.state = 'inspect';
      return;
    }
    if (this.state === 'inspect') this.closeInspect();
  }

  private closeInspect(): void {
    if (this.state !== 'inspect') return;
    this.state = 'playing';
    this.clues.hide();
    this.hud.setCrosshair(true);
    this.input.clearMouse();
  }

  private updateSketch(): void {
    this.clues.setSketch(
      this.player.position.x,
      this.player.position.z,
      this.player.yaw,
      this.discoveredRooms,
      this.discoveredPoints,
      this.player.floor,
    );
  }

  private refreshCluePanel(): void {
    this.clues.setGoal(this.puzzles.goal);
    this.clues.setClues(this.clueTexts);
    this.clues.setFragments(this.frags.size, 4, this.frags.size === 4 ? CLUE_ENDING : null);
  }

  private updateCodeHint(): void {
    if (this.codeInput === null) return;
    const shown = this.codeInput.padEnd(4, '＿');
    this.hud.setCodeHint(`偏门码锁：${shown}（数字键输入 · Enter 确认 · Backspace 删 · Esc 取消）`);
  }

  private cancelCode(): void {
    this.codeInput = null;
    this.hud.setCodeHint(null);
    this.hud.toast('你放弃了码锁。', config.items.toastMs);
  }

  private submitCode(): void {
    if (this.codeInput === null) return;
    if (this.codeInput === config.puzzle.code) {
      this.storeDoorOpen = true;
      this.codeInput = null;
      this.hud.setCodeHint(null);
      this.storeDoorRef.mesh.visible = false;
      const idx = this.boxes.indexOf(this.storeDoorRef.collider);
      if (idx >= 0) this.boxes.splice(idx, 1);
      this.interact.unregister(this.storeDoorRef.mesh);
      this.hud.toast('码锁咔哒开了。偏门闪开。', config.items.toastMs);
    } else {
      this.hud.toast('锁舌纹丝不动。再按 E 对准偏门重输，或按 Esc 放弃。', config.items.toastMs);
      this.codeInput = null;
      this.hud.setCodeHint(null);
    }
  }

  private updateDynamicProps(dt: number): void {
    const view = new THREE.Vector3();
    this.camera.getWorldDirection(view);
    for (const g of this.propRefs.effigies) {
      const head = g.userData.head as THREE.Group | undefined;
      if (!head) continue;
      const dx = this.player.position.x - g.position.x;
      const dz = this.player.position.z - g.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 9) {
        head.rotation.y += (0 - head.rotation.y) * Math.min(1, dt * 1.5);
        continue;
      }
      const dir = new THREE.Vector3(dx, 0, dz).normalize();
      const looking = view.dot(dir) > 0.25;
      if (looking) {
        head.rotation.y += (0 - head.rotation.y) * Math.min(1, dt * 2.5);
      } else {
        const desired = Math.atan2(dir.x, dir.z) - g.rotation.y;
        head.rotation.y += (desired - head.rotation.y) * Math.min(1, dt * 0.5);
      }
    }
    this.latticeTimer -= dt;
    if (this.latticeTimer <= 0) {
      this.latticeTimer = 16 + Math.random() * 18;
      const panel = this.propRefs.lattices[Math.floor(Math.random() * this.propRefs.lattices.length)];
      panel.userData.openTarget = (panel.userData.openTarget as number) > 0 ? 0 : 0.55;
      this.audio.playOnce('creak', panel.position.clone(), 0.45);
    }
    for (const panel of this.propRefs.lattices) {
      const target = (panel.userData.baseRot as number) + (panel.userData.openTarget as number);
      panel.rotation.y += (target - panel.rotation.y) * Math.min(1, dt * 1.1);
    }
  }

  private consumeItem(id: string): void {
    const mesh = this.itemMeshes.get(id);
    if (mesh) {
      this.interact.unregister(mesh);
      this.ctx.scene.remove(mesh);
      this.itemMeshes.delete(id);
    }
    this.inventory.remove(id);
  }

  private debugNextDay(): void {
    if (this.state !== 'playing') return;
    this.caught();
  }

  private caught(caughtId?: string): void {
    if (this.state !== 'playing' || this.caughtSequence > 0) return;
    this.caughtSequence = 1.4;
    this.shakeTimer = 0.7;
    this.bride.liftVeil();
    this.audio.playOnce('wail', this.brideAI.position, 1);
    this.hud.setPrompt(null);
    this.hud.setHeart(null);
    this.hud.setHideHint(null);
    if (this.netMode === 'host' && caughtId) {
      const name = caughtId === 'host' ? '你' : '队友';
      this.hud.toast(`${name}被新娘抓住了！`, config.items.toastMs);
      this.sendEvent({ evt: 'captured', msg: `${name}被新娘抓住了——全员退回厢房。` });
    }
  }

  private advanceDay(slept: boolean): void {
    const ok = this.days.nextDay();
    this.hiding.exit();
    this.hidingMask.hide();
    this.player.clearHidden();
    if (!ok) {
      this.lose();
      return;
    }
    this.player.position.set(SPAWN.x, 0, SPAWN.z);
    this.player.yaw = SPAWN.yaw;
    this.player.pitch = 0;
    this.veilUntil.clear();
    this.barring.resetDay();
    this.brideAI.reset();
    if (this.netMode === 'host') {
      for (const sim of this.remoteSims.values()) sim.reset();
    }
    this.applyDayEnvironment();
    this.hud.setDay(this.days.day, config.days.total);
    this.hud.toast(
      slept
        ? `你睡了一觉。第 ${this.days.day} 天——你在厢房中醒来。`
        : `第 ${this.days.day} 天——你在厢房中醒来。`,
      config.items.toastMs,
    );
  }

  private applyDayEnvironment(): void {
    const dayOne = this.days.day === 1;
    this.lighting.setDayOne(dayOne);
    if (this.scene.fog) {
      (this.scene.fog as THREE.FogExp2).density = dayOne
        ? config.dayOne.fogDensity
        : config.world.fogDensity;
    }
    this.bride.group.visible = this.days.day >= config.bride.activeFromDay;
    this.bride.setForm(config.bride.dayForms[this.days.day - 1] ?? config.bride.dayForms[0]);
    if (this.humAudio) {
      this.humAudio.setVolume(dayOne ? 0 : config.bride.hum[this.brideState]);
    }
  }

  private applyShake(): void {
    if (this.shakeTimer <= 0) return;
    const s = this.shakeTimer;
    this.camera.position.x += (Math.random() - 0.5) * 0.06 * s;
    this.camera.position.y += (Math.random() - 0.5) * 0.06 * s;
    this.camera.rotation.z = (Math.random() - 0.5) * 0.03 * s;
  }

  private debugWalls(): void {
    const result = selfCheck();
    console.log('【墙体封闭自检（F10）】');
    for (const line of result.lines) console.log(line);
    console.log(result.ok ? '自检结论：全部通过' : '自检结论：存在失败项');
    const failed = result.lines.filter((l) => l.startsWith('✗')).length;
    this.hud.toast(
      result.ok
        ? `墙体自检：全部通过（墙段 ${result.spans.length}，过梁 ${result.lintels.length}）`
        : `墙体自检：${failed} 项失败（详见控制台 F12）`,
      config.items.toastMs,
    );
  }

  private toggleMinimap(): void {
    if (this.state !== 'playing') return;
    this.minimapEnabled = !this.minimapEnabled;
    if (this.minimapEnabled) this.minimap.show();
    else this.minimap.hide();
  }

  private start(): void {
    this.state = 'playing';
    this.screens.hideAll();
    this.hud.show();
    if (this.minimapEnabled) this.minimap.show();
    this.audio.init();
    if (!this.humAudio) {
      this.humAudio = this.audio.attachLoop('hum', this.bride.group, config.bride.hum.patrol);
      this.humAudio?.play();
    }
    if (!this.fireAudio) {
      this.fireAudio = this.audio.attachLoop('fire', this.basinRef, 0.55);
      this.fireAudio?.play();
    }
    if (!this.ambientAudio) {
      this.ambientAudio = this.audio.attachLoop('ambient', this.camera, 0.4);
      this.ambientAudio?.play();
    }
    this.input.lock();
  }

  private pause(): void {
    this.state = 'paused';
    this.input.cancelLockWanted();
    this.input.unlock();
    this.audio.suspend();
    this.hud.hide();
    this.clues.hide();
    this.minimap.hide();
    this.screens.showPause();
  }

  private resume(): void {
    this.state = 'playing';
    this.settings.hide();
    this.screens.hideAll();
    this.hud.show();
    if (this.minimapEnabled) this.minimap.show();
    this.audio.resumeCtx();
    this.input.lock();
  }

  private win(): void {
    if (this.netMode === 'host') this.sendEvent({ evt: 'win' });
    this.state = 'won';
    this.input.unlock();
    this.audio.suspend();
    this.hud.hide();
    this.clues.hide();
    this.minimap.hide();
    this.screens.hideAll();
    this.screens.showWin(
      undefined,
      this.frags.size === 4 ? CLUE_ENDING : undefined,
      { timeSec: this.elapsed, picks: this.taken.size, day: this.days.day },
    );
  }

  private lose(): void {
    if (this.netMode === 'host') this.sendEvent({ evt: 'lose' });
    this.state = 'lost';
    this.input.unlock();
    this.audio.suspend();
    this.hud.hide();
    this.clues.hide();
    this.minimap.hide();
    this.screens.hideAll();
    this.screens.showLose();
  }

  // ================= 联机（M2） =================

  private onGameMessage(raw: unknown, from: string | null): void {
    const msg = decode<GameMsg>(raw as string);
    if (!msg) return;
    if (isIntent(msg)) {
      if (this.netMode === 'host' && from) {
        this.latestIntent.set(from, {
          intent: {
            fwd: msg.fwd,
            strafe: msg.strafe,
            yaw: msg.yaw,
            pitch: msg.pitch,
            run: msg.run,
            crouch: msg.crouch,
            speedFactor: msg.speedFactor,
            noRun: msg.noRun,
          },
          holdBreath: msg.holdBreath,
        });
      }
      return;
    }
    if (isAction(msg)) {
      if (this.netMode === 'host' && from) this.adjudicateAction(msg, from);
      return;
    }
    if (isSnapshot(msg)) {
      if (this.netMode === 'client') this.applySnapshot(msg);
      return;
    }
    if (isEvent(msg)) this.handleEvent(msg);
  }

  private onPeerChange(clientId: string, open: boolean): void {
    if (this.netMode !== 'host') return;
    if (open) {
      if (!this.remoteSims.has(clientId)) {
        this.remoteSims.set(clientId, new RemotePlayerSim());
        this.inventories.set(clientId, new Inventory());
        const lantern = makeLantern(clientId);
        lantern.position.set(SPAWN.x, 0, SPAWN.z);
        this.ctx.scene.add(lantern);
        this.lanterns.set(clientId, lantern);
        this.hud.toast('一名队友进入了深宅。', config.items.toastMs);
      }
    } else {
      const lantern = this.lanterns.get(clientId);
      if (lantern) {
        this.ctx.scene.remove(lantern);
        this.lanterns.delete(clientId);
      }
      this.remoteSims.delete(clientId);
      this.latestIntent.delete(clientId);
      this.inventories.delete(clientId);
      this.hud.toast('一名队友离开了。', config.items.toastMs);
    }
  }

  private sendLocalIntent(dt: number): void {
    this.intentTimer += dt;
    if (this.intentTimer < 1 / config.net.game.intentRateHz) return;
    this.intentTimer = 0;
    const veiled = this.elapsed < (this.veilUntil.get(this.myId) ?? 0);
    const intent: MoveIntent = {
      fwd: (this.input.keys.has('KeyW') ? 1 : 0) - (this.input.keys.has('KeyS') ? 1 : 0),
      strafe: (this.input.keys.has('KeyD') ? 1 : 0) - (this.input.keys.has('KeyA') ? 1 : 0),
      yaw: this.player.yaw,
      pitch: this.player.pitch,
      run: this.input.keys.has('ShiftLeft') || this.input.keys.has('ShiftRight'),
      crouch: this.input.keys.has('KeyC'),
      speedFactor: veiled ? config.items.veilSpeedFactor : 1,
      noRun: veiled,
    };
    this.session?.sendGame({
      v: PROTOCOL_VERSION,
      t: 'intent',
      fwd: intent.fwd,
      strafe: intent.strafe,
      yaw: intent.yaw,
      pitch: intent.pitch,
      run: intent.run,
      crouch: intent.crouch,
      speedFactor: intent.speedFactor,
      noRun: intent.noRun,
      holdBreath: this.input.keys.has('Space'),
    });
  }

  private stepRemoteSims(dt: number): void {
    for (const [id, sim] of this.remoteSims) {
      sim.veiled = this.elapsed < (this.veilUntil.get(id) ?? 0);
      const rec = this.latestIntent.get(id);
      if (rec) sim.setIntent(rec.intent, rec.holdBreath);
      else sim.clearIntent();
      sim.step(dt, this.boxes);

      if (sim.hidden && sim.hideSpotId && config.net.game.remoteHideSense) {
        const spot = HIDE_SPOTS.find((s) => s.id === sim.hideSpotId);
        if (spot) {
          const d = Math.hypot(this.brideAI.position.x - spot.x, this.brideAI.position.z - spot.z);
          if (d < config.hiding.directSenseRadius) {
            this.discoverRemote(id);
            continue;
          }
          let rise = 0;
          if (d < config.hiding.heartbeatRadius) {
            const proximity = 1 - d / config.hiding.heartbeatRadius;
            rise = config.hiding.meterRise * proximity;
            if (this.brideState === 'chase' || this.brideState === 'search') rise *= 1.6;
            if (sim.holdBreath) rise *= config.hiding.holdBreathFactor;
          }
          if (
            (this.brideState === 'search' || this.brideState === 'alert') &&
            d < config.hiding.searchSenseRadius
          ) {
            rise += 0.22;
          }
          if (rise > 0) sim.hideMeter = Math.min(1, sim.hideMeter + rise * dt);
          else sim.hideMeter = Math.max(0, sim.hideMeter - config.hiding.meterFall * dt);
          if (sim.hideMeter >= 1) this.discoverRemote(id);
        }
      }

      const lantern = this.lanterns.get(id);
      if (lantern) {
        lantern.position.set(sim.position.x, 0, sim.position.z);
        lantern.visible = !sim.hidden;
      }
    }
  }

  private discoverRemote(id: string): void {
    this.remoteSims.get(id)?.exitHide();
    this.caught(id);
  }

  private broadcastSnapshot(): void {
    const players: PlayerSnap[] = [];
    players.push({
      id: this.myId,
      x: this.player.position.x,
      z: this.player.position.z,
      yaw: this.player.yaw,
      pitch: this.player.pitch,
      crouch: this.player.crouching,
      hidden: this.hiding.active !== null,
      veiled: this.elapsed < (this.veilUntil.get(this.myId) ?? 0),
      moving: this.player.moving,
      running: this.player.running,
      stamina: this.player.stamina / config.player.staminaMax,
      inv: this.inventory.slots.map((s) => s.id),
    });
    for (const [id, sim] of this.remoteSims) {
      players.push({
        id,
        x: sim.position.x,
        z: sim.position.z,
        yaw: sim.yaw,
        pitch: sim.pitch,
        crouch: sim.crouching,
        hidden: sim.hidden,
        veiled: sim.veiled,
        moving: sim.moving,
        running: sim.running,
        stamina: sim.stamina / config.player.staminaMax,
        inv: this.inventories.get(id)?.slots.map((s) => s.id) ?? [],
      });
    }
    const barriers: BarrierSnap[] = this.puzzles.doorBarriers.map((b) => ({
      key: `${b.kind}:${b.id}:${b.until}`,
      id: b.id,
      x: b.x,
      z: b.z,
      until: b.until,
      kind: b.kind,
    }));
    const snap: Snapshot = {
      v: PROTOCOL_VERSION,
      t: 'snap',
      elapsed: this.elapsed,
      day: this.days.day,
      players,
      bride: {
        x: this.brideAI.position.x,
        z: this.brideAI.position.z,
        state: this.brideState,
        fx: this.brideAI.facing.x,
        fz: this.brideAI.facing.z,
        moving: this.brideAI.moving,
      },
      taken: [...this.taken],
      clues: [...this.clueTexts],
      puzzle: {
        ritualDone: this.puzzles.state.ritualDone,
        lockRevealed: this.puzzles.state.lockRevealed,
        cabinetOpen: this.puzzles.state.cabinetOpen,
        contractBurned: this.puzzles.state.contractBurned,
        banner: this.puzzles.bannerPoint,
        barriers,
      },
      barred: this.barring.list().map((b) => b.id),
      escaped: [...this.escaped],
      goal: this.puzzles.goal,
    };
    this.session?.sendGame(snap);
  }

  private applySnapshot(snap: Snapshot): void {
    this.latestSnapshot = snap;
    this.days.day = snap.day;
    if (snap.day !== this.dayAnnounced) {
      this.dayAnnounced = snap.day;
      this.hud.setDay(snap.day, config.days.total);
      this.resetLocalToSpawn();
      this.hud.toast(`第 ${snap.day} 天——你在厢房中醒来。`, config.items.toastMs);
    }
    for (const id of snap.taken) {
      if (!this.taken.has(id)) {
        this.taken.add(id);
        this.removeItemMesh(id);
      }
    }
    this.clueTexts.length = 0;
    this.clueTexts.push(...snap.clues);
    this.puzzles.reconcile(snap.puzzle);
    this.syncBarred(snap.barred);
    const self = snap.players.find((p) => p.id === this.myId);
    if (self) this.syncInventory(self.inv);
    this.brideTarget.set(snap.bride.x, 0, snap.bride.z);
    this.brideTargetFacing.set(snap.bride.fx, 0, snap.bride.fz);
    this.brideState = this.toBrideState(snap.bride.state);
    const sig = `${this.puzzles.goal}|${snap.clues.join('|')}|${(self?.inv ?? []).join('|')}`;
    if (sig !== this.lastUiSig) {
      this.lastUiSig = sig;
      this.refreshCluePanel();
    }
  }

  private toBrideState(s: string): BrideState {
    return s === 'patrol' || s === 'alert' || s === 'chase' || s === 'search' || s === 'trapped'
      ? (s as BrideState)
      : 'patrol';
  }

  private renderClientWorld(dt: number): void {
    const snap = this.latestSnapshot;
    if (!snap) return;
    const k = Math.min(1, dt * config.net.game.brideLerp);
    const present = new Set<string>();
    for (const p of snap.players) {
      present.add(p.id);
      if (p.id === this.myId) continue;
      const lantern = this.lanterns.get(p.id);
      if (!lantern) continue;
      lantern.position.x += (p.x - lantern.position.x) * k;
      lantern.position.z += (p.z - lantern.position.z) * k;
      lantern.visible = !p.hidden;
    }
    for (const [id, lantern] of this.lanterns) {
      if (!present.has(id)) {
        this.ctx.scene.remove(lantern);
        this.lanterns.delete(id);
      }
    }
    const self = snap.players.find((p) => p.id === this.myId);
    if (self) {
      const dx = self.x - this.player.position.x;
      const dz = self.z - this.player.position.z;
      const d = Math.hypot(dx, dz);
      if (d > config.net.game.correctionDist) {
        const c = Math.min(1, dt * config.net.game.correctionLerp);
        this.player.position.x += dx * c;
        this.player.position.z += dz * c;
      }
    }
  }

  private adjudicateAction(msg: ActionMsg, from: string): void {
    switch (msg.act) {
      case 'interact':
        if (msg.target) this.doInteract(from, msg.target);
        break;
      case 'use':
        if (msg.item) this.doUse(from, msg.item, msg.x ?? 0, msg.z ?? 0);
        break;
      case 'hide':
        if (msg.spot) this.doHide(from, msg.spot);
        break;
      case 'unhide':
        this.doUnhide(from);
        break;
      case 'bar':
        if (msg.door) this.doBar(from, msg.door);
        break;
    }
  }

  private actorPos(actorId: string): THREE.Vector3 | null {
    if (actorId === this.myId) return this.player.position;
    return this.remoteSims.get(actorId)?.position ?? null;
  }

  private inventoryFor(actorId: string): Inventory {
    let inv = this.inventories.get(actorId);
    if (!inv) {
      inv = new Inventory();
      this.inventories.set(actorId, inv);
    }
    return inv;
  }

  private doInteract(actorId: string, target: string): void {
    if (target.startsWith('item:')) {
      this.pickupItemFor(actorId, target.slice(5));
      return;
    }
    if (target.startsWith('hide:')) {
      this.doHide(actorId, target.slice(5));
      return;
    }
    if (target.startsWith('door:')) {
      this.doBar(actorId, target.slice(5));
      return;
    }
    const pointMap: Record<string, string> = {
      table: 'p_table',
      basin: 'p_basin',
      cabinet: 'p_cabinet',
      gate: 'p_gate',
    };
    const pid = pointMap[target];
    if (pid) this.discoveredPoints.add(pid);
    const inv = this.inventoryFor(actorId);
    const msg = this.puzzles.interact(target, (id) => inv.has(id));
    if (msg) this.broadcastToast(msg);
    this.refreshCluePanel();
  }

  private pickupItemFor(actorId: string, itemId: string): void {
    if (this.taken.has(itemId)) return;
    const def = ITEM_DEFS.find((d) => d.id === itemId);
    if (!def) return;
    this.taken.add(itemId);
    this.removeItemMesh(itemId);
    if (def.kind === 'clue') {
      this.clueTexts.push(CLUE_TEXTS[itemId] ?? def.desc);
      this.broadcastToast(`获得线索：${def.name}`);
    } else {
      this.inventoryFor(actorId).add(def.id, def.name, def.usable);
      this.broadcastToast(`获得：${def.name}`);
    }
    this.refreshCluePanel();
  }

  private doUse(actorId: string, item: string, x: number, z: number): void {
    const inv = this.inventoryFor(actorId);
    if (!inv.has(item)) return;
    if (item === 'red_veil') {
      this.veilUntil.set(actorId, this.elapsed + config.items.veilDuration);
      this.broadcastToast('你披上红盖头。步履迟缓——此刻无法奔跑。');
      inv.remove(item);
      this.refreshCluePanel();
      return;
    }
    const msg = this.puzzles.useItem(item, x, z, this.elapsed);
    if (msg === null) return;
    if (item === 'copper_bell') {
      const d = config.items.bellThrowDistance;
      let lx = x;
      let lz = z;
      if (actorId === this.myId) {
        const dir = new THREE.Vector3();
        this.camera.getWorldDirection(dir);
        lx = x + dir.x * d;
        lz = z + dir.z * d;
      } else {
        const yaw = this.remoteSims.get(actorId)?.yaw ?? 0;
        lx = x - Math.sin(yaw) * d;
        lz = z - Math.cos(yaw) * d;
      }
      this.audio.playOnce('bell', new THREE.Vector3(lx, 0.3, lz), 1);
      this.perception.emit(lx, lz, config.bride.hearing.bell, 'bell', this.elapsed);
      this.sendEvent({ evt: 'sfx', sfx: 'bell', x: lx, z: lz });
    } else if (item === 'soul_banner' || item === 'cinnabar_talisman' || item === 'ink_line') {
      this.perception.emit(x, z, config.bride.hearing.drop, 'drop', this.elapsed);
    }
    this.broadcastToast(msg);
    inv.remove(item);
    this.refreshCluePanel();
  }

  private doHide(actorId: string, spotId: string): void {
    const spot = HIDE_SPOTS.find((s) => s.id === spotId);
    if (!spot) return;
    const pos = this.actorPos(actorId);
    if (!pos) return;
    if (spot.requireCrouch) {
      const crouch =
        actorId === this.myId ? this.player.crouching : this.remoteSims.get(actorId)?.crouching;
      if (!crouch) {
        if (actorId === this.myId) this.hud.toast('需要蹲伏才能钻入。', config.items.toastMs);
        return;
      }
    }
    const d = Math.hypot(spot.x - pos.x, spot.z - pos.z);
    if (d > config.hiding.enterReach + 0.6) return;
    if (actorId === this.myId) {
      this.hiding.enter(spot);
      this.hidingMask.show(spot.id);
      this.player.yaw = spot.facing;
      this.player.pitch = 0;
      this.player.setHidden(spot.eyeHeight);
      this.hud.toast(`你躲进了${spot.label}。按住 Space 屏息。`, config.items.toastMs);
    } else {
      this.remoteSims.get(actorId)?.enterHide(spotId, spot.x, spot.z);
    }
  }

  private doUnhide(actorId: string): void {
    if (actorId === this.myId) {
      if (this.hiding.active) {
        this.hiding.exit();
        this.hidingMask.hide();
        this.player.clearHidden();
        this.hud.setHeart(null);
        this.hud.setHideHint(null);
        this.hud.toast('你离开了躲藏处。', config.items.toastMs);
      }
    } else {
      this.remoteSims.get(actorId)?.exitHide();
    }
  }

  private doBar(actorId: string, doorId: string): void {
    const anchor = DOOR_ANCHORS.find((a) => a.id === doorId);
    if (!anchor) return;
    if (this.barring.canBar(anchor)) {
      this.barring.bar(anchor);
      this.broadcastToast('门闩闩上了，新娘需数秒破门。');
    } else if (actorId === this.myId) {
      this.hud.toast('这扇门今天已经闩过了。', config.items.toastMs);
    }
  }

  private removeItemMesh(id: string): void {
    const mesh = this.itemMeshes.get(id);
    if (mesh) {
      this.interact.unregister(mesh);
      this.ctx.scene.remove(mesh);
      this.itemMeshes.delete(id);
    }
  }

  private syncInventory(ids: string[]): void {
    const byId = new Map(ITEM_DEFS.map((d) => [d.id, d]));
    this.inventory.slots.length = 0;
    for (const id of ids) {
      const def = byId.get(id);
      if (def) this.inventory.add(def.id, def.name, def.usable);
    }
  }

  private syncBarred(barred: string[]): void {
    const want = new Set(barred);
    const have = new Set(this.barring.list().map((b) => b.id));
    for (const id of have) {
      if (!want.has(id)) this.barring.unbar(id);
    }
    for (const id of want) {
      if (!have.has(id)) {
        const anchor = DOOR_ANCHORS.find((a) => a.id === id);
        if (anchor) this.barring.bar(anchor);
      }
    }
  }

  private resetLocalToSpawn(): void {
    this.hiding.exit();
    this.hidingMask.hide();
    this.player.clearHidden();
    this.player.position.set(SPAWN.x, 0, SPAWN.z);
    this.player.yaw = SPAWN.yaw;
    this.player.pitch = 0;
    this.veilUntil.delete(this.myId);
    this.hud.setHeart(null);
    this.hud.setHideHint(null);
  }

  private sendEvent(e: Partial<EventMsg> & { evt: EventKind }): void {
    if (this.netMode !== 'host' || !this.session) return;
    this.session.sendGame({ v: PROTOCOL_VERSION, t: 'evt', ...e });
  }

  private broadcastToast(msg: string): void {
    this.hud.toast(msg, config.items.toastMs);
    this.sendEvent({ evt: 'toast', msg });
  }

  private handleEvent(msg: EventMsg): void {
    switch (msg.evt) {
      case 'toast':
        if (msg.msg) this.hud.toast(msg.msg, config.items.toastMs);
        break;
      case 'captured':
        if (msg.msg) this.hud.toast(msg.msg, config.items.toastMs);
        break;
      case 'sfx':
        if (msg.sfx && msg.x !== undefined && msg.z !== undefined) {
          this.audio.playOnce(msg.sfx as SfxKind, new THREE.Vector3(msg.x, 1, msg.z), 0.8);
        }
        break;
      case 'win':
        this.win();
        break;
      case 'victory':
        this.showWinScreen(
          { name: msg.tier ?? '', desc: msg.desc ?? '' },
          msg.escaped ?? 0,
          msg.total ?? 0,
        );
        break;
      case 'lose':
        this.lose();
        break;
      default:
        break;
    }
  }

  private checkVictory(): void {
    if (!this.puzzles.state.contractBurned) {
      this.hud.setEscape(0, 0);
      return;
    }
    if (this.netMode === 'single') {
      this.hud.setEscape(0, 0);
      if (this.player.position.z > config.items.winZ) this.win();
      return;
    }
    if (!this.localEscaped && this.player.position.z > config.items.winZ) {
      this.localEscaped = true;
      this.escaped.add(this.myId);
      if (this.firstEscapeAt === null) this.firstEscapeAt = this.elapsed;
      this.hud.toast('你逃出了深宅。等待其余队友……', config.items.toastMs);
    }
    if (this.netMode === 'host') {
      for (const [id, sim] of this.remoteSims) {
        if (!this.escaped.has(id) && sim.position.z > config.items.winZ) {
          this.escaped.add(id);
          if (this.firstEscapeAt === null) this.firstEscapeAt = this.elapsed;
        }
      }
      const total = 1 + this.remoteSims.size;
      this.hud.setEscape(this.escaped.size, total);
      const allEscaped = this.escaped.size >= total;
      const windowExpired =
        this.firstEscapeAt !== null &&
        this.elapsed - this.firstEscapeAt >= config.victory.escapeWindowSec;
      if (this.escaped.size > 0 && (allEscaped || windowExpired)) this.settleVictory();
    } else {
      const snap = this.latestSnapshot;
      const total = snap?.players.length ?? 1;
      const esc = snap?.escaped.length ?? (this.localEscaped ? 1 : 0);
      this.hud.setEscape(esc, total);
    }
  }

  private settleVictory(): void {
    if (this.victorySettled) return;
    this.victorySettled = true;
    const total = 1 + this.remoteSims.size;
    const escaped = this.escaped.size;
    const tier = this.victoryTier(escaped, total);
    this.sendEvent({
      evt: 'victory',
      escaped,
      total,
      tier: tier.name,
      desc: tier.desc,
    });
    this.showWinScreen(tier, escaped, total);
  }

  private victoryTier(escaped: number, total: number): { name: string; desc: string } {
    if (escaped >= total) {
      return { name: config.victory.allTier, desc: '全员逃出深宅，生死同归。' };
    }
    if (escaped <= 1) {
      return { name: config.victory.oneTier, desc: '只身逃出深宅，队友留于宅中。' };
    }
    const numeral = config.victory.numerals[escaped - 1] ?? String(escaped);
    return { name: `${numeral}逃`, desc: `${escaped} 人逃出，其余留在宅中。` };
  }

  private showWinScreen(
    tier: { name: string; desc: string },
    escaped: number,
    total: number,
  ): void {
    this.state = 'won';
    this.input.unlock();
    this.audio.suspend();
    this.hud.hide();
    this.clues.hide();
    this.minimap.hide();
    this.screens.hideAll();
    this.screens.showWin(
      { tier: tier.name, desc: tier.desc, escaped, total },
      this.frags.size === 4 ? CLUE_ENDING : undefined,
      { timeSec: this.elapsed, picks: this.taken.size, day: this.days.day },
    );
  }
}