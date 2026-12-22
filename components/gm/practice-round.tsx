"use client"

import { useState } from "react"
import { GameScreen, type RoundResult } from "@/components/gm/game-screen"
import { Button, Card, GoldMinerLogo, IconPlay } from "@/components/gm/ui"
import { formatScore } from "@/lib/gm/data"
import { PRACTICE_SECONDS } from "@/lib/gm/challenges"

const noop = () => {}

export function PracticeRound({ onExit }: { onExit: () => void }) {
  const [phase, setPhase] = useState<"intro" | "play" | "done">("intro")
  const [round, setRound] = useState(0)
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1_000_000) + 1)
  const [result, setResult] = useState<RoundResult | null>(null)
  const [bombs, setBombs] = useState(3)

  const begin = () => {
    setSeed(Math.floor(Math.random() * 1_000_000) + 1)
    setBombs(3)
    setRound((value) => value + 1)
    setPhase("play")
  }

  if (phase === "play") {
    return (
      <GameScreen
        key={`${round}-${seed}`}
        level={1}
        carryScore={0}
        seed={seed}
        onCleared={noop}
        onFailed={noop}
        onQuit={onExit}
        goldMultiplier={1}
        onActivateGoldX2={noop}
        diamondMultiplier={1}
        onActivateDiamondX2={noop}
        bombsRemaining={bombs}
        onActivateBomb={noop}
        onUseBomb={() => setBombs((count) => Math.max(0, count - 1))}
        playMode="practice"
        roundOptions={{ seconds: PRACTICE_SECONDS }}
        onFinished={(finished) => {
          setResult(finished)
          setPhase("done")
        }}
      />
    )
  }

  return (
    <main className="gm-app-bg gm-safe-top gm-safe-bottom flex min-h-[100dvh] items-center justify-center px-4">
      <Card className="flex w-full max-w-md flex-col items-center gap-4 text-center">
        <GoldMinerLogo className="h-16 w-16" />
        {phase === "intro" ? (
          <>
            <div>
              <h1 className="gm-display text-3xl">Practice Round</h1>
              <p className="mt-1 text-sm text-foreground/70">{PRACTICE_SECONDS} seconds to learn the hook. No sign-in needed.</p>
            </div>
            <p className="rounded-xl border-2 border-[color:var(--gm-line)] bg-secondary px-3 py-2 text-xs text-foreground/75">
              Practice scores are not saved, do not appear on any leaderboard, and earn no rewards.
            </p>
            <Button size="lg" className="w-full" onClick={begin}>
              <IconPlay className="h-5 w-5" />
              Start practice
            </Button>
          </>
        ) : (
          <>
            <div>
              <h1 className="gm-display text-3xl">Time is up</h1>
              <p className="gm-nums mt-1 text-4xl font-bold text-primary">{formatScore(result?.score ?? 0)}</p>
              <p className="text-sm text-foreground/70">gold dug up in practice</p>
            </div>
            <p className="text-xs text-foreground/60">This score is for fun only and is not recorded.</p>
            <div className="flex w-full flex-col gap-2">
              <Button size="lg" className="w-full" onClick={begin}>Practice again</Button>
              <Button variant="outline" className="w-full" onClick={onExit}>Back</Button>
            </div>
          </>
        )}
        {phase === "intro" ? (
          <Button variant="outline" className="w-full" onClick={onExit}>Back</Button>
        ) : null}
      </Card>
    </main>
  )
}
