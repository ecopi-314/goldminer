import type { RunStats } from "@/lib/gm/engine"
import type { GameRecord } from "@/lib/gm/data"

export const PRACTICE_SECONDS = 40

export interface DailyChallenge {
  id: string
  title: string
  objective: string
  level: number
  seconds: number
  goal: number
  unit: string
  progress: (stats: RunStats, score: number) => number
}

export const CHALLENGES: DailyChallenge[] = [
  { id: "gold-rush", title: "Gold Rush", objective: "Dig up 1,500 gold in 45 seconds.", level: 2, seconds: 45, goal: 1500, unit: "gold", progress: (_s, score) => score },
  { id: "diamond-hunter", title: "Diamond Hunter", objective: "Pull up 3 diamonds.", level: 6, seconds: 50, goal: 3, unit: "diamonds", progress: (s) => s.diamonds },
  { id: "clean-digger", title: "Clean Digger", objective: "Grab 6 gold nuggets and no more than 1 rock.", level: 3, seconds: 45, goal: 6, unit: "gold nuggets", progress: (s) => (s.rocks > 1 ? 0 : s.gold) },
  { id: "steady-hook", title: "Steady Hook", objective: "Land 8 grabs with at most 2 missed throws.", level: 3, seconds: 50, goal: 8, unit: "grabs", progress: (s) => (s.misses > 2 ? Math.min(s.grabs, 7) : s.grabs) },
  { id: "big-fish", title: "Big Gold", objective: "Pull up 3 large gold nuggets.", level: 4, seconds: 50, goal: 3, unit: "large gold", progress: (s) => s.largeGold },
  { id: "boar-wrangler", title: "Boar Wrangler", objective: "Catch 2 wild boars.", level: 5, seconds: 50, goal: 2, unit: "boars", progress: (s) => s.boars },
  { id: "light-fuse", title: "Light Fuse", objective: "Score 1,200 using one dynamite or fewer.", level: 4, seconds: 45, goal: 1200, unit: "gold", progress: (s, score) => (s.bombsUsed > 1 ? 0 : score) },
]

export function dayKey(date = new Date()): string {
  const local = new Date(date.getTime() + 7 * 3600000)\n  return `${local.getUTCFullYear()}-${String(local.getUTCMonth() + 1).padStart(2, "0")}-${String(local.getUTCDate()).padStart(2, "0")}`
}

function dayNumber(key: string): number {
  return Math.floor(Date.parse(`${key}T00:00:00Z`) / 86400000)
}

export function challengeFor(key = dayKey()): DailyChallenge {
  return CHALLENGES[((dayNumber(key) % CHALLENGES.length) + CHALLENGES.length) % CHALLENGES.length]
}

/** Everyone gets the same mine on the same day, which keeps challenge scores comparable. */
export function challengeSeed(key = dayKey()): number {
  return (dayNumber(key) * 2654435761) % 999983 + 1
}

export function msUntilNextChallenge(now = new Date()): number {
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)
  return Math.max(0, next - now.getTime())
}

export interface ChallengeDay {
  best: number
  done: boolean
  attempts: number
}

export interface ChallengeHistory {
  days: Record<string, ChallengeDay>
}

export interface Achievement {
  id: string
  title: string
  description: string
  earned: boolean
}

export interface Badge {
  id: string
  title: string
  requirement: string
  earned: boolean
}

export function streakOf(history: ChallengeHistory, today = dayKey()): number {
  let streak = 0
  let cursor = dayNumber(today)
  if (!history.days[today]?.done) cursor -= 1
  while (true) {
    const key = new Date(cursor * 86400000).toISOString().slice(0, 10)
    if (!history.days[key]?.done) break
    streak += 1
    cursor -= 1
  }
  return streak
}

export function achievementsFor(record: GameRecord, history: ChallengeHistory): Achievement[] {
  const completed = Object.values(history.days).filter((d) => d.done).length
  const streak = streakOf(history)
  return [
    { id: "first-dig", title: "First Dig", description: "Finish your first ranked run.", earned: record.games >= 1 },
    { id: "regular", title: "Regular Miner", description: "Finish 10 runs.", earned: record.games >= 10 },
    { id: "score-5k", title: "Five Thousand", description: "Reach a best score of 5,000.", earned: record.bestScore >= 5000 },
    { id: "score-20k", title: "Gold Baron", description: "Reach a best score of 20,000.", earned: record.bestScore >= 20000 },
    { id: "deep-5", title: "Going Deeper", description: "Clear level 5.", earned: record.bestLevel >= 5 },
    { id: "challenge-1", title: "Challenger", description: "Complete a daily challenge.", earned: completed >= 1 },
    { id: "challenge-streak", title: "On a Roll", description: "Complete challenges 3 days in a row.", earned: streak >= 3 },
  ]
}

export function badgesFor(record: GameRecord): Badge[] {
  return [
    { id: "bronze", title: "Bronze Pickaxe", requirement: "Clear level 3", earned: record.bestLevel >= 3 },
    { id: "silver", title: "Silver Pickaxe", requirement: "Clear level 7", earned: record.bestLevel >= 7 },
    { id: "gold", title: "Gold Pickaxe", requirement: "Clear level 12", earned: record.bestLevel >= 12 },
    { id: "diamond", title: "Diamond Pickaxe", requirement: "Clear level 20", earned: record.bestLevel >= 20 },
  ]
}
