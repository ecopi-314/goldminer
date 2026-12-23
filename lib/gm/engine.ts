// Gold Miner simulation. Pure state + step, no React, no rendering.

import {
  BLAST_RADIUS,
  DROP_SPEED,
  EMPTY_PULL,
  FAST_PULL_MULTIPLIER,
  FIELD_H,
  FIELD_W,
  GROUND_Y,
  ITEM_SPEC,
  PIVOT_X,
  PIVOT_Y,
  ROPE_MIN,
  SWING_BASE,
  SWING_MAX_ANGLE,
  buildMine,
  mulberry32,
  planFor,
  rollBag,
  type ItemKind,
  type LevelPlan,
  type MineItem,
} from "./data"

export type Phase = "swing" | "drop" | "pull" | "recoil"
export type Status = "playing" | "cleared" | "over"

export interface Floater {
  x: number
  y: number
  life: number
  text: string
  tone: "gold" | "gem" | "bad" | "power"
}

export interface Spark {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  tone: "gold" | "gem" | "blast" | "smoke"
}

export type GameSoundEvent = "hook" | "gold" | "diamond" | "rock" | "boar" | "bag" | "bonus" | "power" | "carrot" | "bomb" | "barrel" | "victory" | "gameOver"

export interface RunStats {
  grabs: number
  gold: number
  largeGold: number
  diamonds: number
  rocks: number
  boars: number
  bags: number
  barrels: number
  misses: number
  bombsUsed: number
}

export function emptyRunStats(): RunStats {
  return { grabs: 0, gold: 0, largeGold: 0, diamonds: 0, rocks: 0, boars: 0, bags: 0, barrels: 0, misses: 0, bombsUsed: 0 }
}

export interface RoundOptions {
  seconds?: number
  target?: number
  /** Uses the isolated Daily Mining Championship item layout. */
  challenge?: boolean
}

export interface GameState {
  stats: RunStats
  plan: LevelPlan
  score: number
  goldMultiplier: number
  diamondMultiplier: number
  timeLeft: number
  dynamite: number
  baseDynamite: number
  boosterBombs: number
  fastPullTimeLeft: number
  soundEvents: GameSoundEvent[]
  angle: number
  dir: 1 | -1
  rope: number
  phase: Phase
  items: MineItem[]
  grabbed: MineItem | null
  floaters: Floater[]
  sparks: Spark[]
  shake: number
  status: Status
  seed: number
  rng: () => number
  banner: string | null
  bannerLife: number
}

export function createGame(level: number, seed: number, bombsRemaining = 3, options?: RoundOptions): GameState {
  const plan = { ...planFor(level), ...(options?.seconds ? { seconds: options.seconds } : {}), ...(options?.target ? { target: options.target } : {}) }
  return {
    stats: emptyRunStats(),
    plan,
    score: 0,
    goldMultiplier: 1,
    diamondMultiplier: 1,
    timeLeft: plan.seconds,
    dynamite: Math.max(0, Math.floor(bombsRemaining)),
    baseDynamite: Math.max(0, Math.floor(bombsRemaining)),
    boosterBombs: 0,
    fastPullTimeLeft: 0,
    soundEvents: [],
    angle: 0,
    dir: 1,
    rope: ROPE_MIN,
    phase: "swing",
    items: buildMine(level, seed, options?.challenge ? "challenge" : "normal"),
    grabbed: null,
    floaters: [],
    sparks: [],
    shake: 0,
    status: "playing",
    seed,
    rng: mulberry32(seed * 31 + level * 17),
    banner: null,
    bannerLife: 0,
  }
}

export function clawTip(s: GameState) {
  return {
    x: PIVOT_X + Math.sin(s.angle) * s.rope,
    y: PIVOT_Y + Math.cos(s.angle) * s.rope,
  }
}

function pushFloater(s: GameState, x: number, y: number, text: string, tone: Floater["tone"]) {
  s.floaters.push({ x, y, text, tone, life: 1 })
  if (s.floaters.length > 8) s.floaters.shift()
}

function burst(s: GameState, x: number, y: number, tone: Spark["tone"], count: number) {
  for (let i = 0; i < count; i += 1) {
    const a = s.rng() * Math.PI * 2
    const sp = 40 + s.rng() * 170
    s.sparks.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, life: 0.5 + s.rng() * 0.5, tone })
  }
  if (s.sparks.length > 140) s.sparks.splice(0, s.sparks.length - 140)
}

function emitSound(s: GameState, event: GameSoundEvent) {
  s.soundEvents.push(event)
}

/** Player pressed drop. */
export function dropHook(s: GameState) {
  if (s.status !== "playing" || s.phase !== "swing") return
  s.phase = "drop"
  emitSound(s, "hook")
}

/** Player pressed dynamite: blow up whatever the claw is dragging. */
export function throwDynamite(s: GameState) {
  if (s.status !== "playing") return
  if (s.dynamite <= 0) return
  if (s.phase !== "pull" || !s.grabbed) return
  const tip = clawTip(s)
  s.dynamite -= 1
  s.stats.bombsUsed += 1
  emitSound(s, "bomb")
  if (s.baseDynamite > 0) s.baseDynamite -= 1
  else if (s.boosterBombs > 0) s.boosterBombs -= 1
  s.grabbed.gone = true
  s.grabbed = null
  s.phase = "recoil"
  s.shake = Math.max(s.shake, 7)
  burst(s, tip.x, tip.y, "blast", 22)
  burst(s, tip.x, tip.y, "smoke", 10)
  pushFloater(s, tip.x, tip.y - 12, "Boom!", "bad")
}

function explodeBarrel(s: GameState, barrel: MineItem) {
  emitSound(s, "barrel")
  s.stats.barrels += 1
  barrel.gone = true
  s.shake = Math.max(s.shake, 12)
  burst(s, barrel.x, barrel.y, "blast", 30)
  burst(s, barrel.x, barrel.y, "smoke", 16)
  pushFloater(s, barrel.x, barrel.y - 18, "Barrel!", "bad")
  for (const it of s.items) {
    if (it.gone || it === barrel) continue
    if (Math.hypot(it.x - barrel.x, it.y - barrel.y) <= BLAST_RADIUS) {
      it.gone = true
      burst(s, it.x, it.y, "smoke", 4)
    }
  }
  if (s.grabbed) {
    s.grabbed.gone = true
    s.grabbed = null
  }
  s.phase = "recoil"
}

function collect(s: GameState, item: MineItem) {
  const tip = clawTip(s)
  s.stats.grabs += 1
  if (item.kind === "bag") {
    s.stats.bags += 1
  } else if (item.kind === "boar") {
    // A boar may carry a diamond. Count the captured animal and its cargo
    // independently so Boar Hunter progress is never lost.
    s.stats.boars += 1
    if (item.carries) s.stats.diamonds += 1
  } else if (item.kind === "diamond" || item.carries) {
    s.stats.diamonds += 1
  } else if (item.kind.startsWith("gold_")) {
    s.stats.gold += 1
    if (item.kind === "gold_large") s.stats.largeGold += 1
  } else if (item.kind.startsWith("rock_")) {
    s.stats.rocks += 1
  }
  if (item.kind === "bag") {
    emitSound(s, "bag")
    const outcome = rollBag(s.rng)
    if (outcome === "bonus") {
      emitSound(s, "bonus")
      const bonus = 150 + Math.round(s.rng() * 350)
      const earned = bonus * s.goldMultiplier
      s.score += earned
      pushFloater(s, tip.x, tip.y + 8, `+${earned}`, "gold")
      burst(s, tip.x, tip.y, "gold", 14)
    } else if (outcome === "power") {
      s.fastPullTimeLeft = Math.max(s.fastPullTimeLeft, 12)
      emitSound(s, "power")
      pushFloater(s, tip.x, tip.y + 8, "Fast pull 12s!", "power")
      burst(s, tip.x, tip.y, "gem", 14)
    } else {
      emitSound(s, "carrot")
      s.score += ITEM_SPEC.carrot.points
      pushFloater(s, tip.x, tip.y + 8, "A carrot...", "bad")
    }
    return
  }

  if (item.kind === "diamond" || item.carries) emitSound(s, "diamond")
  else if (item.kind.startsWith("gold_")) emitSound(s, "gold")
  else if (item.kind.startsWith("rock_")) emitSound(s, "rock")
  else if (item.kind === "boar") emitSound(s, "boar")

  const isGold = item.kind === "gold_small" || item.kind === "gold_med" || item.kind === "gold_large"
  const isDiamond = item.kind === "diamond" || item.carries
  const earned = item.points * (isGold ? s.goldMultiplier : isDiamond ? s.diamondMultiplier : 1)
  s.score += earned
  if (item.kind === "diamond" || item.kind === "gold_large" || item.carries) {
    s.shake = Math.max(s.shake, 5)
    burst(s, tip.x, tip.y, item.kind === "diamond" ? "gem" : "gold", 18)
    pushFloater(s, tip.x, tip.y + 8, `+${earned}`, item.kind === "diamond" ? "gem" : "gold")
  } else {
    pushFloater(s, tip.x, tip.y + 8, `+${earned}`, earned >= 100 ? "gold" : "bad")
  }
}

function pullSpeedFor(item: MineItem, fast: boolean) {
  return item.pull * (fast ? FAST_PULL_MULTIPLIER : 1)
}

const MAX_ROPE = FIELD_H - PIVOT_Y - 14

export function step(s: GameState, dtRaw: number) {
  const dt = Math.min(0.05, Math.max(0, dtRaw))
  if (dt === 0) return

  // effects always tick so explosions finish playing out
  for (const f of s.floaters) f.life -= dt * 0.9
  s.floaters = s.floaters.filter((f) => f.life > 0)
  for (const p of s.sparks) {
    p.x += p.vx * dt
    p.y += p.vy * dt
    p.vy += 320 * dt
    p.life -= dt
  }
  s.sparks = s.sparks.filter((p) => p.life > 0)
  if (s.shake > 0) s.shake = Math.max(0, s.shake - dt * 22)
  if (s.bannerLife > 0) {
    s.bannerLife -= dt
    if (s.bannerLife <= 0) s.banner = null
  }

  if (s.status !== "playing") return

  s.timeLeft -= dt
  if (s.fastPullTimeLeft > 0) s.fastPullTimeLeft = Math.max(0, s.fastPullTimeLeft - dt)

  // boars patrol
  for (const it of s.items) {
    if (it.gone || it.kind !== "boar" || it === s.grabbed) continue
    it.x += it.vx * dt
    if (it.x < it.minX) {
      it.x = it.minX
      it.vx = Math.abs(it.vx)
    } else if (it.x > it.maxX) {
      it.x = it.maxX
      it.vx = -Math.abs(it.vx)
    }
  }

  if (s.phase === "swing") {
    const speed = SWING_BASE
    s.angle += s.dir * speed * dt
    if (s.angle > SWING_MAX_ANGLE) {
      s.angle = SWING_MAX_ANGLE
      s.dir = -1
    } else if (s.angle < -SWING_MAX_ANGLE) {
      s.angle = -SWING_MAX_ANGLE
      s.dir = 1
    }
  } else if (s.phase === "drop") {
    s.rope += DROP_SPEED * dt
    const tip = clawTip(s)
    let hit: MineItem | null = null
    for (const it of s.items) {
      if (it.gone) continue
      if (Math.hypot(it.x - tip.x, it.y - tip.y) <= it.r + 9) {
        hit = it
        break
      }
    }
    if (hit) {
      if (hit.kind === "barrel") {
        explodeBarrel(s, hit)
      } else {
        s.grabbed = hit
        s.phase = "pull"
      }
    } else if (s.rope >= MAX_ROPE || tip.x < 6 || tip.x > FIELD_W - 6) {
      s.rope = Math.min(s.rope, MAX_ROPE)
      s.stats.misses += 1
      s.phase = "recoil"
    }
  } else if (s.phase === "pull") {
    const item = s.grabbed
    if (!item || item.gone) {
      s.grabbed = null
      s.phase = "recoil"
    } else {
      const fast = s.fastPullTimeLeft > 0
      s.rope -= pullSpeedFor(item, fast) * dt
      const tip = clawTip(s)
      item.x = tip.x
      item.y = tip.y + item.r * 0.35
      // dragged items can set off barrels
      for (const other of s.items) {
        if (other.gone || other === item || other.kind !== "barrel") continue
        if (Math.hypot(other.x - item.x, other.y - item.y) <= other.r + item.r) {
          explodeBarrel(s, other)
          break
        }
      }
      if (s.phase === "pull" && s.rope <= ROPE_MIN) {
        s.rope = ROPE_MIN
        
        item.gone = true
        collect(s, item)
        s.grabbed = null
        s.phase = "swing"
      }
    }
  } else if (s.phase === "recoil") {
    s.rope -= EMPTY_PULL * dt
    if (s.rope <= ROPE_MIN) {
      s.rope = ROPE_MIN
      s.phase = "swing"
    }
  }

  s.items = s.items.filter((it) => !it.gone || it === s.grabbed)

  // Reaching the target does not end the level early. Players keep mining
  // until the full timer expires, then the level result is decided.
  if (s.timeLeft <= 0) {
    s.timeLeft = 0
    s.status = s.score >= s.plan.target ? "cleared" : "over"
    if (s.status === "over") emitSound(s, "gameOver")
    if (s.status === "cleared") {
      s.banner = "Level Complete!"
      emitSound(s, "victory")
      s.bannerLife = 2
    }
  }
}

export const KIND_LABEL: Record<ItemKind, string> = {
  gold_small: ITEM_SPEC.gold_small.label,
  gold_med: ITEM_SPEC.gold_med.label,
  gold_large: ITEM_SPEC.gold_large.label,
  diamond: ITEM_SPEC.diamond.label,
  rock_small: ITEM_SPEC.rock_small.label,
  rock_med: ITEM_SPEC.rock_med.label,
  rock_large: ITEM_SPEC.rock_large.label,
  bag: ITEM_SPEC.bag.label,
  boar: ITEM_SPEC.boar.label,
  barrel: ITEM_SPEC.barrel.label,
  carrot: ITEM_SPEC.carrot.label,
}

export const FIELD = { W: FIELD_W, H: FIELD_H, GROUND_Y, PIVOT_X, PIVOT_Y }
