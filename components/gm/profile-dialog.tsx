"use client"

import { formatScore, type GameRecord } from "@/lib/gm/data"
import { achievementsFor, badgesFor, streakOf, type ChallengeHistory } from "@/lib/gm/challenges"
import { cx, IconTrophy, StatTile } from "@/components/gm/ui"
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog"

export function ProfileDialog({
  open, onOpenChange, record, history, username,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  record: GameRecord
  history: ChallengeHistory
  username: string
}) {
  const achievements = achievementsFor(record, history)
  const badges = badgesFor(record)
  const earnedBadges = badges.filter((b) => b.earned).length
  const earnedAchievements = achievements.filter((a) => a.earned).length
  const nextBadge = badges.find((b) => !b.earned)
  const completedChallenges = Object.values(history.days).filter((d) => d.done).length
  const minerLevels = [
    { level: 1, title: "Chicken", threshold: 0 },
    { level: 2, title: "Rookie Miner", threshold: 100_000 },
    { level: 3, title: "Apprentice Miner", threshold: 500_000 },
    { level: 4, title: "Skilled Miner", threshold: 1_000_000 },
    { level: 5, title: "Expert Miner", threshold: 2_000_000 },
    { level: 6, title: "Gold Hunter", threshold: 5_000_000 },
    { level: 7, title: "Master Miner", threshold: 10_000_000 },
    { level: 8, title: "Elite Miner", threshold: 25_000_000 },
    { level: 9, title: "Legendary Miner", threshold: 50_000_000 },
    { level: 10, title: "Immortal Miner", threshold: 100_000_000 },
  ]
  const lifetimeGold = Math.max(0, Number(record.lifetime) || 0)
  const minerLevel = [...minerLevels].reverse().find((item) => lifetimeGold >= item.threshold) || minerLevels[0]
  const nextMinerLevel = minerLevels.find((item) => item.level === minerLevel.level + 1)
  const levelProgress = nextMinerLevel
    ? Math.min(100, Math.max(0, ((lifetimeGold - minerLevel.threshold) / (nextMinerLevel.threshold - minerLevel.threshold)) * 100))
    : 100

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="gm-display text-2xl">Miner Profile</DialogTitle>
          <DialogDescription>{username}</DialogDescription>
        </DialogHeader>

        <section className="rounded-xl border-2 border-[color:var(--gm-line)] bg-secondary p-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-foreground/60">Miner Level · Level {minerLevel.level}</p>
              <p className="gm-display text-xl font-bold text-primary">{minerLevel.title}</p>
            </div>
            <p className="gm-nums text-right text-sm font-bold">{formatScore(lifetimeGold)} Gold</p>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-background">
            <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${levelProgress}%` }} />
          </div>
          <p className="mt-1.5 text-[11px] text-foreground/60">
            {nextMinerLevel ? `${formatScore(Math.max(0, nextMinerLevel.threshold - lifetimeGold))} Gold to Level ${nextMinerLevel.level} · ${nextMinerLevel.title}` : "Maximum Miner Level reached"}
          </p>
        </section>

        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl border-2 border-[color:var(--gm-line)] bg-secondary p-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-foreground/60">Personal best</p>
            <p className="gm-nums text-2xl font-bold text-primary">{formatScore(record.bestScore)}</p>
          </div>
          <div className="rounded-xl border-2 border-[color:var(--gm-line)] bg-secondary p-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-foreground/60">Highest level</p>
            <p className="gm-nums text-2xl font-bold">{record.bestLevel}</p>
          </div>
          <div className="rounded-xl border-2 border-[color:var(--gm-line)] bg-secondary p-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-foreground/60">Runs played</p>
            <p className="gm-nums text-2xl font-bold">{formatScore(record.games)}</p>
          </div>
          <div className="rounded-xl border-2 border-[color:var(--gm-line)] bg-secondary p-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-foreground/60">Total gold</p>
            <p className="gm-nums text-2xl font-bold">{formatScore(record.lifetime)}</p>
          </div>
        </div>

        <section>
          <h3 className="gm-display mb-1 text-base">Progress</h3>
          <p className="text-sm text-foreground/70">
            {earnedBadges} of {badges.length} badges · {earnedAchievements} of {achievements.length} achievements · {completedChallenges} challenges completed · {streakOf(history)} day streak
          </p>
          {nextBadge ? <p className="mt-1 text-xs text-foreground/55">Next badge: {nextBadge.title} ({nextBadge.requirement.toLowerCase()}).</p> : <p className="mt-1 text-xs text-foreground/55">All badges earned.</p>}
        </section>

        <section>
          <h3 className="gm-display mb-2 text-base">Badges</h3>
          <ul className="grid grid-cols-2 gap-2">
            {badges.map((badge) => (
              <li key={badge.id} className={cx("flex items-center gap-2 rounded-xl border-2 border-[color:var(--gm-line)] p-2", badge.earned ? "bg-secondary" : "opacity-50")}>
                <IconTrophy className={cx("h-5 w-5 shrink-0", badge.earned ? "text-primary" : "text-foreground/50")} />
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold">{badge.title}</p>
                  <p className="text-[10px] text-foreground/60">{badge.earned ? "Earned" : badge.requirement}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h3 className="gm-display mb-2 text-base">Achievements</h3>
          <ul className="flex flex-col">
            {achievements.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 border-b border-[color:var(--gm-line)] py-1.5 last:border-0">
                <div className="min-w-0">
                  <p className={cx("text-sm font-semibold", !a.earned && "text-foreground/55")}>{a.title}</p>
                  <p className="text-[11px] text-foreground/55">{a.description}</p>
                </div>
                <span className={cx("shrink-0 text-[10px] font-bold uppercase tracking-wide", a.earned ? "text-primary" : "text-foreground/40")}>
                  {a.earned ? "Earned" : "Locked"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </DialogContent>
    </Dialog>
  )
}
