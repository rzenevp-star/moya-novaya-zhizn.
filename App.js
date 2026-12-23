import React, { useState, useEffect, useRef } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, Animated, PanResponder,
  StatusBar, Alert, Modal,
} from 'react-native';
import {
  SafeAreaProvider, SafeAreaView, useSafeAreaInsets,
} from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Rect, Circle, Path } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { Audio } from 'expo-av';

// ===== Константы =====
const TILE = 40;
const MAP_W = 60;
const MAP_H = 80;
const WORLD_W = MAP_W * TILE;
const WORLD_H = MAP_H * TILE;
const PLAYER_SIZE = 32;
const PLAYER_WRAPPER = 92;
const PLAYER_SPEED = 180;
const JOYSTICK_RADIUS = 55;
const CAR_SIZE = 28;
const SAVE_KEY = 'atlas_world_v4';
const MAX_HP = 100;

const ROAD_YS = [10, 25, 40, 55, 70];
const ROAD_XS = [10, 30, 50];

const INVULN_MS = 1500;
const RESPAWN_INVULN_MS = 2500;

const PLAYER_ATTACK = {
  range: 55,
  damage: 25,
  cooldown: 400,
};

const ENEMY_TYPES = {
  goblin: {
    hp: 20, speed: 90, damage: 8, coins: 1, size: 28,
    aggro: 180, range: 26, cooldown: 1200, color: '#4d7c0f',
  },
  troll: {
    hp: 50, speed: 55, damage: 15, coins: 3, size: 34,
    aggro: 140, range: 30, cooldown: 1500, color: '#7c2d12',
  },
  boss: {
    hp: 150, speed: 45, damage: 25, coins: 10, size: 44,
    aggro: 200, range: 36, cooldown: 2000, color: '#581c87',
  },
};

const T = {
  GRASS: 0, SAND: 1, WATER: 2, TREE: 3, ROCK: 4,
  FLOWER: 5, COIN: 6, NPC: 7, ROAD: 8, ROAD_CROSS: 9, BUILDING: 10,
};
const SOLID = new Set([T.WATER, T.TREE, T.ROCK, T.BUILDING]);
const TILE_COLORS = {
  [T.GRASS]: '#65a30d', [T.SAND]: '#fcd34d', [T.WATER]: '#3b82f6',
  [T.TREE]: '#15803d', [T.ROCK]: '#64748b', [T.FLOWER]: '#65a30d',
  [T.COIN]: '#65a30d', [T.NPC]: '#65a30d', [T.ROAD]: '#3f3f46',
  [T.ROAD_CROSS]: '#52525b', [T.BUILDING]: '#1e293b',
};
const TILE_EMOJI = {
  [T.TREE]: '🌲', [T.ROCK]: '🪨', [T.FLOWER]: '🌸', [T.COIN]: '🪙',
};

const BUILDINGS = {
  hospital: {
    w: 5, h: 3, emoji: '🏥', color: '#dc2626', label: 'Больница',
    desc: 'Здесь подлечат и вернут силы.',
    actions: [{ id: 'heal', label: 'Восстановить здоровье', cost: 0 }],
  },
  school: {
    w: 6, h: 3, emoji: '🏫', color: '#2563eb', label: 'Школа',
    desc: 'Послушай урок и узнай что-то новое.',
    actions: [{ id: 'learn', label: 'Урок мудрости (1 монета)', cost: 1 }],
  },
  cafe: {
    w: 4, h: 3, emoji: '☕', color: '#92400e', label: 'Кафе',
    desc: 'Свежий кофе — лучший друг путника.',
    actions: [{ id: 'coffee', label: 'Выпить кофе (1 монета)', cost: 1 }],
  },
  shop: {
    w: 4, h: 3, emoji: '🛒', color: '#059669', label: 'Магазин',
    desc: 'Купи что-нибудь полезное.',
    actions: [{ id: 'deal', label: 'Обмен: 3 монеты → 5 монет', cost: 3 }],
  },
  house: {
    w: 3, h: 3, emoji: '🏠', color: '#7c3aed', label: 'Дом',
    desc: 'Уютный домик местного жителя.',
    actions: [],
  },
};

const HINTS = [
  'Светофоры работают циклично — машины ждут красный.',
  'Каждому NPC принеси 3 монеты — получишь 5.',
  'Гоблины быстрые, но слабые. Тролли — наоборот.',
  'Босс живёт в дальнем углу карты. Не ходи туда без HP!',
  'Ранил врага — он будет преследовать до конца.',
  'Машины бьют больно. Не стой на дороге!',
];

// ===== Звуки =====
// Раскомментируй и положи файлы в ./assets/sounds/
const SOUND_MAP = {
  coin: null,    // require('./assets/sounds/coin.mp3'),
  hit: null,     // require('./assets/sounds/hit.mp3'),
  quest: null,   // require('./assets/sounds/quest.mp3'),
  enter: null,   // require('./assets/sounds/enter.mp3'),
  death: null,   // require('./assets/sounds/death.mp3'),
  attack: null,  // require('./assets/sounds/attack.mp3'),
  kill: null,    // require('./assets/sounds/kill.mp3'),
};
const soundCache = {};

async function playSound(name) {
  const src = SOUND_MAP[name];
  if (!src) return;
  try {
    if (!soundCache[name]) {
      const { sound } = await Audio.Sound.createAsync(src, { volume: 0.5 });
      soundCache[name] = sound;
    }
    await soundCache[name].replayAsync();
  } catch {}
}

function haptic(type = 'light') {
  try {
    if (type === 'success') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } else if (type === 'warning') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    } else if (type === 'error') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    } else if (type === 'medium') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    } else {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
  } catch {}
}

// ===== Утилиты =====
function checkCollision(map, x, y, half) {
  const pts = [
    [x - half, y - half], [x + half, y - half],
    [x - half, y + half], [x + half, y + half],
  ];
  for (const [cx, cy] of pts) {
    const tx = Math.floor(cx / TILE);
    const ty = Math.floor(cy / TILE);
    if (tx < 0 || ty < 0 || tx >= MAP_W || ty >= MAP_H) return true;
    if (SOLID.has(map[ty][tx])) return true;
  }
  return false;
}

function isNearIntersection(car) {
  const tx = (car.x + CAR_SIZE / 2) / TILE;
  const ty = (car.y + CAR_SIZE / 2) / TILE;
  for (const ix of ROAD_XS) {
    if (Math.abs(tx - ix) > 2.2) continue;
    for (const iy of ROAD_YS) {
      if (Math.abs(ty - iy) > 2.2) continue;
      return true;
    }
  }
  return false;
}

function findNearBuilding(p, arr) {
  for (const s of arr) {
    const x1 = s.x * TILE, y1 = s.y * TILE;
    const x2 = x1 + s.w * TILE, y2 = y1 + s.h * TILE;
    const nx = Math.max(x1, Math.min(p.x, x2));
    const ny = Math.max(y1, Math.min(p.y, y2));
    const dx = p.x - nx, dy = p.y - ny;
    if (dx * dx + dy * dy < (TILE * 1.6) ** 2) return s;
  }
  return null;
}

// ===== Генерация мира =====
function generateWorld(seed) {
  let s = seed >>> 0;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  const map = [];
  for (let y = 0; y < MAP_H; y++) map.push(new Array(MAP_W).fill(T.GRASS));

  for (const y of ROAD_YS) for (let x = 0; x < MAP_W; x++) map[y][x] = T.ROAD;
  for (const x of ROAD_XS) for (let y = 0; y < MAP_H; y++) map[y][x] = T.ROAD;
  for (const x of ROAD_XS) for (const y of ROAD_YS) map[y][x] = T.ROAD_CROSS;

  const spawnX = Math.floor(MAP_W / 2);
  const spawnY = Math.floor(MAP_H / 2);

  const structures = [];
  const place = (type) => {
    const cfg = BUILDINGS[type];
    for (let a = 0; a < 300; a++) {
      const sx = Math.floor(rand() * (MAP_W - cfg.w));
      const sy = Math.floor(rand() * (MAP_H - cfg.h));
      let ok = true;
      for (let dy = 0; dy < cfg.h && ok; dy++)
        for (let dx = 0; dx < cfg.w && ok; dx++)
          if (map[sy + dy][sx + dx] !== T.GRASS) ok = false;
      if (!ok) continue;
      const ov = sx < spawnX + 6 && sx + cfg.w > spawnX - 6 &&
                 sy < spawnY + 6 && sy + cfg.h > spawnY - 6;
      if (ov) continue;
      for (let dy = 0; dy < cfg.h; dy++)
        for (let dx = 0; dx < cfg.w; dx++) map[sy + dy][sx + dx] = T.BUILDING;
      structures.push({
        id: `b-${structures.length}`, type, x: sx, y: sy,
        w: cfg.w, h: cfg.h, emoji: cfg.emoji, color: cfg.color, label: cfg.label,
      });
      return;
    }
  };
  place('hospital'); place('hospital');
  place('school'); place('school');
  place('cafe'); place('cafe');
  place('shop'); place('shop');
  place('house'); place('house'); place('house');

  for (let dy = -2; dy <= 2; dy++)
    for (let dx = -2; dx <= 2; dx++) {
      const nx = spawnX + dx, ny = spawnY + dy;
      if (map[ny] && map[ny][nx] !== undefined) map[ny][nx] = T.GRASS;
    }

  for (let y = 0; y < MAP_H; y++)
    for (let x = 0; x < MAP_W; x++) {
      if (map[y][x] !== T.GRASS) continue;
      const r = rand();
      if (r < 0.06) map[y][x] = T.TREE;
      else if (r < 0.09) map[y][x] = T.ROCK;
      else if (r < 0.15) map[y][x] = T.FLOWER;
    }

  for (let i = 0; i < 30; i++) {
    const x = Math.floor(rand() * MAP_W), y = Math.floor(rand() * MAP_H);
    if (map[y][x] === T.GRASS) map[y][x] = T.COIN;
  }

  // NPC
  const npcs = [];
  for (let i = 0; i < 15; i++) {
    for (let a = 0; a < 50; a++) {
      const x = Math.floor(rand() * MAP_W), y = Math.floor(rand() * MAP_H);
      if (map[y][x] === T.GRASS) {
        map[y][x] = T.NPC;
        const px = x * TILE + TILE / 2, py = y * TILE + TILE / 2;
        npcs.push({
          id: `npc-${i}`, tx: x, ty: y,
          homeX: px, homeY: py, x: px, y: py,
          phase: rand() * Math.PI * 2,
          anim: new Animated.ValueXY({ x: px - 14, y: py - 14 }),
        });
        break;
      }
    }
  }

  // Враги: гоблины + тролли + босс
  const enemies = [];
  const spawnEnemy = (type, x, y) => {
    const cfg = ENEMY_TYPES[type];
    const half = cfg.size / 2;
    enemies.push({
      id: `e-${enemies.length}`,
      type,
      x, y, homeX: x, homeY: y,
      hp: cfg.hp, maxHp: cfg.hp,
      phase: rand() * Math.PI * 2,
      anim: new Animated.ValueXY({ x: x - half, y: y - half }),
      cooldown: 0,
      aggro: false,
    });
  };

  // Гоблины (быстрые, слабые)
  for (let i = 0; i < 8; i++) {
    for (let a = 0; a < 80; a++) {
      const ex = Math.floor(rand() * MAP_W), ey = Math.floor(rand() * MAP_H);
      const dist = Math.hypot(ex - spawnX, ey - spawnY);
      if (map[ey][ex] === T.GRASS && dist > 10) {
        spawnEnemy('goblin', ex * TILE + TILE / 2, ey * TILE + TILE / 2);
        break;
      }
    }
  }

  // Тролли (медленные, сильные)
  for (let i = 0; i < 4; i++) {
    for (let a = 0; a < 80; a++) {
      const ex = Math.floor(rand() * MAP_W), ey = Math.floor(rand() * MAP_H);
      const dist = Math.hypot(ex - spawnX, ey - spawnY);
      if (map[ey][ex] === T.GRASS && dist > 15) {
        spawnEnemy('troll', ex * TILE + TILE / 2, ey * TILE + TILE / 2);
        break;
      }
    }
  }

  // Босс — в дальнем углу
  const bossX = (MAP_W - 6) * TILE + TILE / 2;
  const bossY = (MAP_H - 6) * TILE + TILE / 2;
  spawnEnemy('boss', bossX, bossY);

  // Светофоры
  const trafficLights = [];
  for (const x of ROAD_XS) for (const y of ROAD_YS) {
    trafficLights.push({ x: x - 1, y: y - 1 });
    trafficLights.push({ x: x + 1, y: y - 1 });
    trafficLights.push({ x: x - 1, y: y + 1 });
    trafficLights.push({ x: x + 1, y: y + 1 });
  }

  // Машины
  const cars = [];
  const colors = ['#ef4444','#3b82f6','#f59e0b','#10b981','#8b5cf6','#ec4899','#fff','#14b8a6'];
  let carId = 0;
  const addCar = (x, y, vx, vy) => {
    cars.push({
      id: `c-${carId++}`, x, y, vx, vy,
      color: colors[Math.floor(rand() * colors.length)],
      anim: new Animated.ValueXY({ x, y }),
    });
  };
  for (const y of ROAD_YS) for (let i = 0; i < 2; i++) {
    const dir = rand() < 0.5;
    const x = (i + 0.3 + rand() * 0.4) * (WORLD_W / 2);
    addCar(x, y * TILE + TILE / 2 - CAR_SIZE / 2,
      dir ? 90 + rand() * 40 : -(90 + rand() * 40), 0);
  }
  for (const x of ROAD_XS) for (let i = 0; i < 2; i++) {
    const dir = rand() < 0.5;
    const y = (i + 0.3 + rand() * 0.4) * (WORLD_H / 2);
    addCar(x * TILE + TILE / 2 - CAR_SIZE / 2, y,
      0, dir ? 90 + rand() * 40 : -(90 + rand() * 40));
  }

  return { map, structures, trafficLights, cars, enemies, npcs };
}

// ===== SVG-спрайты =====
const PlayerSprite = React.memo(({ size = PLAYER_SIZE }) => (
  <Svg width={size} height={size} viewBox="0 0 32 32">
    <Path d="M8 30 Q8 15 16 11 Q24 15 24 30 Z" fill="#ef4444" />
    <Circle cx="16" cy="10" r="5.5" fill="#fcd5b5" />
    <Circle cx="14" cy="10" r="1.2" fill="#1e293b" />
    <Circle cx="18" cy="10" r="1.2" fill="#1e293b" />
    <Path d="M5 9 L16 0 L27 9 Z" fill="#7c3aed" />
    <Circle cx="16" cy="9" r="1.8" fill="#fbbf24" />
  </Svg>
));

const EnemySprite = React.memo(({ type, size }) => {
  const cfg = ENEMY_TYPES[type];
  const eyeColor = type === 'boss' ? '#fbbf24' : '#ef4444';
  return (
    <Svg width={size} height={size} viewBox="0 0 30 30">
      <Circle cx="15" cy="15" r="13" fill={cfg.color} stroke="#000" strokeWidth="1.5" />
      <Circle cx="10.5" cy="12" r="2.2" fill="#000" />
      <Circle cx="19.5" cy="12" r="2.2" fill="#000" />
      <Circle cx="10.5" cy="11.3" r="0.7" fill={eyeColor} />
      <Circle cx="19.5" cy="11.3" r="0.7" fill={eyeColor} />
      <Path d="M10 19 L20 19 L18 22 L15 20 L12 22 Z" fill="#000" />
      {type === 'boss' && (
        <>
          <Circle cx="7" cy="6" r="2.5" fill="#fbbf24" />
          <Circle cx="23" cy="6" r="2.5" fill="#fbbf24" />
        </>
      )}
    </Svg>
  );
});

const NpcSprite = React.memo(({ size = 28 }) => (
  <Svg width={size} height={size} viewBox="0 0 28 28">
    <Path d="M6 27 Q6 15 14 11 Q22 15 22 27 Z" fill="#3b82f6" />
    <Circle cx="14" cy="9" r="5.5" fill="#fcd5b5" />
    <Circle cx="12" cy="9" r="1.2" fill="#1e293b" />
    <Circle cx="16" cy="9" r="1.2" fill="#1e293b" />
    <Path d="M12 11.5 Q14 13 16 11.5" stroke="#1e293b" strokeWidth="1" fill="none" />
    <Circle cx="14" cy="3" r="2" fill="#fbbf24" />
  </Svg>
));

const CarSprite = React.memo(({ color, size = CAR_SIZE }) => (
  <Svg width={size} height={size} viewBox="0 0 28 28">
    <Rect x="2" y="7" width="24" height="14" rx="4" fill={color} stroke="#fff" strokeWidth="1.5" />
    <Rect x="6" y="4" width="16" height="7" rx="2" fill={color} stroke="#fff" strokeWidth="1.5" />
    <Rect x="8" y="6" width="12" height="5" rx="1" fill="#1e293b" fillOpacity="0.7" />
  </Svg>
));

// ===== UI-компоненты =====
const Tile = React.memo(function Tile({ x, y, tile }) {
  if (tile === T.GRASS || tile === T.NPC) return null;
  return (
    <View style={{
      position: 'absolute', left: x * TILE, top: y * TILE,
      width: TILE, height: TILE,
      backgroundColor: TILE_COLORS[tile],
      alignItems: 'center', justifyContent: 'center',
    }}>
      {TILE_EMOJI[tile] && (
        <Text style={{ fontSize: 24, lineHeight: 28 }}>{TILE_EMOJI[tile]}</Text>
      )}
    </View>
  );
});

function Structure({ s }) {
  return (
    <View style={{
      position: 'absolute', left: s.x * TILE, top: s.y * TILE,
      width: s.w * TILE, height: s.h * TILE,
      backgroundColor: s.color, borderRadius: 10,
      borderWidth: 3, borderColor: '#fff',
      alignItems: 'center', justifyContent: 'center',
      shadowColor: '#000', shadowOffset: { width: 0, height: 3 },
      shadowOpacity: 0.35, shadowRadius: 5, elevation: 5,
    }}>
      <Text style={{ fontSize: 52 }}>{s.emoji}</Text>
      <Text style={{ color: '#fff', fontWeight: '900', fontSize: 12, marginTop: 2 }}>
        {s.label}
      </Text>
    </View>
  );
}

function TrafficLightsLayer({ lights, phase }) {
  const color = phase === 0 ? '#10b981' : phase === 1 ? '#f59e0b' : '#ef4444';
  return (
    <>
      {lights.map((l, i) => (
        <View key={i} style={{
          position: 'absolute', left: l.x * TILE, top: l.y * TILE,
          width: TILE, height: TILE,
          alignItems: 'center', justifyContent: 'center',
        }}>
          <View style={{
            width: 20, height: 20, borderRadius: 10, backgroundColor: color,
            borderWidth: 2, borderColor: '#000',
            shadowColor: color, shadowOpacity: 0.9, shadowRadius: 6, elevation: 4,
          }} />
        </View>
      ))}
    </>
  );
}

function Minimap({ structures, playerX, playerY, enemies }) {
  return (
    <Svg width={130} height={170} viewBox={`0 0 ${MAP_W} ${MAP_H}`}>
      <Rect width={MAP_W} height={MAP_H} fill="#65a30d" />
      {ROAD_YS.map(y => <Rect key={`h-${y}`} x={0} y={y} width={MAP_W} height={1} fill="#3f3f46" />)}
      {ROAD_XS.map(x => <Rect key={`v-${x}`} x={x} y={0} width={1} height={MAP_H} fill="#3f3f46" />)}
      {structures.map(s => <Rect key={s.id} x={s.x} y={s.y} width={s.w} height={s.h} fill={s.color} />)}
      {enemies.filter(e => e.hp > 0).map(e => (
        <Circle key={e.id} cx={e.x / TILE} cy={e.y / TILE}
          r={e.type === 'boss' ? 1.2 : 0.7}
          fill={e.type === 'boss' ? '#a855f7' : '#000'} />
      ))}
      <Circle cx={playerX / TILE} cy={playerY / TILE} r={1.3}
        fill="#ef4444" stroke="#fff" strokeWidth={0.3} />
    </Svg>
  );
}

function HpBar({ hp }) {
  const pct = Math.max(0, Math.min(1, hp / MAX_HP));
  const color = pct > 0.5 ? '#10b981' : pct > 0.25 ? '#f59e0b' : '#ef4444';
  return (
    <View style={styles.hpWrap}>
      <View style={styles.hpLabelRow}>
        <Text style={styles.hpLabel}>❤️ HP</Text>
        <Text style={styles.hpValue}>{hp} / {MAX_HP}</Text>
      </View>
      <View style={styles.hpBg}>
        <View style={[styles.hpFill, { width: `${pct * 100}%`, backgroundColor: color }]} />
      </View>
    </View>
  );
}

function InteriorModal({ building, onClose, onAction, coins, hp }) {
  if (!building) return null;
  const cfg = BUILDINGS[building.type];
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <View style={styles.modalCard}>
          <Text style={styles.modalEmoji}>{building.emoji}</Text>
          <Text style={styles.modalTitle}>{cfg.label}</Text>
          <Text style={styles.modalDesc}>{cfg.desc}</Text>
          <Text style={styles.modalCoins}>🪙 {coins}   ❤️ {hp}/{MAX_HP}</Text>
          {cfg.actions.map(a => (
            <TouchableOpacity key={a.id}
              style={[styles.modalAction, coins < a.cost && { opacity: 0.5 }]}
              disabled={coins < a.cost}
              onPress={() => onAction(building, a)}>
              <Text style={styles.modalActionText}>{a.label}</Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity style={styles.modalClose} onPress={onClose}>
            <Text style={styles.modalCloseText}>Выйти</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

// ===== Основной компонент =====
function Game() {
  const insets = useSafeAreaInsets();
  const [loading, setLoading] = useState(true);
  const [mapVersion, setMapVersion] = useState(0);
  const [screenSize, setScreenSize] = useState({ w: 0, h: 0 });
  const [hud, setHud] = useState({ coins: 0, hp: MAX_HP, kills: 0 });
  const [dialog, setDialog] = useState(null);
  const [showHint, setShowHint] = useState(true);
  const [phase, setPhase] = useState(0);
  const [nearBuilding, setNearBuilding] = useState(null);
  const [openBuilding, setOpenBuilding] = useState(null);
  const [visible, setVisible] = useState({ x0: 0, x1: 15, y0: 0, y1: 25 });
  const [minimapPos, setMinimapPos] = useState({ x: 0, y: 0, enemies: [] });
  const [attackReady, setAttackReady] = useState(true);

  const worldRef = useRef(null);
  const gameStateRef = useRef({
    player: { x: 0, y: 0 }, coins: 0, hp: MAX_HP, kills: 0,
    npcQuests: {}, npcsTalked: new Set(), lastNpcTalk: 0,
    lastHitAt: 0, invulnUntil: 0,
  });
  const phaseRef = useRef(0);
  const playerAnim = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const cameraAnim = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const joystickKnob = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const attackAnim = useRef(new Animated.Value(0)).current;
  const attackScaleAnim = useRef(new Animated.Value(0.5)).current;
  const damageFlash = useRef(new Animated.Value(0)).current;
  const joystickRef = useRef({ x: 0, y: 0 });
  const rafRef = useRef(null);
  const mountedRef = useRef(true);
  const lastTimeRef = useRef(-1);
  const visibleRef = useRef(visible);
  const globalT = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    Audio.setAudioModeAsync({ playsInSilentModeIOS: true }).catch(() => {});
    return () => {
      mountedRef.current = false;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      Object.values(soundCache).forEach(s => s?.unloadAsync?.().catch(() => {}));
    };
  }, []);

  // Цикл светофора
  useEffect(() => {
    const id = setInterval(() => {
      if (!mountedRef.current) return;
      phaseRef.current = (phaseRef.current + 1) % 3;
      setPhase(phaseRef.current);
    }, 1200);
    return () => clearInterval(id);
  }, []);

  // Загрузка
  useEffect(() => {
    (async () => {
      const raw = await AsyncStorage.getItem(SAVE_KEY);
      let seed = 42, savedP = null, savedC = 0, savedHp = MAX_HP, savedQ = {}, savedK = 0;
      if (raw) {
        try {
          const d = JSON.parse(raw);
          if (typeof d.seed === 'number') seed = d.seed;
          if (typeof d.playerX === 'number') savedP = { x: d.playerX, y: d.playerY };
          if (typeof d.coins === 'number') savedC = d.coins;
          if (typeof d.hp === 'number') savedHp = d.hp;
          if (typeof d.kills === 'number') savedK = d.kills;
          if (d.npcQuests) savedQ = d.npcQuests;
        } catch {}
      }
      const world = generateWorld(seed);
      let rm = savedC;
      for (let y = 0; y < MAP_H && rm > 0; y++)
        for (let x = 0; x < MAP_W && rm > 0; x++)
          if (world.map[y][x] === T.COIN) { world.map[y][x] = T.GRASS; rm--; }

      const sx = Math.floor(MAP_W / 2) * TILE + TILE / 2;
      const sy = Math.floor(MAP_H / 2) * TILE + TILE / 2;
      gameStateRef.current.player.x = savedP ? savedP.x : sx;
      gameStateRef.current.player.y = savedP ? savedP.y : sy;
      gameStateRef.current.coins = savedC;
      gameStateRef.current.hp = savedHp;
      gameStateRef.current.kills = savedK;
      gameStateRef.current.npcQuests = savedQ;
      worldRef.current = world;
      if (!mountedRef.current) return;
      setHud({ coins: savedC, hp: savedHp, kills: savedK });
      setMinimapPos({
        x: gameStateRef.current.player.x,
        y: gameStateRef.current.player.y,
        enemies: world.enemies,
      });
      setLoading(false);
    })();
  }, []);

  // Автосохранение
  useEffect(() => {
    if (loading) return;
    const id = setInterval(() => {
      const gs = gameStateRef.current;
      AsyncStorage.setItem(SAVE_KEY, JSON.stringify({
        seed: 42, playerX: gs.player.x, playerY: gs.player.y,
        coins: gs.coins, hp: gs.hp, kills: gs.kills, npcQuests: gs.npcQuests,
      })).catch(() => {});
    }, 5000);
    return () => clearInterval(id);
  }, [loading]);

  // Урон игроку
  const applyDamage = (amount, srcX, srcY, knockback) => {
    const gs = gameStateRef.current;
    const now = Date.now();
    if (now < gs.invulnUntil) return;
    if (now - gs.lastHitAt < INVULN_MS) return;
    if (gs.hp <= 0) return;

    gs.lastHitAt = now;
    const newHp = Math.max(0, gs.hp - amount);
    gs.hp = newHp;

    // Флеш
    damageFlash.setValue(0.4);
    Animated.timing(damageFlash, {
      toValue: 0, duration: 300, useNativeDriver: true,
    }).start();

    setHud({ coins: gs.coins, hp: newHp, kills: gs.kills });
    haptic('error');
    playSound('hit');

    // Отбрасывание
    if (knockback && srcX !== undefined) {
      const dx = gs.player.x - srcX;
      const dy = gs.player.y - srcY;
      const d = Math.hypot(dx, dy) || 1;
      const nx = gs.player.x + (dx / d) * knockback;
      const ny = gs.player.y + (dy / d) * knockback;
      const half = PLAYER_SIZE / 2 - 4;
      if (!checkCollision(worldRef.current.map, nx, gs.player.y, half)) gs.player.x = nx;
      if (!checkCollision(worldRef.current.map, gs.player.x, ny, half)) gs.player.y = ny;
    }

    // Смерть
    if (newHp <= 0) {
      const loseCoins = Math.min(5, gs.coins);
      gs.coins -= loseCoins;
      gs.hp = MAX_HP;
      gs.player.x = Math.floor(MAP_W / 2) * TILE + TILE / 2;
      gs.player.y = Math.floor(MAP_H / 2) * TILE + TILE / 2;
      gs.invulnUntil = Date.now() + RESPAWN_INVULN_MS;
      setHud({ coins: gs.coins, hp: MAX_HP, kills: gs.kills });
      playSound('death');
      haptic('error');
      Alert.alert('💀 Ты погиб', `Возвращён в центр. Потеряно монет: ${loseCoins}`);
    }
  };

  // Атака игрока
  const handleAttack = () => {
    if (!attackReady) return;
    setAttackReady(false);

    // Визуал
    attackAnim.setValue(1);
    attackScaleAnim.setValue(0.5);
    Animated.parallel([
      Animated.timing(attackAnim, { toValue: 0, duration: 300, useNativeDriver: true }),
      Animated.timing(attackScaleAnim, { toValue: 1.3, duration: 300, useNativeDriver: true }),
    ]).start();

    const gs = gameStateRef.current;
    const world = worldRef.current;
    if (!world) {
      setTimeout(() => { if (mountedRef.current) setAttackReady(true); }, PLAYER_ATTACK.cooldown);
      return;
    }

    let hits = 0;
    let kills = 0;

    for (const e of world.enemies) {
      if (e.hp <= 0) continue;
      const cfg = ENEMY_TYPES[e.type];
      const dx = e.x - gs.player.x;
      const dy = e.y - gs.player.y;
      const dist = Math.hypot(dx, dy);

      if (dist < PLAYER_ATTACK.range + cfg.size / 2) {
        e.hp -= PLAYER_ATTACK.damage;
        e.aggro = true; // раненый становится злым
        hits++;

        if (e.hp <= 0) {
          gs.coins += cfg.coins;
          gs.kills += 1;
          kills++;
        }
      }
    }

    if (hits > 0) {
      setHud({ coins: gs.coins, hp: gs.hp, kills: gs.kills });
      setMapVersion(v => v + 1);
      playSound(kills > 0 ? 'kill' : 'attack');
      haptic(kills > 0 ? 'success' : 'medium');
    }

    setTimeout(() => {
      if (mountedRef.current) setAttackReady(true);
    }, PLAYER_ATTACK.cooldown);
  };

  // Игровой цикл
  useEffect(() => {
    if (loading || screenSize.w === 0 || !worldRef.current) return;

    const tick = now => {
      if (!mountedRef.current) return;
      if (lastTimeRef.current < 0) {
        lastTimeRef.current = now;
        rafRef.current = requestAnimationFrame(tick);
        return;
      }
      const dt = Math.min((now - lastTimeRef.current) / 1000, 0.1);
      lastTimeRef.current = now;
      globalT.current += dt;

      const gs = gameStateRef.current;
      const world = worldRef.current;
      if (!world) { rafRef.current = requestAnimationFrame(tick); return; }

      // Игрок
      const vx = joystickRef.current.x * PLAYER_SPEED;
      const vy = joystickRef.current.y * PLAYER_SPEED;
      const half = PLAYER_SIZE / 2 - 4;
      const nx = gs.player.x + vx * dt;
      const ny = gs.player.y + vy * dt;
      if (!checkCollision(world.map, nx, gs.player.y, half)) gs.player.x = nx;
      if (!checkCollision(world.map, gs.player.x, ny, half)) gs.player.y = ny;

      playerAnim.setValue({
        x: gs.player.x - PLAYER_WRAPPER / 2,
        y: gs.player.y - PLAYER_WRAPPER / 2,
      });

      // Камера
      let camX = gs.player.x - screenSize.w / 2;
      let camY = gs.player.y - screenSize.h / 2;
      camX = Math.max(0, Math.min(camX, Math.max(0, WORLD_W - screenSize.w)));
      camY = Math.max(0, Math.min(camY, Math.max(0, WORLD_H - screenSize.h)));
      cameraAnim.setValue({ x: -camX, y: -camY });

      // Видимое окно
      const x0 = Math.max(0, Math.floor(camX / TILE) - 1);
      const x1 = Math.min(MAP_W, Math.ceil((camX + screenSize.w) / TILE) + 1);
      const y0 = Math.max(0, Math.floor(camY / TILE) - 1);
      const y1 = Math.min(MAP_H, Math.ceil((camY + screenSize.h) / TILE) + 1);
      const prev = visibleRef.current;
      if (x0 !== prev.x0 || x1 !== prev.x1 || y0 !== prev.y0 || y1 !== prev.y1) {
        const next = { x0, x1, y0, y1 };
        visibleRef.current = next;
        setVisible(next);
      }

      // Светофоры
      const isRed = phaseRef.current === 2;

      // Машины
      for (const car of world.cars) {
        if (isRed && isNearIntersection(car)) continue;
        car.x += car.vx * dt;
        car.y += car.vy * dt;
        if (car.x > WORLD_W + 60) car.x = -60;
        if (car.x < -60) car.x = WORLD_W + 60;
        if (car.y > WORLD_H + 60) car.y = -60;
        if (car.y < -60) car.y = WORLD_H + 60;
        car.anim.setValue({ x: car.x, y: car.y });

        const dx = (car.x + CAR_SIZE / 2) - gs.player.x;
        const dy = (car.y + CAR_SIZE / 2) - gs.player.y;
        if (Math.abs(dx) < 22 && Math.abs(dy) < 22) {
          applyDamage(15, car.x + CAR_SIZE / 2, car.y + CAR_SIZE / 2, 45);
        }
      }

      // Враги
      for (const e of world.enemies) {
        if (e.hp <= 0) continue;
        const cfg = ENEMY_TYPES[e.type];
        const eHalf = cfg.size / 2 - 4;

        const dx = gs.player.x - e.x;
        const dy = gs.player.y - e.y;
        const dist = Math.hypot(dx, dy);

        if (dist < cfg.aggro || e.aggro) {
          e.aggro = true;
          const sp = cfg.speed * dt;
          const ux = dx / (dist || 1), uy = dy / (dist || 1);
          const nEx = e.x + ux * sp;
          const nEy = e.y + uy * sp;
          if (!checkCollision(world.map, nEx, e.y, eHalf)) e.x = nEx;
          if (!checkCollision(world.map, e.x, nEy, eHalf)) e.y = nEy;
        } else {
          const t = globalT.current * 0.6 + e.phase;
          const amp = TILE * 1.2;
          const nEx = e.homeX + Math.cos(t) * amp;
          const nEy = e.homeY + Math.sin(t) * amp;
          if (!checkCollision(world.map, nEx, e.y, eHalf)) e.x = nEx;
          if (!checkCollision(world.map, e.x, nEy, eHalf)) e.y = nEy;
        }

        e.anim.setValue({ x: e.x - cfg.size / 2, y: e.y - cfg.size / 2 });

        if (dist < cfg.range && Date.now() - e.cooldown > cfg.cooldown) {
          e.cooldown = Date.now();
          applyDamage(cfg.damage, e.x, e.y, 30);
          const ux = -dx / (dist || 1), uy = -dy / (dist || 1);
          e.x += ux * 20;
          e.y += uy * 20;
        }
      }

      // NPC
      for (const npc of world.npcs) {
        const t = globalT.current * 0.5 + npc.phase;
        const amp = TILE * 0.7;
        npc.x = npc.homeX + Math.cos(t) * amp;
        npc.y = npc.homeY + Math.sin(t) * amp;
        npc.anim.setValue({ x: npc.x - 14, y: npc.y - 14 });
      }

      rafRef.current = requestAnimationFrame(tick);
    };
    lastTimeRef.current = -1;
    rafRef.current = requestAnimationFrame(tick);
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
  }, [loading, screenSize.w, screenSize.h, playerAnim, cameraAnim]);

  // Монеты, NPC, здания, миникарта
  useEffect(() => {
    if (loading) return;
    const id = setInterval(() => {
      if (!mountedRef.current) return;
      const gs = gameStateRef.current;
      const world = worldRef.current;
      if (!world) return;

      const tx = Math.floor(gs.player.x / TILE);
      const ty = Math.floor(gs.player.y / TILE);

      let collected = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const x = tx + dx, y = ty + dy;
          if (world.map[y]?.[x] === T.COIN) {
            world.map[y][x] = T.GRASS;
            collected++;
          }
        }
      if (collected > 0) {
        gs.coins += collected;
        setHud({ coins: gs.coins, hp: gs.hp, kills: gs.kills });
        setMapVersion(v => v + 1);
        haptic('light');
        playSound('coin');
      }

      setMinimapPos({
        x: gs.player.x, y: gs.player.y,
        enemies: world.enemies.filter(e => e.hp > 0),
      });

      const nb = findNearBuilding(gs.player, world.structures);
      setNearBuilding(nb);

      const now = Date.now();
      if (now - gs.lastNpcTalk > 3000) {
        let found = false;
        for (let dy = -1; dy <= 1 && !found; dy++)
          for (let dx = -1; dx <= 1 && !found; dx++) {
            const x = tx + dx, y = ty + dy;
            if (world.map[y]?.[x] === T.NPC) {
              const npcId = `${x}_${y}`;
              if (!gs.npcsTalked.has(npcId)) {
                gs.npcsTalked.add(npcId);
                gs.lastNpcTalk = now;
                const q = gs.npcQuests[npcId];
                if (q === 'done') {
                  const lines = ['Привет ещё раз! 👋', 'Спасибо за помощь!', 'Как путь? 🗺️'];
                  setDialog({ text: lines[Math.floor(Math.random() * lines.length)] });
                } else if (q === 'pending') {
                  if (gs.coins >= 3) {
                    gs.coins = gs.coins - 3 + 5;
                    gs.npcQuests[npcId] = 'done';
                    setHud({ coins: gs.coins, hp: gs.hp, kills: gs.kills });
                    haptic('success');
                    playSound('quest');
                    setDialog({ text: 'Отлично! Вот награда: +5 монет (итого +2) 🎉' });
                  } else {
                    setDialog({ text: `Ты ещё не нашёл 3 монеты. У тебя ${gs.coins}.` });
                  }
                } else {
                  gs.npcQuests[npcId] = 'pending';
                  setDialog({ text: 'Привет, путник! Принеси 3 монеты — дам 5 🪙' });
                }
                setTimeout(() => { if (mountedRef.current) setDialog(null); }, 3200);
                found = true;
              }
            }
          }
      }
    }, 150);
    return () => clearInterval(id);
  }, [loading]);

  // Джойстик
  const joystickPan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: () => { setShowHint(false); joystickKnob.setValue({ x: 0, y: 0 }); },
    onPanResponderMove: (_, g) => {
      const dx = g.dx, dy = g.dy;
      const dist = Math.hypot(dx, dy);
      let px = dx, py = dy;
      if (dist > JOYSTICK_RADIUS) {
        px = (dx / dist) * JOYSTICK_RADIUS;
        py = (dy / dist) * JOYSTICK_RADIUS;
      }
      joystickKnob.setValue({ x: px, y: py });
      const nx = px / JOYSTICK_RADIUS, ny = py / JOYSTICK_RADIUS;
      const dz = 0.15;
      joystickRef.current.x = Math.abs(nx) < dz ? 0 : nx;
      joystickRef.current.y = Math.abs(ny) < dz ? 0 : ny;
    },
    onPanResponderRelease: () => {
      joystickKnob.setValue({ x: 0, y: 0 });
      joystickRef.current.x = 0; joystickRef.current.y = 0;
    },
    onPanResponderTerminate: () => {
      joystickKnob.setValue({ x: 0, y: 0 });
      joystickRef.current.x = 0; joystickRef.current.y = 0;
    },
  })).current;

  const enterBuilding = () => {
    if (!nearBuilding) return;
    haptic('medium');
    playSound('enter');
    setOpenBuilding(nearBuilding);
  };

  const handleInteriorAction = (b, a) => {
    const gs = gameStateRef.current;
    const cost = a.cost || 0;
    if (gs.coins < cost) return;
    gs.coins -= cost;

    if (a.id === 'heal') {
      gs.hp = MAX_HP;
      haptic('success');
      Alert.alert('🏥 Больница', 'Здоровье восстановлено до 100!');
    } else if (a.id === 'learn') {
      haptic('light');
      Alert.alert('🏫 Урок', HINTS[Math.floor(Math.random() * HINTS.length)]);
    } else if (a.id === 'coffee') {
      haptic('light');
      Alert.alert('☕ Кафе', 'Кофе выпит. Чувствуешь прилив сил!');
    } else if (a.id === 'deal') {
      gs.coins += 5;
      haptic('success');
      Alert.alert('🛒 Магазин', 'Обмен прошёл! Получил 5 монет.');
    }

    setHud({ coins: gs.coins, hp: gs.hp, kills: gs.kills });
    setOpenBuilding(null);
  };

  const resetGame = () => {
    Alert.alert('Новая игра?', 'Весь прогресс будет удалён.', [
      { text: 'Отмена', style: 'cancel' },
      { text: 'Начать заново', style: 'destructive', onPress: async () => {
        await AsyncStorage.removeItem(SAVE_KEY).catch(() => {});
        const seed = (Date.now() & 0xffffffff) >>> 0;
        const world = generateWorld(seed);
        worldRef.current = world;
        const cx = Math.floor(MAP_W / 2) * TILE + TILE / 2;
        const cy = Math.floor(MAP_H / 2) * TILE + TILE / 2;
        gameStateRef.current = {
          player: { x: cx, y: cy }, coins: 0, hp: MAX_HP, kills: 0,
          npcQuests: {}, npcsTalked: new Set(), lastNpcTalk: 0,
          lastHitAt: 0, invulnUntil: 0,
        };
        setHud({ coins: 0, hp: MAX_HP, kills: 0 });
        setMapVersion(v => v + 1);
        setDialog(null);
        setShowHint(true);
      }},
    ]);
  };

  const renderTiles = () => {
    const world = worldRef.current;
    if (!world) return null;
    const out = [];
    for (let y = visible.y0; y < visible.y1; y++) {
      const row = world.map[y];
      if (!row) continue;
      for (let x = visible.x0; x < visible.x1; x++) {
        out.push(<Tile key={`${x}-${y}`} x={x} y={y} tile={row[x]} />);
      }
    }
    return out;
  };

  return (
    <View style={styles.root} onLayout={e => {
      const { width, height } = e.nativeEvent.layout;
      setScreenSize({ w: width, h: height });
    }}>
      <StatusBar hidden />
      {loading ? (
        <View style={styles.loading}><Text style={styles.loadingText}>Генерация мира…</Text></View>
      ) : (
        <>
          <Animated.View
            key={`world-${mapVersion}`}
            pointerEvents="none"
            style={[styles.world, {
              width: WORLD_W, height: WORLD_H,
              transform: [{ translateX: cameraAnim.x }, { translateY: cameraAnim.y }],
            }]}
          >
            {renderTiles()}
            {worldRef.current?.structures.map(s => <Structure key={s.id} s={s} />)}
            {worldRef.current?.trafficLights && (
              <TrafficLightsLayer lights={worldRef.current.trafficLights} phase={phase} />
            )}

            {worldRef.current?.cars.map(c => (
              <Animated.View key={c.id} style={{
                position: 'absolute', left: 0, top: 0,
                width: CAR_SIZE, height: CAR_SIZE,
                transform: [{ translateX: c.anim.x }, { translateY: c.anim.y }],
              }}>
                <CarSprite color={c.color} />
              </Animated.View>
            ))}

            {worldRef.current?.npcs.map(n => (
              <Animated.View key={n.id} style={{
                position: 'absolute', left: 0, top: 0,
                width: 28, height: 28,
                transform: [{ translateX: n.anim.x }, { translateY: n.anim.y }],
              }}>
                <NpcSprite />
              </Animated.View>
            ))}

            {worldRef.current?.enemies.filter(e => e.hp > 0).map(e => {
              const cfg = ENEMY_TYPES[e.type];
              return (
                <Animated.View key={e.id} style={{
                  position: 'absolute', left: 0, top: 0,
                  width: cfg.size, height: cfg.size,
                  transform: [{ translateX: e.anim.x }, { translateY: e.anim.y }],
                }}>
                  <EnemySprite type={e.type} size={cfg.size} />
                  {e.hp < e.maxHp && (
                    <View style={{
                      position: 'absolute', top: -10, left: 0, right: 0,
                      height: 5, backgroundColor: 'rgba(0,0,0,0.7)',
                      borderRadius: 3, overflow: 'hidden',
                    }}>
                      <View style={{
                        width: `${(e.hp / e.maxHp) * 100}%`,
                        height: '100%',
                        backgroundColor: e.hp / e.maxHp > 0.5
                          ? '#10b981' : e.hp / e.maxHp > 0.25 ? '#f59e0b' : '#ef4444',
                      }} />
                    </View>
                  )}
                </Animated.View>
              );
            })}

            <Animated.View style={{
              position: 'absolute', left: 0, top: 0,
              width: PLAYER_WRAPPER, height: PLAYER_WRAPPER,
              alignItems: 'center', justifyContent: 'center',
              transform: [
                { translateX: playerAnim.x },
                { translateY: playerAnim.y },
              ],
            }}>
              <Animated.View style={{
                position: 'absolute',
                width: 100, height: 100, borderRadius: 50,
                borderWidth: 5, borderColor: '#fbbf24',
                opacity: attackAnim,
                transform: [{ scale: attackScaleAnim }],
              }} />
              <PlayerSprite />
            </Animated.View>
          </Animated.View>

          {/* Флеш урона */}
          <Animated.View pointerEvents="none" style={{
            position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
            backgroundColor: '#ef4444',
            opacity: damageFlash,
            zIndex: 50,
          }} />

          {/* HUD слева */}
          <SafeAreaView style={styles.hudTop} edges={['top', 'left']} pointerEvents="box-none">
            <View style={styles.hudCard}>
              <Text style={styles.hudLabel}>🪙 Монеты</Text>
              <Text style={styles.hudValue}>{hud.coins}</Text>
            </View>
            <HpBar hp={hud.hp} />
            <View style={styles.hudCard}>
              <Text style={styles.hudLabel}>⚔️ Убийств</Text>
              <Text style={styles.hudValue}>{hud.kills}</Text>
            </View>
          </SafeAreaView>

          {/* HUD справа */}
          <SafeAreaView style={styles.hudTopRight} edges={['top', 'right']} pointerEvents="box-none">
            <View style={styles.minimapCard}>
              <Minimap
                structures={worldRef.current?.structures || []}
                playerX={minimapPos.x} playerY={minimapPos.y}
                enemies={minimapPos.enemies || []}
              />
            </View>
            <TouchableOpacity style={styles.resetBtn} onPress={resetGame}>
              <Ionicons name="refresh" size={20} color="#fff" />
            </TouchableOpacity>
          </SafeAreaView>

          {dialog && (
            <View style={styles.dialogBox} pointerEvents="none">
              <Text style={styles.dialogText}>{dialog.text}</Text>
            </View>
          )}

          {nearBuilding && (
            <TouchableOpacity style={[styles.enterBtn, {
              bottom: insets.bottom + 160, right: 30,
            }]} onPress={enterBuilding}>
              <Ionicons name="enter-outline" size={20} color="#fff" />
              <Text style={styles.enterBtnText}>Войти в {nearBuilding.label}</Text>
            </TouchableOpacity>
          )}

          {showHint && (
            <View style={styles.hintBox} pointerEvents="none">
              <Text style={styles.hintText}>
                Джойстик — движение. Кнопка ⚡ — атака. Осторожно: враги!
              </Text>
            </View>
          )}

          {/* Джойстик */}
          <View style={[styles.joystickBase, {
            bottom: insets.bottom + 30, left: 30,
          }]} {...joystickPan.panHandlers}>
            <Animated.View style={[styles.joystickKnob, {
              transform: [{ translateX: joystickKnob.x }, { translateY: joystickKnob.y }],
            }]} />
          </View>

          {/* Кнопка атаки */}
          <TouchableOpacity
            style={[styles.attackBtn, {
              bottom: insets.bottom + 30, right: 30,
              opacity: attackReady ? 1 : 0.5,
            }]}
            onPress={handleAttack}
            disabled={!attackReady}
            accessibilityLabel="Атака"
          >
            <Ionicons name="flash" size={38} color="#fff" />
          </TouchableOpacity>

          <InteriorModal
            building={openBuilding} coins={hud.coins} hp={hud.hp}
            onClose={() => setOpenBuilding(null)}
            onAction={handleInteriorAction}
          />
        </>
      )}
    </View>
  );
}

export default function App() {
  return <SafeAreaProvider><Game /></SafeAreaProvider>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#65a30d', overflow: 'hidden' },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  loadingText: { color: '#fff', fontSize: 18, fontWeight: '700' },
  world: { position: 'absolute', left: 0, top: 0 },

  hudTop: { position: 'absolute', top: 0, left: 0, padding: 12, gap: 8 },
  hudCard: {
    backgroundColor: 'rgba(0,0,0,0.7)', borderRadius: 12,
    paddingHorizontal: 12, paddingVertical: 8, minWidth: 110,
  },
  hudLabel: { color: '#fff', fontSize: 11, fontWeight: '700' },
  hudValue: { color: '#fff', fontSize: 18, fontWeight: '900', marginTop: 2 },

  hpWrap: {
    backgroundColor: 'rgba(0,0,0,0.7)', borderRadius: 12,
    paddingHorizontal: 12, paddingVertical: 8, minWidth: 160,
  },
  hpLabelRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  hpLabel: { color: '#fff', fontSize: 11, fontWeight: '700' },
  hpValue: { color: '#fff', fontSize: 11, fontWeight: '700' },
  hpBg: { height: 8, backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: 4, overflow: 'hidden' },
  hpFill: { height: '100%', borderRadius: 4 },

  hudTopRight: { position: 'absolute', top: 0, right: 0, padding: 12, gap: 8, alignItems: 'flex-end' },
  minimapCard: {
    backgroundColor: 'rgba(0,0,0,0.7)', borderRadius: 10, padding: 6,
    borderWidth: 2, borderColor: 'rgba(255,255,255,0.4)',
  },
  resetBtn: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.7)',
    alignItems: 'center', justifyContent: 'center',
  },

  dialogBox: {
    position: 'absolute', top: 145, left: 20, right: 20,
    backgroundColor: 'rgba(0,0,0,0.9)', borderRadius: 16, padding: 16,
  },
  dialogText: {
    color: '#fff', fontSize: 16, fontWeight: '600',
    textAlign: 'center', lineHeight: 22,
  },

  enterBtn: {
    position: 'absolute', flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: '#2563eb', paddingHorizontal: 14, paddingVertical: 10,
    borderRadius: 22, elevation: 6,
    shadowColor: '#000', shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.4, shadowRadius: 5,
  },
  enterBtnText: { color: '#fff', fontWeight: '900', fontSize: 13 },

  hintBox: {
    position: 'absolute', bottom: 210, left: 30, right: 30,
    backgroundColor: 'rgba(0,0,0,0.7)', borderRadius: 12,
    padding: 10, alignItems: 'center',
  },
  hintText: { color: '#fff', fontSize: 13, fontWeight: '600', textAlign: 'center' },

  joystickBase: {
    position: 'absolute', width: 140, height: 140, borderRadius: 70,
    backgroundColor: 'rgba(0,0,0,0.3)',
    alignItems: 'center', justifyContent: 'center',
  },
  joystickKnob: {
    width: 60, height: 60, borderRadius: 30,
    backgroundColor: 'rgba(255,255,255,0.85)',
  },

  attackBtn: {
    position: 'absolute',
    width: 88, height: 88, borderRadius: 44,
    backgroundColor: '#ef4444',
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 4, borderColor: '#fff',
    elevation: 8,
    shadowColor: '#000', shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4, shadowRadius: 6,
  },

  modalBackdrop: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.75)',
    alignItems: 'center', justifyContent: 'center', padding: 20,
  },
  modalCard: {
    backgroundColor: '#1e293b', borderRadius: 24, padding: 24,
    width: '100%', maxWidth: 380, alignItems: 'center',
    borderWidth: 2, borderColor: 'rgba(255,255,255,0.1)',
  },
  modalEmoji: { fontSize: 64, marginBottom: 8 },
  modalTitle: { fontSize: 22, fontWeight: '900', color: '#fff', marginBottom: 6 },
  modalDesc: { fontSize: 14, color: '#cbd5e1', textAlign: 'center', marginBottom: 14, lineHeight: 20 },
  modalCoins: { fontSize: 14, fontWeight: '700', color: '#fbbf24', marginBottom: 18 },
  modalAction: {
    backgroundColor: '#2563eb', paddingVertical: 14, paddingHorizontal: 20,
    borderRadius: 14, marginBottom: 10, width: '100%', alignItems: 'center',
  },
  modalActionText: { color: '#fff', fontWeight: '900', fontSize: 15 },
  modalClose: { paddingVertical: 12, paddingHorizontal: 20, marginTop: 6 },
  modalCloseText: { color: '#94a3b8', fontWeight: '700', fontSize: 15 },
});