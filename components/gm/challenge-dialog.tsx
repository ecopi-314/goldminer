"use client"

import { useEffect, useState } from "react"
import { api } from "@/lib/api"
import { formatScore } from "@/lib/gm/data"
import { challengeFor, dayKey, msUntilNextChallenge, streakOf, type ChallengeHistory } from "@/lib/gm/challenges"
import { Button, IconPlay } from "@/components/gm/ui"
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog"

type Row = { rank: number; username: string; score: number; itemCount: number }

function timeLeftLabel(ms: number) {
  const hours = Math.floor(ms / 3600000)
  const minutes = Math.floor((ms % 3600000) / 60000)
  return `${hours}h ${minutes}m`
}

export function ChallengeDialog({
  open, onOpenChange, history, signedIn, onStart, message,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  history: ChallengeHistory
  signedIn: boolean
  onStart: () => void
  message?: string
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

  const attemptsUsed = Math.min(3, entry?.attempts ?? 0)
  const attemptsLeft = Math.max(0, 3 - attemptsUsed)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="gm-display text-2xl">Daily Challenge</DialogTitle>
          <DialogDescription>Skill-based goals that change every day. Resets in {timeLeftLabel(msUntilNextChallenge())}.</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3 rounded-xl border-2 border-[color:var(--gm-line)] bg-secondary p-3">
          {message ? <p role="status" className="rounded-lg border border-primary/30 bg-card px-3 py-2 text-sm font-semibold text-foreground">{message}</p> : null}
          <div>
            <p className="gm-display text-xl">{challenge.title}</p>
            <p className="text-sm text-foreground/75">{challenge.objective}</p>
            <p className="mt-1 text-xs text-foreground/55">{challenge.seconds} seconds · same mine and seed for everyone today</p>
            <p className="mt-1 text-xs font-semibold text-primary">Prize: 1 Pi · 3 official attempts · Boosters disabled</p>
          </div>
          {entry ? (
            <div>
              <div className="flex justify-between text-xs font-semibold">
                <span>{entry.done ? "Completed · Best score" : "Best qualified score"}</span>
                <span className="gm-nums">{formatScore(entry.best)}</span>
              </div>
            </div>
          ) : null}
          <p className="text-xs text-foreground/60">Attempts remaining: {attemptsLeft}/3 · Streak: {streakOf(history)} day(s). Daily Challenge is separate from the main leaderboard and does not use your regular plays.</p>
          <Button size="lg" className="w-full" onClick={onStart} disabled={!signedIn || attemptsLeft <= 0}>
            <IconPlay className="h-5 w-5" />
            {attemptsLeft <= 0 ? "No attempts remaining" : entry ? "Try again" : "Start challenge"}
          </Button>
          {!signedIn ? <p className="text-center text-xs text-foreground/60">Sign in with Pi to play and appear on the challenge leaderboard.</p> : null}
        </div>

        <div>
          <h3 className="gm-display mb-1 text-base">Challenge leaderboard</h3>
          <div className="mb-1 flex justify-end gap-5 pr-1 text-[10px] font-bold uppercase tracking-wide text-foreground/50"><span className="w-16 text-center">{challenge.item === "boars" ? "Boars" : challenge.item === "diamonds" ? "Diamonds" : "Large gold"}</span><span className="w-20 text-right">Score</span></div>
          <p className="mb-2 text-xs text-foreground/55">Separate from the main leaderboard. Only verified eligible attempts count. Only qualified runs are ranked by Score (highest first); ties go to the earlier achievement.</p>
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
                  <span className="gm-nums w-16 text-center text-xs font-semibold text-foreground/75">{row.itemCount}/{challenge.itemGoal}</span>
                  <span className="gm-nums w-20 text-right text-sm font-bold text-primary">{formatScore(row.score)}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
