"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { GmProvider, useGm } from "@/contexts/gm-context"
import { GameScreen, type RoundResult } from "@/components/gm/game-screen"
import { PracticeRound } from "@/components/gm/practice-round"
import { challengeFor, challengeSeed, dayKey, type ChallengeHistory } from "@/lib/gm/challenges"\nimport { formatScore } from "@/lib/gm/data"
import { OverScreen } from "@/components/gm/over-screen"
import { StartScreen } from "@/components/gm/start-screen"
import { LoadingScreen } from "@/components/gm/ui"
import { api } from "@/lib/api"
import { usePiAuth } from "@/contexts/pi-auth-context"

type Screen = "start" | "starting" | "play" | "over" | "practice" | "challenge-result"
type PlayMode = "ranked" | "casual" | "challenge"

function newSeed() {
  return Math.floor(Math.random() * 1_000_000) + 1
}

function newRunId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID()
  return `gm_${Date.now()}_${Math.random().toString(36).slice(2, 14)}`
}

function GoldMiner() {
  const { ready, record, statsError, refreshStats } = useGm()
  const { accessToken, reauthenticate, user } = usePiAuth()
  const [screen, setScreen] = useState<Screen>("start")
  const [playMode, setPlayMode] = useState<PlayMode>("ranked")
  const [level, setLevel] = useState(1)
  const [seed, setSeed] = useState(() => newSeed())
  const [carry, setCarry] = useState(0)
  const [finalScore, setFinalScore] = useState(0)
  const [finalLevel, setFinalLevel] = useState(0)
  const [beatScore, setBeatScore] = useState(false)
  const [beatLevel, setBeatLevel] = useState(false)
  const [goldMultiplier, setGoldMultiplier] = useState(1)
  const [diamondMultiplier, setDiamondMultiplier] = useState(1)
  const [bombsRemaining, setBombsRemaining] = useState(3)
  const [runId, setRunId] = useState(() => newRunId())
  const [scoreSubmitStatus, setScoreSubmitStatus] = useState<"idle" | "saving" | "saved" | "failed" | "not-submitted">("idle")
  const [playStartError, setPlayStartError] = useState("")
  const [forcePlayLimit, setForcePlayLimit] = useState(false)
  const [history, setHistory] = useState<ChallengeHistory>({ days: {} })
  const [challengeSignal, setChallengeSignal] = useState(0)
  const [challengeAttemptId, setChallengeAttemptId] = useState<string | null>(null)
  const [challengeStartedAt, setChallengeStartedAt] = useState(0)
  const [challengeResult, setChallengeResult] = useState<{ passed: boolean; score: number; itemCount: number; itemGoal: number; itemLabel: string; detail?: string } | null>(null)
  const pendingRunIdRef = useRef<string | null>(null)

  useEffect(() => {
    if (!accessToken) return
    let active = true
    api.get<{ days?: ChallengeHistory["days"] }>("/api/goldminer/challenges/me")
      .then(({ data }) => {
        if (active && data?.days && typeof data.days === "object") setHistory((current) => ({ days: { ...current.days, ...data.days } }))
      })
      .catch(() => {})
    return () => { active = false }
  }, [accessToken, challengeSignal])

  const startChallenge = useCallback(async () => {
    if (!accessToken) return
    setPlayStartError("")
    setChallengeResult(null)
    setScreen("starting")
    try {
      const { data } = await api.post<{ success: boolean; attemptId: string; seed: number; challenge: { id: string; level: number; seconds: number; goalScore: number; item: string; itemGoal: number } }>("/api/goldminer/challenges/start", {})
      if (!data?.success || !data.attemptId || !Number.isSafeInteger(data.seed)) throw new Error("The server did not reserve a challenge attempt")
      const localChallenge = challengeFor(dayKey())
      if (data.challenge.id !== localChallenge.id) throw new Error("Daily challenge schedule mismatch. Please reload the app.")
      setChallengeAttemptId(data.attemptId)
      setChallengeStartedAt(Date.now())
      setPlayMode("challenge")
      setLevel(data.challenge.level)
      setSeed(data.seed)
      setCarry(0)
      setBombsRemaining(3)
      setGoldMultiplier(1)
      setDiamondMultiplier(1)
      setScreen("play")
    } catch (error) {
      const apiError = error as { data?: { error?: string; code?: string } }
      setPlayStartError(apiError.data?.error || (error instanceof Error ? error.message : "Unable to start Daily Challenge"))
      setScreen("start")
      setChallengeSignal((value) => value + 1)
    }
  }, [accessToken])

  const finishChallenge = useCallback(async (result: RoundResult) => {
    const attemptId = challengeAttemptId
    const challenge = challengeFor(dayKey())
    const itemLabel = challenge.item === "boars" ? "Boars" : challenge.item === "diamonds" ? "Diamonds" : "Large gold"
    const itemCount = Math.max(0, Math.floor(Number(result.stats[challenge.item]) || 0))
    let passed = false
    let detail: string | undefined
    if (!attemptId) {
      detail = "Challenge attempt reference is missing. Please contact support."
    } else {
      try {
        const { data } = await api.post<{ success: boolean; recorded: boolean; completed: boolean; score: number | null; attemptsRemaining?: number }>("/api/goldminer/challenges/finish", {
          attemptId,
          score: Math.max(0, Math.floor(result.score)),
          stats: result.stats,
          durationSeconds: Math.max(1, Math.round((Date.now() - challengeStartedAt) / 1000)),
        })
        if (!data?.success) throw new Error("Challenge result was not confirmed by the server")
        passed = Boolean(data.completed)
        if (passed) {
          setHistory((current) => {
            const previous = current.days[dayKey()]
            return { days: { ...current.days, [dayKey()]: { best: Math.max(previous?.best ?? 0, Math.max(0, Math.floor(result.score))), done: true, attempts: data.attemptsRemaining === undefined ? Math.max(previous?.attempts ?? 0, 1) : 3 - data.attemptsRemaining } } }
          })
        }
      } catch (error) {
        const apiError = error as { data?: { error?: string }; message?: string }
        detail = apiError.data?.error || apiError.message || "Unknown verification error"
        console.error("[Gold Miner] Daily Challenge result could not be confirmed:", detail, error)
      }
    }
    setChallengeResult({ passed, score: Math.max(0, Math.floor(result.score)), itemCount, itemGoal: challenge.itemGoal, itemLabel, detail })
    setChallengeAttemptId(null)
    setChallengeStartedAt(0)
    setChallengeSignal((value) => value + 1)
    setScreen("challenge-result")
  }, [challengeAttemptId, challengeStartedAt])
  const pendingProgressRef = useRef<number | null>(null)
  const pendingProgressRunIdRef = useRef<string | null>(null)
  const runStartedAt = useRef(Date.now())
  const scoreSubmittedRef = useRef(false)
  const scoreSendingRef = useRef(false)
  const pendingScoreKey = "goldminer_pending_score_v1"
  const bestsRef = useRef(record)
  bestsRef.current = record


  const submitPendingScore = useCallback(async (payload: {
    uid: string; runId: string; score: number; level: number; durationSeconds: number;
  }) => {
    if (scoreSendingRef.current || !accessToken || !user?.uid || String(payload.uid) !== String(user.uid)) return;
    scoreSendingRef.current = true;
    try {
      // Verify the current Pi token before submitting the saved result.
      try {
        await api.get("/api/goldminer/me");
      } catch (error) {
        const status = (error as { status?: number }).status;
        if (status !== 401) throw error;
        await reauthenticate();
      }

      try {
        const { data } = await api.post<{ success: boolean; recorded?: boolean; duplicate?: boolean }>(
          "/api/goldminer/scores", payload
        );
        if (!data?.success || (!data.recorded && !data.duplicate)) throw new Error("Score submission was not confirmed");
      } catch (error) {
        const status = (error as { status?: number }).status;
        if (status !== 401) {
          // A duplicate run means the server may already have committed the score.
          if (status !== 409) throw error;
          // Ask the idempotent endpoint once more after backend duplicate handling.
          const { data } = await api.post<{ success: boolean; recorded?: boolean; duplicate?: boolean }>(
            "/api/goldminer/scores", payload
          );
          if (!data?.success) throw error;
        } else {
          await reauthenticate();
          const { data } = await api.post<{ success: boolean; recorded?: boolean; duplicate?: boolean }>(
            "/api/goldminer/scores", payload
          );
          if (!data?.success || (!data.recorded && !data.duplicate)) throw new Error("Score submission was not confirmed");
        }
      }

      try { localStorage.removeItem(pendingScoreKey); } catch {}
      setScoreSubmitStatus("saved");
      await refreshStats();
    } catch (error) {
      // Keep the result locally; retry silently when the app next has a valid Pi sign-in.
      console.warn("[Gold Miner] Score remains pending and will be retried:", error);
      setScoreSubmitStatus("idle");
    } finally {
      scoreSendingRef.current = false;
    }
  }, [accessToken, user?.uid, reauthenticate, refreshStats]);

  useEffect(() => {
    if (!accessToken || !user?.uid) return;
    try {
      const raw = localStorage.getItem(pendingScoreKey);
      if (!raw) return;
      const pending = JSON.parse(raw);
      if (pending?.uid && String(pending.uid) === String(user.uid) &&
          typeof pending.runId === "string" && Number.isSafeInteger(pending.score)) {
        setScoreSubmitStatus("saving");
        void submitPendingScore(pending);
      }
    } catch (error) {
      console.warn("[Gold Miner] Could not restore pending score:", error);
    }
  }, [accessToken, user?.uid, submitPendingScore]);

  const startRun = useCallback(async (mode: PlayMode = "ranked") => {
    if (!accessToken) return
    const nextRunId = pendingRunIdRef.current || newRunId()
    pendingRunIdRef.current = nextRunId
    setPlayStartError("")
    setScreen("starting")
    let resumedLevel = 1
    try {
      // Casual runs are local-only: always start at Level 1 and never write progress.
      if (mode === "ranked" && pendingProgressRef.current !== null) {
        const levelToSave = pendingProgressRef.current
        const progressRunId = pendingProgressRunIdRef.current
        if (!progressRunId) throw new Error("Missing ranked run reference for pending progress")
        await api.post("/api/goldminer/plays/progress/complete", { completedLevel: levelToSave, runId: progressRunId })
        if (pendingProgressRef.current === levelToSave && pendingProgressRunIdRef.current === progressRunId) {
          pendingProgressRef.current = null
          pendingProgressRunIdRef.current = null
        }
      }
      if (mode === "ranked") {
        const { data: playData } = await api.post<{ success: boolean; currentLevel?: number }>(
          "/api/goldminer/plays/start", { accessToken, runId: nextRunId }
        )
        resumedLevel = Math.max(1, Math.min(1000, Number(playData?.currentLevel || 1)))
      }
      pendingRunIdRef.current = null
      setForcePlayLimit(false)
    } catch (error) {
      const apiError = error as { status?: number; data?: { code?: string; error?: string } }
      if (apiError.data?.code === "NO_PLAYS_REMAINING") {
        pendingRunIdRef.current = null
        setForcePlayLimit(true)
        setScreen("start")
        return
      }
      console.error("[Gold Miner] Could not reserve a play:", error)
      setPlayStartError(apiError.data?.error || (error instanceof Error ? error.message : "Could not reserve a play. Please try again."))
      setScreen("start")
      return
    }
    setPlayMode(mode)
    setLevel(resumedLevel)
    setCarry(0)
    setGoldMultiplier(1)
    setDiamondMultiplier(1)
    setBombsRemaining(3)
    setSeed(newSeed())
    setRunId(nextRunId)
    runStartedAt.current = Date.now()
    scoreSubmittedRef.current = false
    setScoreSubmitStatus("idle")
    setScreen("play")
  }, [accessToken])

  const startCasualRun = useCallback(() => startRun("casual"), [startRun])

  const handleCleared = useCallback((levelScore: number) => {
    // Persist the cleared level; a new run waits for this write to finish.
    if (playMode === "ranked") {
      pendingProgressRef.current = level
      pendingProgressRunIdRef.current = runId
      void api.post("/api/goldminer/plays/progress/complete", { completedLevel: level, runId })
        .then(() => {
          if (pendingProgressRef.current === level && pendingProgressRunIdRef.current === runId) {
            pendingProgressRef.current = null
            pendingProgressRunIdRef.current = null
          }
        })
        .catch((error) => {
          // Keep the level pending so the next ranked start retries the save first.
          console.error("[Gold Miner] Could not save ranked level progress; it will be retried before the next run:", error)
        })
    }
    setCarry((prev) => prev + levelScore)
    // x2 is level-scoped: the next level starts at the normal multiplier.
    setGoldMultiplier(1)
    setDiamondMultiplier(1)
    setLevel((prev) => prev + 1)
    setSeed(newSeed())
  }, [level, playMode, runId])

  const handleFailed = useCallback(
    (_levelScore: number, completedLevel = Math.max(0, level - 1)) => {
      if (scoreSubmittedRef.current) return
      scoreSubmittedRef.current = true

      // Only scores banked from fully cleared levels count toward the leaderboard.
      // The current failed/unfinished level is deliberately excluded.
      const total = carry
      const before = bestsRef.current
      const ranked = playMode === "ranked"
      setBeatScore(ranked && total > before.bestScore)
      setBeatLevel(ranked && completedLevel > before.bestLevel)
      setFinalScore(total)
      setFinalLevel(completedLevel)
      setScreen("over")

      // Do not send an empty run to the leaderboard when no level was cleared.
      if (playMode === "casual" || completedLevel <= 0 || total <= 0) {
        setScoreSubmitStatus("not-submitted")
        return
      }

      const pendingPayload = {
        uid: String(user?.uid || ""),
        runId,
        score: total,
        level: completedLevel,
        durationSeconds: Math.min(86400, Math.max(1, Math.round((Date.now() - runStartedAt.current) / 1000))),
      }
      // Persist before any network/auth request so a reload cannot discard the result.
      try { localStorage.setItem(pendingScoreKey, JSON.stringify(pendingPayload)); } catch {}
      setScoreSubmitStatus("saving")
      if (pendingPayload.uid) void submitPendingScore(pendingPayload)
    },
    [carry, level, runId, refreshStats, playMode, user?.uid, submitPendingScore],
  )

  const handleQuit = useCallback(() => {
    // An official challenge attempt is consumed even when the player exits early.
    if (playMode === "challenge") {
      setChallengeAttemptId(null)
      setChallengeStartedAt(0)
      setChallengeSignal((value) => value + 1)
      setScreen("start")
      return
    }
    // Exiting mid-level banks only the carry from fully completed levels.
    handleFailed(0, Math.max(0, level - 1))
  }, [handleFailed, level, playMode])

  if (!ready) return <LoadingScreen message="Opening the mine…" />

  return (
    <>
      {screen === "start" ? (
        <StartScreen
          record={record}
          statsError={statsError}
          onPlay={() => startRun("ranked")}
          onCasualPlay={startCasualRun}
          playError={playStartError}
          forcePlayLimit={forcePlayLimit}
          history={history}
          onPractice={() => setScreen("practice")}
          onStartChallenge={startChallenge}
          challengeSignal={challengeSignal}
        />
      ) : null}
      {screen === "challenge-result" && challengeResult ? (
        <main className="mx-auto flex min-h-[70dvh] w-full max-w-md flex-col items-center justify-center gap-4 px-5 py-10 text-center">
          <div className="w-full rounded-2xl border-2 border-[color:var(--gm-line)] bg-card p-6 shadow-lg">
            <p className="gm-display text-2xl">{challengeResult.passed ? "Challenge Completed!" : "Challenge Failed"}</p>
            <p className="mt-2 text-sm text-foreground/70">{challengeResult.passed ? "Your qualified result has been recorded." : challengeResult.detail || "You did not meet the challenge requirements."}</p>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-secondary p-3"><p className="text-xs text-foreground/60">Score</p><p className="gm-nums text-xl font-bold">{formatScore(challengeResult.score)}</p></div>
              <div className="rounded-xl bg-secondary p-3"><p className="text-xs text-foreground/60">{challengeResult.itemLabel}</p><p className="gm-nums text-xl font-bold">{challengeResult.itemCount}/{challengeResult.itemGoal}</p></div>
            </div>
            <button type="button" className="mt-6 w-full rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground" onClick={() => { setPlayStartError(""); setScreen("start") }}>Back to Home</button>
          </div>
        </main>
      ) : null}
      {screen === "practice" ? <PracticeRound onExit={() => setScreen("start")} /> : null}
      {screen === "starting" ? <LoadingScreen message="Preparing your mine…" /> : null}
      {screen === "play" ? (
        <GameScreen
          key={`${level}-${seed}`}
          level={level}
          carryScore={carry}
          seed={seed}
          onCleared={handleCleared}
          onFailed={handleFailed}
          onQuit={handleQuit}
          goldMultiplier={goldMultiplier}
          onActivateGoldX2={() => setGoldMultiplier(2)}
          diamondMultiplier={diamondMultiplier}
          onActivateDiamondX2={() => setDiamondMultiplier(2)}
          bombsRemaining={bombsRemaining}
          onActivateBomb={() => setBombsRemaining((count) => count + 1)}
          onUseBomb={() => setBombsRemaining((count) => Math.max(0, count - 1))}
          playMode={playMode}
          roundOptions={playMode === "challenge" ? { seconds: challengeFor().seconds, target: 100000000, challenge: true } : undefined}
          challengeItem={playMode === "challenge" ? challengeFor().item : undefined}
          challengeItemGoal={playMode === "challenge" ? challengeFor().itemGoal : undefined}
          challengeTitle={playMode === "challenge" ? challengeFor().title : undefined}
          challengeScoreGoal={playMode === "challenge" ? challengeFor().goalScore : undefined}
          onFinished={finishChallenge}
        />
      ) : null}
      {screen === "over" ? (
        <OverScreen
          level={finalLevel}
          score={finalScore}
          record={record}
          newBestScore={beatScore}
          newBestLevel={beatLevel}
          onPlayAgain={() => startRun(playMode)}
          onHome={() => setScreen("start")}
          submissionStatus={scoreSubmitStatus}
          playMode={playMode}
        />
      ) : null}
    </>
  )
}

export function GmApp() {
  return (
    <GmProvider>
      <GoldMiner />
    </GmProvider>
  )
}
