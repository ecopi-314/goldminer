// Gold Miner — item model, level design and persistence helpers.

export type ItemKind =
  | "gold_small"
  | "gold_med"
  | "gold_large"
  | "diamond"
  | "rock_small"
  | "rock_med"
  | "rock_large"
  | "bag"
  | "boar"
  | "barrel"
  | "carrot"

export interface ItemSpec {
  label: string
  points: number
  pull: number // pixels per second while being pulled up
  r: number // collision radius
}

export const ITEM_SPEC: Record<ItemKind, ItemSpec> = {
  gold_small: { label: "Small gold", points: 105, pull: 190, r: 12 },
  gold_med: { label: "Medium gold", points: 310, pull: 108, r: 17 },
  gold_large: { label: "Large gold", points: 780, pull: 62, r: 24 },
  diamond: { label: "Diamond", points: 830, pull: 320, r: 11 },
  rock_small: { label: "Small rock", points: 11, pull: 90, r: 10 },
  rock_med: { label: "Medium rock", points: 22, pull: 62, r: 15 },
  rock_large: { label: "Large rock", points: 35, pull: 36, r: 21 },
  bag: { label: "Lucky bag", points: 0, pull: 160, r: 15 },
  boar: { label: "Wild boar", points: 40, pull: 132, r: 18 },
  barrel: { label: "Dynamite barrel", points: 0, pull: 90, r: 15 },
  carrot: { label: "Carrot", points: 35, pull: 240, r: 12 },
}

export interface MineItem {
  id: number
  kind: ItemKind
  x: number
  y: number
  r: number
  points: number
  pull: number
  vx: number // boars patrol horizontally
  minX: number
  maxX: number
  carries: boolean // boar carrying a diamond
  gone: boolean
}

/** Logical play field. The canvas is scaled to fit whatever room it gets. */
export const FIELD_W = 360
export const FIELD_H = 560
export const PIVOT_X = FIELD_W / 2
export const PIVOT_Y = 58
export const ROPE_MIN = 26
export const GROUND_Y = 84

export const DROP_SPEED = 620
export const EMPTY_PULL = 560
export const SWING_BASE = 1.45 // radians / second
export const SWING_MAX_ANGLE = 1.24 // radians from straight down
export const FAST_PULL_MULTIPLIER = 2.3
export const BLAST_RADIUS = 62
export const MINE_VALUE_TARGET_RATIO = 1.25

export interface LevelPlan {
  level: number
  target: number
  seconds: number
  dynamite: number
  minY: number
}

export function planFor(level: number): LevelPlan {
  const n = Math.max(1, Math.min(999, Math.floor(level)))
  return {
    level: n,
    target: 900 + Math.round(16000 * (1 - Math.exp(-(n - 1) / 16))),
    seconds: 75,
    dynamite: 3,
    minY: GROUND_Y + 34,
  }
}

/** Deterministic little RNG so a level layout can be rebuilt from a seed. */
export function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

let idSeed = 1
function nextId() {
  idSeed += 1
  return idSeed
}

function makeItem(kind: ItemKind, x: number, y: number, carries = false): MineItem {
  const spec = ITEM_SPEC[kind]
  return {
    id: nextId(),
    kind,
    x,
    y,
    r: spec.r,
    points: carries ? 870 : spec.points,
    pull: spec.pull,
    vx: 0,
    minX: 0,
    maxX: 0,
    carries,
    gone: false,
  }
}

/** Builds a fresh, non-overlapping mine layout for the given level. */
export function buildMine(level: number, seed: number, mode: "normal" | "challenge" = "normal"): MineItem[] {
  const plan = planFor(level)
  const rng = mulberry32(seed * 7919 + level * 104729)
  const items: MineItem[] = []

  const fits = (x: number, y: number, r: number, spacing = 12) => {
    if (x - r < 14 || x + r > FIELD_W - 14) return false
    if (y - r < plan.minY || y + r > FIELD_H - 20) return false
    for (const it of items) {
      const dx = it.x - x
      const dy = it.y - y
      if (Math.hypot(dx, dy) < it.r + r + spacing) return false
    }
    return true
  }

  const place = (kind: ItemKind, deepBias = 0, carries = false, maxTries = 90, spacing = 12) => {
    const r = ITEM_SPEC[kind].r
    for (let tries = 0; tries < maxTries; tries += 1) {
      const x = 20 + rng() * (FIELD_W - 40)
      const span = FIELD_H - 24 - plan.minY
      const t = deepBias > 0 ? plan.minY + span * (deepBias + rng() * (1 - deepBias)) : plan.minY + rng() * span
      if (fits(x, t, r, spacing)) {
        items.push(makeItem(kind, x, t, carries))
        return true
      }
    }
    return false
  }

  // Daily Mining Championship has its own deterministic collectible layout.
  // The normal game keeps the original level-based spawn formulas unchanged.
  const isChallenge = mode === "challenge"
  const smalls = isChallenge ? 6 : 5 + Math.round(rng() * 2)
  const mediums = isChallenge ? 5 : 3 + Math.min(3, Math.floor(level / 2))
  const larges = isChallenge ? 4 : 2 + Math.min(3, Math.floor(level / 3))
  const diamonds = isChallenge ? 5 : (level >= 4
    ? 1 + Math.min(9, Math.floor(level / 2))
    : 0)
  // Obstacles scale gradually with level to make later mines more demanding.
  // Add one small rock from the start, then increase medium/large rocks at
  // higher levels so the opening levels remain approachable.
  const smallRocks = 2 + Math.min(3, Math.floor(level * 0.75))
  const mediumRocks = 1 + Math.min(3, Math.floor(level / 3))
  const largeRocks = 1 + Math.min(3, Math.floor(level / 5))
  const bags = 1 + Math.min(2, Math.floor(level / 3))
  const barrels = Math.min(5, Math.floor(level / 2))
  const boars = isChallenge
    ? 3 + Math.floor(rng() * 2)
    : (level >= 3 ? 1 + Math.min(2, Math.floor((level - 3) / 3)) : 0)
  
  const spawnList: ItemKind[] = []

  for (let i = 0; i < smalls; i += 1) spawnList.push("gold_small")
  for (let i = 0; i < mediums; i += 1) spawnList.push("gold_med")
  for (let i = 0; i < larges; i += 1) spawnList.push("gold_large")
  for (let i = 0; i < diamonds; i += 1) spawnList.push("diamond")

  for (let i = 0; i < smallRocks; i += 1) spawnList.push("rock_small")
  for (let i = 0; i < mediumRocks; i += 1) spawnList.push("rock_med")
  for (let i = 0; i < largeRocks; i += 1) spawnList.push("rock_large")

  for (let i = 0; i < bags; i += 1) spawnList.push("bag")
  for (let i = 0; i < barrels; i += 1) spawnList.push("barrel")

  for (let i = spawnList.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1))
    const temp = spawnList[i]
    spawnList[i] = spawnList[j]
    spawnList[j] = temp
  }

  for (const kind of spawnList) {
    // Challenge maps use tighter spacing and more placement attempts so the
    // fixed objective inventory is not silently reduced by placement failures.
    place(kind, 0, false, isChallenge ? 700 : 90, isChallenge ? 4 : 12)
  }


  for (let i = 0; i < boars; i += 1) {
    const r = ITEM_SPEC.boar.r
    for (let tries = 0; tries < (isChallenge ? 900 : 60); tries += 1) {
      const y = plan.minY + 30 + rng() * (FIELD_H - 70 - plan.minY)
      const x = 60 + rng() * (FIELD_W - 120)
      if (fits(x, y, r, isChallenge ? 4 : 12)) {
        const boar = makeItem("boar", x, y, rng() < 0.45)
        boar.vx = rng() < 0.5 ? -26 - rng() * 16 : 26 + rng() * 16
        boar.minX = 24
        boar.maxX = FIELD_W - 24
        items.push(boar)
        break
      }
    }
  }

  // Keep the original shuffled placement for all planned objects. Only after
  // obstacles and special objects have had their normal chance to spawn do we
  // top up the mine's collectible value to 135% of the level target.
  const collectibleKinds: ItemKind[] = level >= 4
    ? ["gold_small", "gold_small", "gold_med", "gold_med", "gold_med", "gold_large", "gold_large", "diamond"]
    : ["gold_small", "gold_small", "gold_med", "gold_med", "gold_med", "gold_large", "gold_large"]
  const collectibleValue = () => items.reduce((total, item) => {
    if (item.kind === "gold_small" || item.kind === "gold_med" || item.kind === "gold_large" || item.kind === "diamond") {
      return total + item.points
    }
    return total
  }, 0)
  const requiredValue = Math.ceil(plan.target * MINE_VALUE_TARGET_RATIO)
  let currentValue = collectibleValue()
  let topUpCount = 0
  const maxTopUps = 160

  while (!isChallenge && currentValue < requiredValue && topUpCount < maxTopUps) {
    const kind = collectibleKinds[Math.floor(rng() * collectibleKinds.length)]
    if (place(kind, 0, false, 300, 1)) {
      currentValue += ITEM_SPEC[kind].points
    } else {
      // A failed placement means the remaining free area is becoming scarce.
      // Retry a few alternate collectible sizes before giving up.
      let placed = false
      for (let i = 0; i < collectibleKinds.length; i += 1) {
        const alternate = collectibleKinds[Math.floor(rng() * collectibleKinds.length)]
        if (place(alternate, 0, false, 420, 1)) {
          currentValue += ITEM_SPEC[alternate].points
          placed = true
          break
        }
      }
      if (!placed) break
    }
    topUpCount += 1
  }

  return items
}

export type BagOutcome = "bonus" | "power" | "carrot"

export function rollBag(rng: () => number): BagOutcome {
  const roll = rng()
  if (roll < 0.42) return "bonus"
  if (roll < 0.82) return "power"
  return "carrot"
}

export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${m}:${r < 10 ? "0" : ""}${r}`
}

export function formatScore(n: number): string {
  return Math.max(0, Math.round(n)).toLocaleString("en-US")
}

/* ---------------------------- saved records ---------------------------- */

export interface GameRecord {
  bestLevel: number
  bestScore: number
  games: number
  lifetime: number
}

export const EMPTY_RECORD: GameRecord = { bestLevel: 0, bestScore: 0, games: 0, lifetime: 0 }

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, Math.round(n)))
}

export function sanitizeRecord(blob: unknown): GameRecord {
  if (!blob || typeof blob !== "object" || Array.isArray(blob)) return { ...EMPTY_RECORD }
  const raw = blob as Record<string, unknown>
  return {
    bestLevel: clampNumber(raw.bestLevel, 0, 9999, 0),
    bestScore: clampNumber(raw.bestScore, 0, 99999999, 0),
    games: clampNumber(raw.games, 0, 99999999, 0),
    lifetime: clampNumber(raw.lifetime, 0, 999999999, 0),
  }
}
