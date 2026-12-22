"use client"

import { useEffect, useState } from "react"
import { api } from "@/lib/api"
import { formatScore } from "@/lib/gm/data"
import { challengeFor, dayKey, msUntilNextChallenge, streakOf, type ChallengeHistory } from "@/lib/gm/challenges"
import { Button, IconPlay } from "@/components/gm/ui"
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog"

type Row = { rank: number; username: string; score: number }

function timeLeftLabel(ms: number) {
  const hours = Math.floor(ms / 3600000)
  const minutes = Math.floor((ms % 3600000) / 60000)
  return `${hours}h ${minutes}m`
}

export function ChallengeDialog({
  open, onOpenChange, history, signedIn, onStart,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  history: ChallengeHistory
  signedIn: boolean
  onStart: () => void
}) {
  const today = dayKey()
  const challenge = challengeFor(today)
  const entry = history.days[today]
  const [rows, setRows] = useState<Row[] | null>(null)
  const [unavailable, setUnavailable] = useState(false)

  useEffect(() => {
    if (!open) return
    let active = true
    setRows(null)
    setUnavailable(false)
    api.get<{ leaderboard?: Row[] }>(`/api/goldminer/challenges/leaderboard?day=${today}&limit=20`)
      .then(({ data }) => { if (active) setRows(data.leaderboard || []) })
      .catch(() => { if (active) setUnavailable(true) })
    return () => { active = false }
  }, [open, today])

  const progressPct = entry ? Math.min(100, Math.round((entry.best / challenge.goal) * 100)) : 0

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="gm-display text-2xl">Daily Challenge</DialogTitle>
          <DialogDescription>Skill-based goals that change every day. Resets in {timeLeftLabel(msUntilNextChallenge())}.</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3 rounded-xl border-2 border-[color:var(--gm-line)] bg-secondary p-3">
          <div>
            <p className="gm-display text-xl">{challenge.title}</p>
            <p className="text-sm text-foreground/75">{challenge.objective}</p>
            <p className="mt-1 text-xs text-foreground/55">{challenge.seconds} seconds · same mine for every player today</p>
          </div>
          {entry ? (
            <div>
              <div className="flex justify-between text-xs font-semibold">
                <span>{entry.done ? "Completed" : "Best attempt"}</span>
                <span className="gm-nums">{formatScore(entry.best)} / {formatScore(challenge.goal)} {challenge.unit}</span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-card">
                <div className="h-full rounded-full bg-primary" style={{ width: `${progressPct}%` }} />
              </div>
            </div>
          ) : null}
          <p className="text-xs text-foreground/60">Streak: {streakOf(history)} day(s). Challenges are free, do not use your daily plays, and never require a payment.</p>
          <Button size="lg" className="w-full" onClick={onStart} disabled={!signedIn}>
            <IconPlay className="h-5 w-5" />
            {entry ? "Try again" : "Start challenge"}
          </Button>
          {!signedIn ? <p className="text-center text-xs text-foreground/60">Sign in with Pi to play and appear on the challenge leaderboard.</p> : null}
        </div>

        <div>
          <h3 className="gm-display mb-1 text-base">Challenge leaderboard</h3>
          <p className="mb-2 text-xs text-foreground/55">Separate from the main leaderboard. Ranked by challenge score, then earliest finish.</p>
          {unavailable ? (
            <p className="text-sm text-foreground/60">The challenge leaderboard is not available right now. Your attempts are still counted on your profile.</p>
          ) : rows === null ? (
            <p className="text-sm text-foreground/60">Loading…</p>
          ) : rows.length === 0 ? (
            <p className="text-sm text-foreground/60">No scores yet today. Be the first.</p>
          ) : (
            <ol className="flex flex-col">
              {rows.map((row) => (
                <li key={row.rank} className="flex items-center gap-3 border-b border-[color:var(--gm-line)] py-1.5 last:border-0">
                  <span className="gm-nums w-7 text-center text-sm font-bold text-foreground/60">#{row.rank}</span>
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">{row.username}</span>
                  <span className="gm-nums text-sm font-bold text-primary">{formatScore(row.score)}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
