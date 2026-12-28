import type { RunStats } from "@/lib/gm/engine"
import type { GameRecord } from "@/lib/gm/data"

export const PRACTICE_SECONDS = 40

export interface DailyChallenge {
  id: string
  title: string
  objective: string
  level: number
  seconds: number
  goalScore: number
  item: "boars" | "diamonds" | "largeGold"
  itemGoal: number
}

export const CHALLENGES: DailyChallenge[] = [
  { id: "pig-hunter", title: "Pig Hunter", objective: "Score at least 3,000 points and catch at least 3 wild boars.", level: 5, seconds: 60, goalScore: 3000, item: "boars", itemGoal: 3 },
  { id: "diamond-fever", title: "Diamond Fever", objective: "Score at least 4,000 points and collect at least 3 diamonds.", level: 6, seconds: 60, goalScore: 4000, item: "diamonds", itemGoal: 3 },
  { id: "wild-treasure", title: "Wild Treasure", objective: "Score at least 4,000 points and catch at least 2 wild boars.", level: 5, seconds: 60, goalScore: 4000, item: "boars", itemGoal: 2 },
  { id: "boar-champion", title: "Boar Champion", objective: "Score at least 5,000 points and catch at least 3 wild boars.", level: 6, seconds: 60, goalScore: 5000, item: "boars", itemGoal: 3 },
  { id: "diamond-master", title: "Diamond Master", objective: "Score at least 3,000 points and collect at least 4 diamonds.", level: 7, seconds: 60, goalScore: 3000, item: "diamonds", itemGoal: 4 },
  { id: "golden-hunter", title: "Golden Hunter", objective: "Score at least 6,000 points and collect at least 3 large gold nuggets.", level: 6, seconds: 60, goalScore: 6000, item: "largeGold", itemGoal: 3 },
  { id: "treasure-master", title: "Treasure Master", objective: "Score at least 5,000 points and collect at least 5 diamonds.", level: 8, seconds: 60, goalScore: 5000, item: "diamonds", itemGoal: 5 },
]

export function dayKey(date = new Date()): string {
  const local = new Date(date.getTime() + 7 * 3600000)
  return `${local.getUTCFullYear()}-${String(local.getUTCMonth() + 1).padStart(2, "0")}-${String(local.getUTCDate()).padStart(2, "0")}`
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
  const local = new Date(now.getTime() + 7 * 3600000)
  const next = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + 1) - 7 * 3600000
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
  const lifetimeGold = Math.max(0, Number(record.lifetime) || 0)
  const minerLevels = [
    { id: "chicken", title: "Chicken", threshold: 0 },
    { id: "rookie-miner", title: "Rookie Miner", threshold: 100_000 },
    { id: "apprentice-miner", title: "Apprentice Miner", threshold: 500_000 },
    { id: "skilled-miner", title: "Skilled Miner", threshold: 1_000_000 },
    { id: "expert-miner", title: "Expert Miner", threshold: 2_000_000 },
    { id: "gold-hunter", title: "Gold Hunter", threshold: 5_000_000 },
    { id: "master-miner", title: "Master Miner", threshold: 10_000_000 },
    { id: "elite-miner", title: "Elite Miner", threshold: 25_000_000 },
    { id: "legendary-miner", title: "Legendary Miner", threshold: 50_000_000 },
    { id: "immortal-miner", title: "Immortal Miner", threshold: 100_000_000 },
  ]
  return minerLevels.map((level) => ({
    id: level.id,
    title: level.title,
    requirement: level.threshold === 0 ? "Starting badge" : `${level.threshold.toLocaleString("en-US")} Gold`,
    earned: lifetimeGold >= level.threshold,
  }))
}
