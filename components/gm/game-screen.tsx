"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { FIELD_H, FIELD_W, formatScore, formatTime } from "@/lib/gm/data"
import { createGame, dropHook, step, throwDynamite, type GameState, type RoundOptions, type RunStats } from "@/lib/gm/engine"

export interface RoundResult {
  score: number
  stats: RunStats
  bombsLeft: number
}
import { render } from "@/lib/gm/render"
import {
  isGameSoundEnabled,
  playGameSound,
  setGameSoundEnabled,
  unlockGameSound,
  startGameReel,
  stopGameReel,
} from "@/lib/gm/sound"
import { usePiAuth } from "@/contexts/pi-auth-context"
import {
  consumeBooster,
  getBoosterInventory,
  getRewardedAdStatus,
  logRewardedAd,
  GOLD_MINER_BOOSTERS,
  purchaseBooster,
  showRewardedBoosterAd,
  type GoldMinerBoosterType,
  type RewardedAdStatus,
} from "@/lib/pi-payment"
import {
  Button,
  IconArrowDown,
  IconArrowRight,
  IconBomb,
  IconClock,
  IconPause,
  IconLogOut,
  IconPlay,
  IconSparkle,
  IconTarget,
  ProgressBar,
  cx,
} from "@/components/gm/ui"

interface Snapshot {
  score: number
  target: number
  timeLeft: number
  dynamite: number
  fastPullTimeLeft: number
  goldMultiplier: number
  diamondMultiplier: number
  level: number
  canDrop: boolean
  hasLoad: boolean
  banner: string | null
  stats: RunStats
}

function snapshotOf(s: GameState): Snapshot {
  return {
    score: s.score,
    target: s.plan.target,
    timeLeft: s.timeLeft,
    dynamite: s.dynamite,
    fastPullTimeLeft: s.fastPullTimeLeft,
    goldMultiplier: s.goldMultiplier,
    diamondMultiplier: s.diamondMultiplier,
    level: s.plan.level,
    canDrop: s.phase === "swing" && s.status === "playing",
    hasLoad: s.phase === "pull" && !!s.grabbed,
    banner: s.banner,
    stats: { ...s.stats },
  }
}

export function GameScreen({
  level,
  carryScore,
  seed,
  onCleared,
  onFailed,
  onQuit,
  goldMultiplier,
  onActivateGoldX2,
  diamondMultiplier,
  onActivateDiamondX2,
  bombsRemaining,
  onActivateBomb,
  onUseBomb,
  playMode,
  roundOptions,
  challengeItem,
  challengeItemGoal,
  challengeTitle,
  challengeScoreGoal,
  onFinished,
}: {
  roundOptions?: RoundOptions
  challengeItem?: "boars" | "diamonds" | "largeGold"
  challengeItemGoal?: number
  challengeTitle?: string
  challengeScoreGoal?: number
  onFinished?: (result: RoundResult) => void
  level: number
  carryScore: number
  seed: number
  onCleared: (levelScore: number) => void
  onFailed: (levelScore: number) => void
  onQuit: () => void
  goldMultiplier: number
  onActivateGoldX2: () => void
  diamondMultiplier: number
  onActivateDiamondX2: () => void
  bombsRemaining: number
  onActivateBomb: () => void
  onUseBomb: () => void
  playMode: "ranked" | "casual" | "practice" | "challenge"
}) {
  const { sdk, accessToken, reauthenticate } = usePiAuth()
  const special = playMode === "practice" || playMode === "challenge"
  const roundOptionsRef = useRef(roundOptions)
  roundOptionsRef.current = roundOptions
  const finishedRef = useRef(onFinished)
  finishedRef.current = onFinished
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [selectedBooster, setSelectedBooster] = useState<GoldMinerBoosterType | null>(null)
  const [boosterBusy, setBoosterBusy] = useState<"ad" | "payment" | null>(null)
  const [boosterMessage, setBoosterMessage] = useState("")
  const [adStatus, setAdStatus] = useState<RewardedAdStatus | null>(null)
  const [soundOn, setSoundOn] = useState(() => isGameSoundEnabled())

  // Automatically dismiss booster notifications after six seconds.
  useEffect(() => {
    if (!boosterMessage) return
    const timeoutId = window.setTimeout(() => setBoosterMessage(""), 6000)
    return () => window.clearTimeout(timeoutId)
  }, [boosterMessage])
  const bombsRemainingRef = useRef(bombsRemaining)
  bombsRemainingRef.current = bombsRemaining
  const gameRef = useRef<GameState>(createGame(level, seed, bombsRemaining, roundOptions))
  const [hud, setHud] = useState<Snapshot>(() => snapshotOf(gameRef.current))
  const [paused, setPaused] = useState(false)
  const [showExitConfirm, setShowExitConfirm] = useState(false)
  const [outcome, setOutcome] = useState<"none" | "cleared" | "over">("none")
  const pausedRef = useRef(false)
  const doneRef = useRef(false)
  const clearedRef = useRef(onCleared)
  const failedRef = useRef(onFailed)

  clearedRef.current = onCleared
  failedRef.current = onFailed
  gameRef.current.goldMultiplier = goldMultiplier
  gameRef.current.diamondMultiplier = diamondMultiplier
  pausedRef.current = paused || outcome !== "none"

  useEffect(() => {
    if (!selectedBooster || !accessToken || playMode !== "ranked") return
    let cancelled = false
    setAdStatus(null)
    getRewardedAdStatus(accessToken)
      .then((status) => { if (!cancelled) setAdStatus(status) })
      .catch((error) => {
        if (!cancelled) setBoosterMessage(error instanceof Error ? error.message : "Unable to load daily ad limit.")
      })
    return () => { cancelled = true }
  }, [selectedBooster, accessToken, playMode])

  // fresh level whenever the level or seed changes
  useEffect(() => {
    gameRef.current = createGame(level, seed, bombsRemainingRef.current, roundOptionsRef.current)
    doneRef.current = false
    setOutcome("none")
    setPaused(false)
    gameRef.current.goldMultiplier = goldMultiplier
    gameRef.current.diamondMultiplier = diamondMultiplier
    setHud(snapshotOf(gameRef.current))
  }, [level, seed])

  const activateBooster = (type: GoldMinerBoosterType) => {
    if (type === "time_15s") {
      if (gameRef.current.status !== "playing") {
        throw new Error("You can only add time while a level is in progress.")
      }
      gameRef.current.timeLeft += 15
    } else if (type === "gold_x2") {
      if (goldMultiplier >= 2) {
        throw new Error("2× Gold Rewards is already active for this run.")
      }
      onActivateGoldX2()
    } else if (type === "diamond_x2") {
      if (level < 18) throw new Error("2× Diamond Rewards is available from Level 18.")
      if (diamondMultiplier >= 2) throw new Error("2× Diamond Rewards is already active for this level.")
      gameRef.current.diamondMultiplier = 2
      onActivateDiamondX2()
    } else if (type === "bomb_1") {
      gameRef.current.dynamite += 1
      gameRef.current.boosterBombs += 1
      onActivateBomb()
    } else if (type === "power_12s") {
      // Match the power outcome of a Lucky Bag: 12 seconds of faster pulling.
      gameRef.current.fastPullTimeLeft = Math.max(gameRef.current.fastPullTimeLeft, 12)
    }
    setHud(snapshotOf(gameRef.current))
    setBoosterMessage(`${GOLD_MINER_BOOSTERS[type].label} activated!`)
    setSelectedBooster(null)
    setPaused(false)
  }

  const watchAdForBooster = async () => {
    if (!selectedBooster || boosterBusy || !accessToken) return
    if (playMode === "ranked" && !adStatus) {
      setBoosterMessage("Daily ad limit is still loading. Please try again.")
      return
    }
    if (playMode === "ranked" && adStatus && adStatus.remaining <= 0) {
      setBoosterMessage("You have used all 6 free ads today. Please pay with Pi or come back tomorrow.")
      return
    }
    const type = selectedBooster
    setBoosterBusy("ad")
    setBoosterMessage("Loading rewarded ad…")
    try {
      // Pi SDK AD_REWARDED is the current client-side completion signal.
      const adResult = await showRewardedBoosterAd()
      setBoosterMessage("Recording rewarded ad…")
      // The backend re-checks the shared daily quota before recording the view.
      const updatedStatus = await logRewardedAd(accessToken, type, adResult.adId, playMode === "casual" ? "casual" : "ranked")
      if (playMode === "ranked") setAdStatus(updatedStatus)
      activateBooster(type)
    } catch (error) {
      setBoosterMessage(error instanceof Error ? error.message : "Rewarded ad was not completed.")
      try {
        const refreshed = await getRewardedAdStatus(accessToken)
        setAdStatus(refreshed)
      } catch {
        // Keep the previous status visible if the refresh also fails.
      }
    } finally {
      setBoosterBusy(null)
    }
  }

  const payForBooster = async () => {
    if (!selectedBooster || !sdk || !accessToken || boosterBusy) return
    const type = selectedBooster
    setBoosterBusy("payment")
    setBoosterMessage("Opening Pi payment…")
    try {
      // Refresh Pi authentication immediately before starting a new payment.
      // Pi.authenticate returns the current AccessToken; the context also updates
      // the shared API Authorization header and SDK state.
      setBoosterMessage("Verifying Pi account…")
      const freshAccessToken = await reauthenticate()

      // Recover a previously completed purchase if the app was interrupted
      // between Pi completion and the inventory-consume request.
      let inventory = await getBoosterInventory(freshAccessToken)
      if (inventory[type] < 1) {
        const freshSdk = { ...sdk, accessToken: freshAccessToken }
        await purchaseBooster(freshSdk, type)
        inventory = await getBoosterInventory(freshAccessToken)
      }
      if (inventory[type] < 1) {
        throw new Error("Payment completed, but Booster delivery is still pending. Please retry this button; you will not be charged again for the credited item.")
      }
      await consumeBooster(freshAccessToken, type)
      activateBooster(type)
    } catch (error) {
      setBoosterMessage(error instanceof Error ? error.message : "Pi payment failed.")
    } finally {
      setBoosterBusy(null)
    }
  }

  const goToNextLevel = useCallback(() => {
    const state = gameRef.current
    if (doneRef.current || state.status !== "playing" || state.score < state.plan.target) return
    doneRef.current = true
    state.status = "cleared"
    state.soundEvents.push("victory")
    state.timeLeft = Math.max(0, state.timeLeft)
    state.banner = "Level Complete!"
    state.bannerLife = 1.2
    setOutcome("cleared")
    setPaused(true)
    // Move on immediately; remaining time is intentionally not carried forward.
    clearedRef.current(state.score)
  }, [])

  const confirmExit = useCallback(() => {
    if (doneRef.current) return
    doneRef.current = true
    setShowExitConfirm(false)
    onQuit()
  }, [onQuit])

  /* --------------------------- animation loop --------------------------- */
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return

    let raf = 0
    let last = performance.now()
    let hudAt = 0
    let lastWholeSecond = Math.ceil(gameRef.current.timeLeft)

    const unlock = () => unlockGameSound()
    window.addEventListener("pointerdown", unlock, { once: true })
    window.addEventListener("keydown", unlock, { once: true })

    const resize = () => {
      const dpr = Math.min(2.5, window.devicePixelRatio || 1)
      const rect = canvas.getBoundingClientRect()
      if (rect.width === 0) return
      canvas.width = Math.round(rect.width * dpr)
      canvas.height = Math.round(rect.height * dpr)
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const s = gameRef.current

      if (!pausedRef.current) step(s, dt)

      // Drain engine sound events once so each gameplay event plays exactly once.
      if (s.soundEvents.length) {
        for (const event of s.soundEvents) playGameSound(event)
        s.soundEvents.length = 0
      }

      // Reproduce the old continuous rope/reel sound while pulling a load.
      if (!pausedRef.current && s.phase === "pull" && s.grabbed) {
        startGameReel(s.grabbed.pull < 90)
      } else {
        stopGameReel()
      }

      const wholeSecond = Math.ceil(s.timeLeft)
      if (!pausedRef.current && wholeSecond <= 10 && wholeSecond > 0 && wholeSecond !== lastWholeSecond) {
        playGameSound("tick")
      }
      lastWholeSecond = wholeSecond

      const scale = canvas.width / FIELD_W
      ctx.setTransform(scale, 0, 0, canvas.height / FIELD_H, 0, 0)
      render(ctx, s, now / 1000)

      if (now - hudAt > 90) {
        hudAt = now
        setHud(snapshotOf(s))
      }

      if (!doneRef.current && s.status !== "playing") {
        doneRef.current = true
        if (special) {
          setOutcome("over")
          window.setTimeout(() => finishedRef.current?.({ score: s.score, stats: { ...s.stats }, bombsLeft: s.dynamite }), 1200)
        } else if (s.status === "cleared") {
          setOutcome("cleared")
          window.setTimeout(() => clearedRef.current(s.score), 1500)
        } else {
          setOutcome("over")
          window.setTimeout(() => failedRef.current(s.score), 900)
        }
      }

      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)

    return () => {
      cancelAnimationFrame(raf)
      observer.disconnect()
      stopGameReel()
      window.removeEventListener("pointerdown", unlock)
      window.removeEventListener("touchstart", unlock)
      window.removeEventListener("keydown", unlock)
    }
  }, [])

  /* ------------------------------- input ------------------------------- */
  const drop = useCallback(() => {
    if (pausedRef.current) return
    dropHook(gameRef.current)
  }, [])

  const blast = useCallback(() => {
    if (pausedRef.current) return
    const state = gameRef.current
    const before = state.dynamite
    throwDynamite(state)
    if (state.dynamite < before) onUseBomb()
  }, [onUseBomb])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowDown" || e.key === " " || e.code === "Space") {
        e.preventDefault()
        drop()
      } else if (e.key === "ArrowUp") {
        e.preventDefault()
        blast()
      } else if (e.key === "Escape" || e.key === "p" || e.key === "P") {
        if (selectedBooster || showExitConfirm) return
        setPaused((v) => !v)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [drop, blast, selectedBooster, showExitConfirm])

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") setPaused(true)
    }
    document.addEventListener("visibilitychange", onHide)
    return () => document.removeEventListener("visibilitychange", onHide)
  }, [])

  const total = carryScore + hud.score
  const pct = hud.target > 0 ? (hud.score / hud.target) * 100 : 0
  const lowTime = hud.timeLeft <= 10

  return (
    <main className="gm-app-bg gm-safe-bottom flex min-h-[100dvh] flex-col">
      <div className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-1.5 px-2 pb-2 pt-2">
        {/* HUD */}
        <div className="rounded-2xl border-2 border-[color:var(--gm-line)] bg-card px-2.5 py-2 shadow-[0_4px_0_rgba(0,0,0,0.25)]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              {playMode === "challenge" ? (
                <span className="gm-display rounded-lg bg-primary px-2.5 py-1 text-sm text-primary-foreground">
                  Challenge
                </span>
              ) : (
                <span className="gm-display rounded-lg bg-primary px-2.5 py-1 text-sm text-primary-foreground">
                  {playMode === "practice" ? "Practice" : `Level ${hud.level}`}
                </span>
              )}
              {special ? null : (
                <span className="flex items-center gap-1 text-xs font-semibold text-foreground/70">
                  <IconTarget className="h-3.5 w-3.5" />
                  <span className="gm-nums">{formatScore(hud.target)}</span>
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <span
                className={cx(
                  "gm-nums flex items-center gap-1 rounded-lg px-2 py-1 text-sm font-bold",
                  lowTime ? "bg-destructive text-primary-foreground" : "bg-secondary text-foreground",
                )}
              >
                <IconClock className="h-4 w-4" />
                {formatTime(hud.timeLeft)}
              </span>
              <button
                type="button"
                onClick={() => {
                  const next = !soundOn
                  setSoundOn(next)
                  setGameSoundEnabled(next)
                  if (next) unlockGameSound()
                }}
                aria-label={soundOn ? "Turn sound off" : "Turn sound on"}
                aria-pressed={!soundOn}
                title={soundOn ? "Sound on" : "Sound off"}
                className="gm-press flex h-8 w-8 items-center justify-center rounded-lg border-2 border-[color:var(--gm-line)] bg-secondary text-foreground"
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M11 5 6 9H3v6h3l5 4V5z" fill="currentColor" />
                  {soundOn ? (
                    <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />
                  ) : (
                    <path d="m16 9 5 6m0-6-5 6" />
                  )}
                </svg>
              </button>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPaused((v) => !v)}
                  disabled={outcome !== "none" || showExitConfirm}
                  aria-label={paused ? "Resume game" : "Pause game"}
                  className="gm-press flex h-8 w-8 items-center justify-center rounded-lg border-2 border-[color:var(--gm-line)] bg-secondary text-foreground disabled:opacity-40"
                >
                  {paused ? <IconPlay className="h-4 w-4" /> : <IconPause className="h-4 w-4" />}
                </button>
                {special ? null : <button
                  type="button"
                  onClick={goToNextLevel}
                  disabled={outcome !== "none" || hud.score < hud.target || showExitConfirm}
                  aria-label="Go to next level"
                  title={hud.score >= hud.target ? "Next level" : "Reach the target to unlock"}
                  className="gm-press flex h-8 w-8 items-center justify-center rounded-lg border-2 border-[color:var(--gm-line)] bg-primary text-primary-foreground disabled:opacity-35 disabled:grayscale"
                >
                  <IconArrowRight className="h-4 w-4" />
                </button>}
                <button
                  type="button"
                  onClick={() => { setPaused(true); setShowExitConfirm(true) }}
                  disabled={outcome !== "none" || showExitConfirm}
                  aria-label="Exit game"
                  title="Exit game and save score"
                  className="gm-press flex h-8 w-8 items-center justify-center rounded-lg border-2 border-[color:var(--gm-line)] bg-destructive text-primary-foreground disabled:opacity-40"
                >
                  <IconLogOut className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          {playMode === "challenge" ? (
            <div className="mt-2">
              <div className="flex min-w-0 items-center justify-between gap-2 rounded-lg bg-secondary/70 px-2.5 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-bold leading-tight text-foreground">{challengeTitle}</p>
                </div>
                <div className="shrink-0 border-l border-[color:var(--gm-line)] pl-2.5">
                <p className="text-[9px] font-semibold uppercase leading-tight tracking-wide text-foreground/55">Score</p>
                <p className="gm-nums text-[15px] font-bold leading-tight text-primary">{formatScore(hud.score)}/{formatScore(challengeScoreGoal ?? 0)}</p>
              </div>
              {challengeItem ? (
                <div className="shrink-0 border-l border-[color:var(--gm-line)] pl-2.5">
                  <p className="text-[9px] font-semibold uppercase leading-tight tracking-wide text-foreground/55">{challengeItem === "boars" ? "Boar" : challengeItem === "diamonds" ? "Diamond" : "Large gold"}</p>
                  <p className="gm-nums text-[15px] font-bold leading-tight text-accent-foreground">{hud.stats[challengeItem]}/{challengeItemGoal ?? 0}</p>
                </div>
              ) : null}
              </div>
            </div>
          ) : (
            <div className="mt-2.5 flex items-end justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-foreground/60">Score</p>
                <p className="gm-display gm-nums text-2xl leading-none text-primary">{formatScore(hud.score)}</p>
              </div>
              <div className="flex items-center gap-2">
              {hud.goldMultiplier > 1 ? (
                <span className="rounded-full bg-primary px-2 py-1 text-[11px] font-bold text-primary-foreground">Gold ×2</span>
              ) : null}
              {hud.diamondMultiplier > 1 ? (
                <span className="rounded-full bg-accent px-2 py-1 text-[11px] font-bold text-accent-foreground">Diamond ×2</span>
              ) : null}
              {hud.fastPullTimeLeft > 0 ? (
                <span className="gm-anim-pop flex items-center gap-1 rounded-full bg-accent px-2 py-1 text-[11px] font-bold text-accent-foreground">
                  <IconSparkle className="h-3 w-3" />
                  Fast {Math.ceil(hud.fastPullTimeLeft)}s
                </span>
              ) : null}
              {special ? null : (
                <span className="gm-nums text-xs font-semibold text-foreground/70">
                  Total {formatScore(total)}
                </span>
              )}
              </div>
            </div>
          )}
          {special ? null : (
            <div className="mt-2">
              <ProgressBar pct={pct} />
            </div>
          )}
        </div>

        {/* Stage */}
        <div className="gm-stage relative flex-1" style={{ minHeight: 300 }}>
          <canvas
            ref={canvasRef}
            className="gm-canvas absolute inset-0"
            onPointerDown={(e) => {
              e.preventDefault()
              drop()
            }}
            aria-label="Mine shaft. Tap to drop the hook."
            role="img"
          />

          {paused && outcome === "none" ? (
            <div className="gm-anim-fade-in absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[rgba(28,16,8,0.78)] px-6 text-center">
              <h2 className="gm-display text-2xl">Paused</h2>
              <p className="text-sm text-foreground/75">Take a breath — the mine will wait.</p>
              <div className="flex flex-col gap-2">
                <Button onClick={() => setPaused(false)} size="lg">
                  <IconPlay className="h-4 w-4" />
                  Resume
                </Button>
                <Button variant="outline" onClick={() => setShowExitConfirm(true)}>
                  <IconLogOut className="h-4 w-4" />
                  Exit game
                </Button>
              </div>
            </div>
          ) : null}

          {outcome === "cleared" ? (
            <div className="gm-anim-fade-in absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[rgba(28,16,8,0.8)] px-6 text-center">
              <span className="gm-anim-bob text-primary">
                <IconSparkle className="h-10 w-10" />
              </span>
              <h2 className="gm-display text-3xl text-primary">Level Complete!</h2>
              <p className="gm-nums text-sm text-foreground/80">
                {formatScore(hud.score)} of {formatScore(hud.target)} dug up
              </p>
              <p className="text-xs text-foreground/60">Heading deeper…</p>
            </div>
          ) : null}

          {outcome === "over" ? (
            <div className="gm-anim-fade-in absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[rgba(28,16,8,0.82)] px-6 text-center">
              <h2 className="gm-display text-2xl">Time&apos;s up</h2>
              <p className="gm-nums text-sm text-foreground/75">
                {special ? `${formatScore(hud.score)} gold dug up` : `${formatScore(hud.score)} of ${formatScore(hud.target)}`}
              </p>
            </div>
          ) : null}
        </div>

        {/* Compact Booster strip: reduced height gives the mine more vertical room. */}
        <div className={special ? "grid grid-cols-1 items-stretch gap-1" : "grid grid-cols-6 items-stretch gap-1"}>
          {special ? null : <><button
            type="button"
            onClick={() => { setBoosterMessage(""); setPaused(true); setSelectedBooster("time_15s") }}
            disabled={outcome !== "none"}
            className="gm-press flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg border-2 border-[color:var(--gm-line)] bg-secondary px-0.5 py-1.5 text-center text-[10px] font-bold leading-tight disabled:opacity-40"
            aria-label="Get 15 extra seconds"
          >
            <IconClock className="h-4 w-4" />
            <span>+15s</span>
          </button>
          <button
            type="button"
            onClick={() => { setBoosterMessage(""); setPaused(true); setSelectedBooster("gold_x2") }}
            disabled={outcome !== "none" || goldMultiplier >= 2}
            className="gm-press flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg border-2 border-[color:var(--gm-line)] bg-primary px-0.5 py-1.5 text-center text-[10px] font-bold leading-tight text-primary-foreground disabled:opacity-40"
            aria-label="Get double gold rewards"
          >
            <IconSparkle className="h-4 w-4" />
            <span>Gold ×2</span>
          </button>
          <button
            type="button"
            onClick={() => { setBoosterMessage(""); setPaused(true); setSelectedBooster("diamond_x2") }}
            disabled={outcome !== "none" || level < 18 || diamondMultiplier >= 2}
            title={level < 18 ? "Unlocks at Level 18" : "Double diamond rewards"}
            className="gm-press flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg border-2 border-[color:var(--gm-line)] bg-accent px-0.5 py-1.5 text-center text-[10px] font-bold leading-tight text-accent-foreground disabled:opacity-40"
            aria-label={level < 18 ? "Double diamond rewards unlocks at level 18" : "Get double diamond rewards"}
          >
            <IconSparkle className="h-4 w-4" />
            <span>Diamond ×2</span>
            {level < 18 ? <span className="text-[8px]">Level.18</span> : null}
          </button>
          <button
            type="button"
            onClick={() => { setBoosterMessage(""); setPaused(true); setSelectedBooster("bomb_1") }}
            disabled={outcome !== "none"}
            className="gm-press flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg border-2 border-[color:var(--gm-line)] bg-secondary px-0.5 py-1.5 text-center text-[10px] font-bold leading-tight disabled:opacity-40"
            aria-label="Get one extra bomb"
          >
            <IconBomb className="h-4 w-4" />
            <span>+1 Bomb</span>
          </button>
          <button
            type="button"
            onClick={() => { setBoosterMessage(""); setPaused(true); setSelectedBooster("power_12s") }}
            disabled={outcome !== "none"}
            className="gm-press flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg border-2 border-[color:var(--gm-line)] bg-accent px-0.5 py-1.5 text-center text-[10px] font-bold leading-tight text-accent-foreground disabled:opacity-40"
            aria-label="Activate 12 seconds of fast pulling"
          >
            <IconSparkle className="h-4 w-4" />
            <span>Power</span>
          </button></>}
          <Button
            size="lg"
            variant="accent"
            className="min-w-0 flex-col gap-0 px-0.5 py-1"
            onPointerDown={(e) => {
              e.preventDefault()
              blast()
            }}
            disabled={hud.dynamite <= 0 || !hud.hasLoad}
            aria-label={`Throw dynamite, ${hud.dynamite} left`}
          >
            <IconBomb className="h-4 w-4" />
            <span className="gm-nums text-[10px]">{special ? `Dynamite · ${hud.dynamite} left` : hud.dynamite}</span>
          </Button>
        </div>
      </div>

      {boosterMessage && !selectedBooster && !boosterBusy ? (
        <div className="fixed bottom-5 left-1/2 z-40 w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 rounded-xl border-2 border-[color:var(--gm-line)] bg-card px-4 py-3 text-center text-sm font-semibold shadow-xl" role="status">
          {boosterMessage}
        </div>
      ) : null}

      {showExitConfirm ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 px-4 py-6" role="presentation">
          <section className="w-full max-w-sm rounded-2xl border-2 border-[color:var(--gm-line)] bg-card p-5 text-center shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="exit-game-title">
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-destructive/15 text-destructive">
              <IconLogOut className="h-5 w-5" />
            </div>
            <h2 id="exit-game-title" className="gm-display text-2xl">Exit this game?</h2>
            {special ? <p className="mt-2 text-sm text-foreground/70">{playMode === "practice" ? "Practice rounds are never saved." : "Leaving now will not submit a score for this attempt. You can try again any time today."}</p> : null}
            <p className={special ? "hidden" : "mt-2 text-sm text-foreground/70"}>Only Gold from completed levels will be saved. Current Level {hud.level} is unfinished, so its {formatScore(hud.score)} Gold will not count. You will save {formatScore(carryScore)} Gold from Levels {carryScore > 0 ? `1–${Math.max(0, hud.level - 1)}` : "none"}. This run will end.</p>
            <div className="mt-5 flex gap-2">
              <Button className="flex-1" variant="outline" onClick={() => { setShowExitConfirm(false); setPaused(false) }}>Keep playing</Button>
              <Button className="flex-1" variant="accent" onClick={confirmExit}>Exit & Save</Button>
            </div>
          </section>
        </div>
      ) : null}

      {selectedBooster ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 py-6" role="presentation">
          <section
            className="w-full max-w-sm rounded-2xl border-2 border-[color:var(--gm-line)] bg-card p-4 shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="booster-modal-title"
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 id="booster-modal-title" className="gm-display text-xl">{GOLD_MINER_BOOSTERS[selectedBooster].label}</h2>
                <p className="mt-1 text-xs text-foreground/65">{GOLD_MINER_BOOSTERS[selectedBooster].description}</p>
              </div>
              <button
                type="button"
                onClick={() => { if (!boosterBusy) { setSelectedBooster(null); setPaused(false) } }}
                disabled={!!boosterBusy}
                className="rounded-lg border border-[color:var(--gm-line)] px-3 py-1 text-sm font-bold disabled:opacity-40"
                aria-label="Close Booster options"
              >
                ×
              </button>
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => void watchAdForBooster()}
                disabled={!!boosterBusy || (playMode === "ranked" && (!adStatus || adStatus.remaining <= 0)) || !accessToken}
                className="gm-press flex items-center justify-between rounded-xl border-2 border-[color:var(--gm-line)] bg-secondary px-3 py-3 text-left font-bold disabled:opacity-50"
              >
                <span className="flex items-center gap-2"><IconPlay className="h-5 w-5" /> {playMode === "casual" ? "Watch Ad · Unlimited" : `Watch Ad ${adStatus ? `${adStatus.watched}/${adStatus.dailyLimit}` : "…/6"}`}</span>
                <span className="text-xs font-semibold text-foreground/60">{playMode === "casual" ? "Free" : adStatus?.remaining === 0 ? "Limit reached" : "Free"}</span>
              </button>
              <button
                type="button"
                onClick={() => void payForBooster()}
                disabled={!!boosterBusy || !sdk || !accessToken}
                className="gm-press flex items-center justify-between rounded-xl border-2 border-[color:var(--gm-line)] bg-primary px-3 py-3 text-left font-bold text-primary-foreground disabled:opacity-50"
              >
                <span className="flex items-center gap-2"><IconSparkle className="h-5 w-5" /> Pay with Pi</span>
                <span className="text-xs font-semibold">0.1 π</span>
              </button>
            </div>
            {boosterBusy ? (
              <p className="mt-3 text-center text-xs font-semibold" aria-live="polite">
                {boosterBusy === "ad" ? "Waiting for rewarded ad…" : "Processing Pi payment…"}
              </p>
            ) : null}
            {boosterMessage ? <p className="mt-3 text-center text-xs font-semibold" aria-live="polite">{boosterMessage}</p> : null}
            <p className="mt-3 text-center text-[10px] text-foreground/50">The game is paused while you choose an option.</p>
          </section>
        </div>
      ) : null}
    </main>
  )
}
