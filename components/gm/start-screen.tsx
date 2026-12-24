"use client"

import { useEffect, useMemo, useState } from "react"
import { formatScore } from "@/lib/gm/data"
import { api } from "@/lib/api"
import { usePiAuth } from "@/contexts/pi-auth-context"
import { getPlayAllowance, purchaseExtraPlay, rewardExtraPlayForAd, getRewardedAdStatus, type PlayAllowance, type RewardedAdStatus } from "@/lib/pi-payment"
import {
  Button,
  Card,
  GoldMinerLogo,
  IconLayers,
  IconPlay,
  IconTrophy,
  StatTile,
} from "@/components/gm/ui"
import type { GameRecord } from "@/lib/gm/data"
import type { ChallengeHistory } from "@/lib/gm/challenges"
import { RulesDialog } from "@/components/gm/rules-dialog"
import { ProfileDialog } from "@/components/gm/profile-dialog"
import { ChallengeDialog } from "@/components/gm/challenge-dialog"
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog"

type RankingPeriod = "daily" | "weekly" | "monthly"
type BoardRow = { rank: number; username: string; score: number; level: number; runs: number }
type Winner = { rank: number; username: string; amountPi: number; score: number; txid?: string | null }
type WinnersResponse = { success: boolean; periods: Record<RankingPeriod, { periodKey: string; winners: Winner[] }> }
type ChallengeWinner = { dayKey: string; username: string; challengeTitle: string; achievement: number; unit: string; amountPi: number; claimStatus?: string; txid: string | null }
type ChallengeWinnerResponse = { success: boolean; winner: ChallengeWinner | null }
type ChallengeRewardEligibility = { success: boolean; eligible: boolean; alreadyClaimed?: boolean; status?: string | null; payoutState?: string | null; dayKey?: string; amountPi?: number; challengeTitle?: string }
type BoardResponse = { success: boolean; period: RankingPeriod; leaderboard: BoardRow[] }
type RankResponse = { success: boolean; period: RankingPeriod; periodKey: string; rank: number | null; totalPlayers: number }
type ClaimReceipt = {
  claimId?: number
  withdrawId?: string
  period: RankingPeriod
  periodKey: string
  rank: number
  amountPi: number
  walletAddress: string
  txid?: string | null
  status: "paid" | "pending"
  payoutStatus: "success" | "unknown"
}
type EligibilityResponse = {
  success: boolean; eligible: boolean; alreadyClaimed?: boolean; status?: string | null;
  period: RankingPeriod; periodKey: string; rank?: number; amountPi?: number
}

const PERIODS: { id: RankingPeriod; label: string }[] = [
  { id: "daily", label: "Daily" },
  { id: "weekly", label: "Weekly" },
  { id: "monthly", label: "Monthly" },
]
// Weekly ranking and reward logic stays available; only hide its selector in the UI.
const VISIBLE_PERIODS = PERIODS.filter((item) => item.id !== "weekly")
const PRIZES: Record<RankingPeriod, number[]> = {
  daily: [4, 2, 1],
  weekly: [20, 10, 5],
  monthly: [40, 20, 10],
}
const PERIOD_LABELS: Record<RankingPeriod, string> = {
  daily: "Yesterday",
  weekly: "Last week",
  monthly: "Last month",
}

function dateLabel(periodKey: string, period: RankingPeriod) {
  if (!periodKey) return ""
  if (period === "monthly") {
    const [year, month] = periodKey.split("-").map(Number)
    return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })
  }
  const date = new Date(`${periodKey}T12:00:00`)
  return period === "daily"
    ? date.toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" })
    : `${date.toLocaleDateString("en-US", { day: "numeric", month: "short" })} – ${new Date(date.getTime() + 6 * 86400000).toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" })}`
}

export function StartScreen({ record, statsError, onPlay, onCasualPlay, playError, forcePlayLimit = false, history, onPractice, onStartChallenge, challengeSignal = 0 }: { record: GameRecord; statsError?: string; onPlay: () => void; onCasualPlay: () => void; playError?: string; forcePlayLimit?: boolean; history: ChallengeHistory; onPractice: () => void; onStartChallenge: () => void; challengeSignal?: number }) {
  const [rulesOpen, setRulesOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [challengeOpen, setChallengeOpen] = useState(false)
  useEffect(() => {
    if (challengeSignal > 0) setChallengeOpen(true)
  }, [challengeSignal])
  const [period, setPeriod] = useState<RankingPeriod>("daily")
  const [previousPeriod, setPreviousPeriod] = useState<RankingPeriod>("daily")
  const [winners, setWinners] = useState<WinnersResponse["periods"] | null>(null)
  const [challengeWinner, setChallengeWinner] = useState<ChallengeWinner | null>(null)
  const [loadingChallengeWinner, setLoadingChallengeWinner] = useState(true)
  const [challengeEligibility, setChallengeEligibility] = useState<ChallengeRewardEligibility | null>(null)
  const [loadingChallengeEligibility, setLoadingChallengeEligibility] = useState(false)
  const [challengeClaimOpen, setChallengeClaimOpen] = useState(false)
  const [challengeWalletAddress, setChallengeWalletAddress] = useState("")
  const [challengeClaimMessage, setChallengeClaimMessage] = useState("")
  const [challengeClaiming, setChallengeClaiming] = useState(false)
  const [challengeClaimReceipt, setChallengeClaimReceipt] = useState<{ walletAddress: string; txid: string; withdrawId?: string } | null>(null)
  const [leaderboard, setLeaderboard] = useState<BoardRow[]>([])
  const [myRank, setMyRank] = useState<RankResponse | null>(null)
  const [loadingWinners, setLoadingWinners] = useState(true)
  const [loadingBoard, setLoadingBoard] = useState(true)
  const [boardError, setBoardError] = useState("")
  const [walletAddress, setWalletAddress] = useState("")
  const [claimMessage, setClaimMessage] = useState("")
  const [claimReceipt, setClaimReceipt] = useState<ClaimReceipt | null>(null)
  const [claiming, setClaiming] = useState(false)
  const [claimOpen, setClaimOpen] = useState(false)
  const [eligibility, setEligibility] = useState<EligibilityResponse | null>(null)
  const [loadingEligibility, setLoadingEligibility] = useState(false)
  const [playAllowance, setPlayAllowance] = useState<PlayAllowance | null>(null)
  const [loadingPlays, setLoadingPlays] = useState(false)
  const [playLimitOpen, setPlayLimitOpen] = useState(false)
  const [playPurchaseBusy, setPlayPurchaseBusy] = useState(false)
  const [playAdStatus, setPlayAdStatus] = useState<RewardedAdStatus | null>(null)
  const [playAdBusy, setPlayAdBusy] = useState(false)
  const [playPurchaseMessage, setPlayPurchaseMessage] = useState("")
  const { isAuthenticated, accessToken, sdk, reauthenticate } = usePiAuth()
  const fresh = record.games === 0

  useEffect(() => {
    if (forcePlayLimit) setPlayLimitOpen(true)
  }, [forcePlayLimit])

  useEffect(() => {
    let active = true
    if (!isAuthenticated || !accessToken) {
      setPlayAllowance(null)
      return () => { active = false }
    }
    setLoadingPlays(true)
    Promise.all([getPlayAllowance(accessToken), getRewardedAdStatus(accessToken)])
      .then(([status, ads]) => {
        if (!active) return
        setPlayAllowance(status)
        setPlayAdStatus(ads)
        if (!status.canPlay) setPlayLimitOpen(true)
      })
      .catch((error) => console.error("[Gold Miner] Could not load play allowance:", error))
      .finally(() => { if (active) setLoadingPlays(false) })
    return () => { active = false }
  }, [isAuthenticated, accessToken])

  const watchAdForExtraPlay = async () => {
    if (!accessToken || playAdBusy || !playAdStatus || playAdStatus.remaining <= 0) return
    setPlayAdBusy(true)
    setPlayPurchaseMessage("Waiting for rewarded ad…")
    try {
      const refreshed = await rewardExtraPlayForAd(accessToken)
      setPlayAllowance(refreshed)
      const ads = await getRewardedAdStatus(accessToken)
      setPlayAdStatus(ads)
      setPlayPurchaseMessage("Ad completed. One extra play has been added.")
      setPlayLimitOpen(false)
    } catch (error) {
      setPlayPurchaseMessage(error instanceof Error ? error.message : "Rewarded ad was not completed.")
      try { setPlayAdStatus(await getRewardedAdStatus(accessToken)) } catch {}
    } finally {
      setPlayAdBusy(false)
    }
  }

  const buyExtraPlay = async () => {
    if (!sdk || playPurchaseBusy) return
    setPlayPurchaseBusy(true)
    setPlayPurchaseMessage("Verifying Pi account…")
    try {
      // Refresh Pi authentication immediately before createPayment so a
      // long-running game session cannot start a payment with an expired token.
      const freshAccessToken = await reauthenticate()
      setPlayPurchaseMessage("Opening Pi payment…")
      const freshSdk = { ...sdk, accessToken: freshAccessToken }
      await purchaseExtraPlay(freshSdk)
      const refreshed = await getPlayAllowance(freshAccessToken)
      setPlayAllowance(refreshed)
      setPlayPurchaseMessage("Payment confirmed. One extra play has been added.")
      setPlayLimitOpen(false)
    } catch (error) {
      setPlayPurchaseMessage(error instanceof Error ? error.message : "Unable to purchase an extra play.")
    } finally {
      setPlayPurchaseBusy(false)
    }
  }

  useEffect(() => {
    let active = true
    api.get<WinnersResponse>("/api/goldminer/rewards/public-winners")
      .then(({ data }) => { if (active && data.success) setWinners(data.periods) })
      .catch((error) => console.error("[Gold Miner] Could not load public winners:", error))
      .finally(() => { if (active) setLoadingWinners(false) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    api.get<ChallengeWinnerResponse>("/api/goldminer/challenges/public-winner")
      .then(({ data }) => { if (active && data.success) setChallengeWinner(data.winner) })
      .catch((error) => console.error("[Gold Miner] Could not load Daily Challenge winner:", error))
      .finally(() => { if (active) setLoadingChallengeWinner(false) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    setChallengeEligibility(null)
    if (!isAuthenticated) {
      setLoadingChallengeEligibility(false)
      return () => { active = false }
    }
    setLoadingChallengeEligibility(true)
    api.get<ChallengeRewardEligibility>("/api/goldminer/challenges/reward-eligibility")
      .then(({ data }) => { if (active && data.success) setChallengeEligibility(data) })
      .catch((error) => console.error("[Gold Miner] Could not check Daily Challenge reward eligibility:", error))
      .finally(() => { if (active) setLoadingChallengeEligibility(false) })
    return () => { active = false }
  }, [isAuthenticated, accessToken])

  const submitChallengeClaim = async () => {
    setChallengeClaimMessage("")
    setChallengeClaiming(true)
    try {
      const { data } = await api.post("/api/goldminer/challenges/reward-claim", {
        walletAddress: challengeWalletAddress.trim(),
      })
      if (data.payoutStatus === "success" && data.status === "paid" && typeof data.txid === "string") {
        setChallengeClaimReceipt({
          walletAddress: data.walletAddress || challengeWalletAddress.trim(),
          txid: data.txid,
          withdrawId: data.withdrawId,
        })
        const { data: winnerData } = await api.get<ChallengeWinnerResponse>("/api/goldminer/challenges/public-winner")
        if (winnerData.success) setChallengeWinner(winnerData.winner)
        setChallengeEligibility((current) => current ? { ...current, eligible: false, alreadyClaimed: true, status: "paid", payoutState: "success" } : current)
        setChallengeClaimOpen(false)
      } else {
        setChallengeClaimMessage("Your claim was recorded, but the transfer result is not confirmed. Please contact support before attempting anything else.")
        setChallengeEligibility((current) => current ? { ...current, eligible: false, alreadyClaimed: true, status: "pending", payoutState: data.payoutStatus || "unknown" } : current)
        setChallengeClaimOpen(false)
      }
    } catch (error: any) {
      setChallengeClaimMessage(error?.data?.error || "Unable to submit the Daily Challenge claim. Please check your wallet address.")
    } finally {
      setChallengeClaiming(false)
    }
  }

  useEffect(() => {
    let active = true
    setLoadingBoard(true)
    setBoardError("")
    api.get<BoardResponse>(`/api/goldminer/leaderboard?period=${period}&limit=100`)
      .then(({ data }) => { if (active) setLeaderboard(data.leaderboard || []) })
      .catch((error) => {
        if (active) {
          setLeaderboard([])
          setBoardError("Leaderboard is temporarily unavailable.")
        }
        console.error("[Gold Miner] Could not load leaderboard:", error)
      })
      .finally(() => { if (active) setLoadingBoard(false) })
    if (isAuthenticated) {
      api.get<RankResponse>(`/api/goldminer/my-rank?period=${period}`)
        .then(({ data }) => { if (active) setMyRank(data) })
        .catch(() => { if (active) setMyRank(null) })
    } else {
      setMyRank(null)
    }
    return () => { active = false }
  }, [period, isAuthenticated])

  useEffect(() => {
    let active = true
    setEligibility(null)
    if (!isAuthenticated) {
      setLoadingEligibility(false)
      return () => { active = false }
    }
    setLoadingEligibility(true)
    api.get<EligibilityResponse>(`/api/goldminer/rewards/eligibility?period=${previousPeriod}`)
      .then(({ data }) => { if (active) setEligibility(data) })
      .catch((error) => {
        if (active) setEligibility(null)
        console.error("[Gold Miner] Could not check reward eligibility:", error)
      })
      .finally(() => { if (active) setLoadingEligibility(false) })
    return () => { active = false }
  }, [previousPeriod, isAuthenticated])

  const completedPeriodKey = useMemo(() => {
    const now = new Date()
    const local = new Date(now.getTime() + 7 * 60 * 60 * 1000)
    if (previousPeriod === "daily") {
      local.setUTCDate(local.getUTCDate() - 1)
      return `${local.getUTCFullYear()}-${String(local.getUTCMonth() + 1).padStart(2, "0")}-${String(local.getUTCDate()).padStart(2, "0")}`
    }
    if (previousPeriod === "monthly") {
      local.setUTCDate(1)
      local.setUTCMonth(local.getUTCMonth() - 1)
      return `${local.getUTCFullYear()}-${String(local.getUTCMonth() + 1).padStart(2, "0")}`
    }
    const weekday = local.getUTCDay() || 7
    local.setUTCDate(local.getUTCDate() - weekday - 6)
    return `${local.getUTCFullYear()}-${String(local.getUTCMonth() + 1).padStart(2, "0")}-${String(local.getUTCDate()).padStart(2, "0")}`
  }, [previousPeriod])

  const submitClaim = async () => {
    setClaimMessage("")
    setClaiming(true)
    try {
      const { data } = await api.post("/api/goldminer/rewards/claim", {
        period: previousPeriod,
        walletAddress: walletAddress.trim(),
      })
      if (data.payoutStatus === "success" && data.status === "paid") {
        const claimedPeriod = (data.period || previousPeriod) as RankingPeriod
        const claimedPeriodKey = data.periodKey || completedPeriodKey
        const claimedRank = Number(data.rank)
        const claimedTxid = typeof data.txid === "string" ? data.txid : null

        // Update the visible Previous Winners row immediately after a confirmed payout.
        // This avoids waiting for the public-winners endpoint to be fetched again.
        if (claimedTxid && Number.isFinite(claimedRank)) {
          setWinners((current) => {
            if (!current) return current
            const periodWinners = current[claimedPeriod]
            if (!periodWinners || periodWinners.periodKey !== claimedPeriodKey) return current
            return {
              ...current,
              [claimedPeriod]: {
                ...periodWinners,
                winners: periodWinners.winners.map((winner) =>
                  winner.rank === claimedRank ? { ...winner, txid: claimedTxid } : winner,
                ),
              },
            }
          })
        }

        setClaimReceipt({
          claimId: data.claimId,
          withdrawId: data.withdrawId,
          period: claimedPeriod,
          periodKey: claimedPeriodKey,
          rank: data.rank,
          amountPi: data.amountPi,
          walletAddress: data.walletAddress || walletAddress.trim(),
          txid: claimedTxid,
          status: "paid",
          payoutStatus: "success",
        })
      } else {
        setClaimMessage("Your claim was recorded, but the transfer result is not yet confirmed. Please contact support before trying again.")
      }
      setClaimOpen(false)
      setEligibility((current) => current ? { ...current, eligible: false, alreadyClaimed: true, status: data.status || "pending" } : current)
    } catch (error: any) {
      setClaimMessage(error?.data?.error || "Unable to submit claim. Please check your wallet address.")
    } finally {
      setClaiming(false)
    }
  }

  const periodDescription = {
    daily: "Scores recorded today",
    weekly: "Scores recorded this week",
    monthly: "Scores recorded this month",
  }[period]

  const rankValue = myRank?.rank ? `#${myRank.rank}` : myRank ? "—" : "—"

  return (
    <main className="gm-app-bg gm-safe-top gm-safe-bottom min-h-[100dvh]">
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 pb-8 pt-7">
        <header className="gm-anim-fade-up flex flex-col items-center gap-2 text-center">
          <GoldMinerLogo className="gm-anim-bob h-[4.5rem] w-[4.5rem]" />
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-primary">Classic arcade</p>
            <h1 className="gm-display text-4xl leading-tight">Gold Miner</h1>
          </div>
        </header>

        <Button size="lg" className="gm-anim-fade-up gm-delay-1 w-full text-lg" onClick={onPlay}>
          <IconPlay className="h-5 w-5" />
          {fresh ? "Play" : "Play again"}
        </Button>
        {playError ? <p className="-mt-2 text-center text-xs text-destructive">{playError}</p> : null}
        <div className="gm-anim-fade-up gm-delay-1 grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={() => setChallengeOpen(true)}>Daily Challenge</Button>
          <Button variant="outline" onClick={() => setProfileOpen(true)}>Miner Profile</Button>
          <Button variant="outline" onClick={onPractice}>Practice</Button>
          <Button variant="outline" onClick={() => setRulesOpen(true)}>Rules and Prizes</Button>
        </div>
        <RulesDialog open={rulesOpen} onOpenChange={setRulesOpen} />
        <ProfileDialog open={profileOpen} onOpenChange={setProfileOpen} record={record} history={history} username={sdk?.user.username || "Miner"} />
        <ChallengeDialog open={challengeOpen} onOpenChange={setChallengeOpen} history={history} signedIn={isAuthenticated} message={playError} onStart={() => { setChallengeOpen(false); onStartChallenge() }} />
        {playAllowance ? (
          <div className="gm-anim-fade-up gm-delay-1 -mt-2 space-y-1 px-1">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="text-foreground/65">Daily free plays</span>
              <span className="gm-nums">{playAllowance.freeUsed}/{playAllowance.freeLimit}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-secondary">
              <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${Math.min(100, (playAllowance.freeUsed / playAllowance.freeLimit) * 100)}%` }} />
            </div>
            {playAllowance.bonusAvailable > 0 ? <p className="text-[11px] text-foreground/60">Extra plays available: {playAllowance.bonusAvailable}</p> : null}
          </div>
        ) : loadingPlays ? <p className="-mt-2 text-center text-[11px] text-foreground/50">Loading daily plays…</p> : null}

        <Card className="gm-anim-fade-up gm-delay-1 !p-0 overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-4 pt-4">
            <div>
              <div className="flex items-center gap-2">
                <IconTrophy className="h-5 w-5 text-primary" />
                <h2 className="gm-display text-xl">Previous Winners</h2>
              </div>
              <p className="mt-1 text-xs text-foreground/60">Final Top 3 · Prize results</p>
            </div>
            <span className="rounded-full border border-[color:var(--gm-line)] bg-secondary px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-foreground/65">Winners</span>
          </div>
          <div className="mx-4 mt-4 grid grid-cols-2 rounded-xl border-2 border-[color:var(--gm-line)] bg-secondary p-1">
            {VISIBLE_PERIODS.map((item) => (
              <button key={item.id} type="button" onClick={() => setPreviousPeriod(item.id)} aria-pressed={previousPeriod === item.id}
                className={`rounded-lg px-2 py-2.5 text-[10px] font-extrabold uppercase tracking-wide transition-all ${previousPeriod === item.id ? "bg-primary text-primary-foreground shadow-[0_2px_0_var(--gm-line)]" : "text-foreground/65 hover:bg-card hover:text-foreground"}`}>
                {item.id === "daily" ? "Yesterday" : item.id === "weekly" ? "Last week" : "Last month"}
              </button>
            ))}
          </div>
          <div className="px-4 pb-3 pt-3">
            {(() => {
              const periodWinners = winners?.[previousPeriod]
              return (
                <>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-primary">{PERIOD_LABELS[previousPeriod]}</span>
                    <span className="text-[10px] text-foreground/50">
                      {periodWinners ? dateLabel(periodWinners.periodKey, previousPeriod) : loadingWinners ? "Loading…" : "No completed period"}
                    </span>
                  </div>
                  {[1, 2, 3].map((rank) => {
                    const winner = periodWinners?.winners?.find((entry) => entry.rank === rank)
                    return (
                      <div key={rank} className="flex items-center gap-3 border-b border-[color:var(--gm-line)] py-2 last:border-0">
                        <span className={`gm-nums w-7 text-center text-sm font-bold ${rank === 1 ? "text-primary" : "text-foreground/60"}`}>#{rank}</span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-bold">{winner?.username || (loadingWinners ? "Loading…" : "—")}</p>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <p className="text-[10px] text-foreground/50">{rank === 1 ? "1st place" : rank === 2 ? "2nd place" : "3rd place"}</p>
                            {winner?.txid ? (
                              <a
                                href={`https://blockexplorer.minepi.com/transactions/${encodeURIComponent(winner.txid)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                title={`View transaction ${winner.txid} on Pi BlockExplorer`}
                                className="text-[10px] font-semibold text-primary underline decoration-primary/50 underline-offset-2 hover:decoration-primary"
                              >
                                TxID: {`${winner.txid.slice(0, 8)}…${winner.txid.slice(-6)}`}
                              </a>
                            ) : null}
                          </div>
                        </div>
                        <span className="gm-nums text-sm font-bold text-primary">{winner ? `${winner.amountPi} π` : `${PRIZES[previousPeriod][rank - 1]} π`}</span>
                      </div>
                    )
                  })}
                </>
              )
            })()}
            {isAuthenticated && eligibility?.eligible && eligibility.period === previousPeriod ? (
              <Button className="mt-3 w-full" onClick={() => { setClaimMessage(""); setClaimOpen(true) }}>
                Claim {eligibility.amountPi} π prize
              </Button>
            ) : null}
            {isAuthenticated && loadingEligibility ? (
              <p className="mt-2 text-center text-[10px] text-foreground/50">Checking claim eligibility…</p>
            ) : null}
            {isAuthenticated && eligibility?.alreadyClaimed && eligibility.period === previousPeriod ? (
              <p className="mt-2 text-center text-[10px] text-foreground/55">Your claim for this period has already been submitted.</p>
            ) : null}
          </div>
          <div className="border-t-2 border-[color:var(--gm-line)] bg-secondary/70 px-4 py-2.5 text-center text-[10px] text-foreground/55">
            Final results from completed periods · Current rankings below may change
          </div>
        </Card>

        <Card className="gm-anim-fade-up gm-delay-1 !p-0 overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-4 pt-4">
            <div>
              <div className="flex items-center gap-2">
                <IconTrophy className="h-5 w-5 text-primary" />
                <h2 className="gm-display text-xl">Daily Challenge Winner</h2>
              </div>
              <p className="mt-1 text-xs text-foreground/60">Verified winner · 1 π prize</p>
            </div>
            <span className="rounded-full border border-[color:var(--gm-line)] bg-secondary px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-foreground/65">Daily</span>
          </div>
          <div className="px-4 pb-3 pt-3">
            {loadingChallengeWinner ? (
              <p className="py-3 text-center text-xs text-foreground/50">Loading final challenge result…</p>
            ) : challengeWinner ? (
              <div className="flex items-center gap-3 border-b border-[color:var(--gm-line)] py-2">
                <span className="gm-nums w-7 text-center text-lg font-bold text-primary">#1</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{challengeWinner.username}</p>
                  <p className="text-[10px] text-foreground/55">{challengeWinner.challengeTitle} · {dateLabel(challengeWinner.dayKey, "daily")}</p>
                  <p className="text-[10px] text-foreground/65">Achievement: <span className="gm-nums">{formatScore(challengeWinner.achievement)} {challengeWinner.unit}</span></p>
                  <p className="text-[10px] text-foreground/55">{challengeWinner.claimStatus === "paid" ? "Prize paid" : challengeWinner.claimStatus === "unclaimed" ? "Awaiting winner claim" : "Claim submitted · payout pending/review"}</p>
                  {challengeWinner.txid ? (
                    <a href={`https://blockexplorer.minepi.com/transactions/${encodeURIComponent(challengeWinner.txid)}`} target="_blank" rel="noopener noreferrer" className="text-[10px] font-semibold text-primary underline decoration-primary/50 underline-offset-2">TxID: {`${challengeWinner.txid.slice(0, 8)}…${challengeWinner.txid.slice(-6)}`}</a>
                  ) : null}
                </div>
                <span className="gm-nums text-sm font-bold text-primary">{challengeWinner.amountPi} π</span>
              </div>
            ) : (
              <p className="py-3 text-center text-xs text-foreground/50">No verified Daily Challenge winner yet.</p>
            )}
            {isAuthenticated && challengeEligibility?.eligible ? (
              <Button className="mt-3 w-full" onClick={() => { setChallengeClaimMessage(""); setChallengeClaimOpen(true) }}>
                Claim 1 π Daily Challenge prize
              </Button>
            ) : null}
            {isAuthenticated && loadingChallengeEligibility ? (
              <p className="mt-2 text-center text-[10px] text-foreground/50">Checking challenge reward eligibility…</p>
            ) : null}
            {isAuthenticated && challengeEligibility?.alreadyClaimed ? (
              <p className="mt-2 text-center text-[10px] text-foreground/55">
                {challengeEligibility.payoutState === "success" ? "Your Daily Challenge reward has been paid." : "Your Daily Challenge claim has been submitted and may require reconciliation."}
              </p>
            ) : null}
            {challengeClaimMessage ? <p className="mt-2 break-words text-center text-[10px] text-destructive">{challengeClaimMessage}</p> : null}
          </div>
          <div className="border-t-2 border-[color:var(--gm-line)] bg-secondary/70 px-4 py-2.5 text-center text-[10px] text-foreground/55">
            Winner is determined from completed Daily Challenge attempts · TxID appears after successful payment
          </div>
        </Card>

        <Card className="gm-anim-fade-up gm-delay-1 !p-0 overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-4 pt-4">
            <div>
              <div className="flex items-center gap-2">
                <IconTrophy className="h-5 w-5 text-primary" />
                <h2 className="gm-display text-xl">Leaderboard</h2>
              </div>
              <p className="mt-1 text-xs text-foreground/60">{periodDescription}</p>
            </div>
            <span className="rounded-full border border-[color:var(--gm-line)] bg-secondary px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-foreground/65">Live Top 100</span>
          </div>
          <div className="mx-4 mt-4 grid grid-cols-2 rounded-xl border-2 border-[color:var(--gm-line)] bg-secondary p-1">
            {VISIBLE_PERIODS.map((item) => (
              <button key={item.id} type="button" onClick={() => setPeriod(item.id)} aria-pressed={period === item.id}
                className={`rounded-lg px-2 py-2.5 text-sm font-bold transition-all ${period === item.id ? "bg-primary text-primary-foreground shadow-[0_2px_0_var(--gm-line)]" : "text-foreground/65 hover:bg-card hover:text-foreground"}`}>
                {item.label}
              </button>
            ))}
          </div>
          <div className="max-h-[310px] overflow-y-auto overscroll-contain px-4 py-3">
            {loadingBoard ? <p className="py-8 text-center text-sm text-foreground/55">Loading leaderboard…</p> :
              boardError ? <p className="py-8 text-center text-sm text-destructive">{boardError}</p> :
              leaderboard.length === 0 ? <p className="py-8 text-center text-sm text-foreground/55">No scores recorded for this period yet.</p> :
              <div className="space-y-2">
                {leaderboard.map((player) => (
                  <div key={`${player.rank}-${player.username}`} className="flex items-center gap-3 rounded-lg border border-[color:var(--gm-line)] bg-secondary/55 px-3 py-2.5">
                    <span className={`gm-nums w-7 text-center text-sm font-black ${player.rank <= 3 ? "text-primary" : "text-foreground/55"}`}>#{player.rank}</span>
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold">{player.username}</span>
                    <span className="gm-nums text-sm font-bold">{formatScore(player.score)}</span>
                  </div>
                ))}
              </div>
            }
          </div>
        </Card>

        <Dialog open={playLimitOpen} onOpenChange={setPlayLimitOpen}>
          <DialogContent className="max-w-sm rounded-2xl border-2 border-[color:var(--gm-line)] bg-card">
            <DialogHeader>
              <DialogTitle className="gm-display text-xl">Daily free plays used</DialogTitle>
              <DialogDescription>
                You have used all {playAllowance?.freeLimit ?? 10} free plays for today. Your {playAllowance?.freeLimit ?? 10} free plays reset daily at 00:00 (UTC+7). Unused free plays do not carry over.
              </DialogDescription>
            </DialogHeader>
            <div className="rounded-xl bg-secondary p-3 text-sm">
              <div className="flex items-center justify-between"><span className="text-muted-foreground">Free plays</span><strong>{playAllowance ? `${playAllowance.freeUsed}/${playAllowance.freeLimit}` : "10/10"}</strong></div>            
            </div>
            <div className="flex flex-col gap-2">
              <Button variant="outline" disabled={playAdBusy || playPurchaseBusy || !playAdStatus || playAdStatus.remaining <= 0 || !accessToken} onClick={watchAdForExtraPlay}>
                <IconPlay className="mr-2 h-4 w-4" />
                {playAdBusy ? "Waiting for rewarded ad…" : `Watch Ad · +1 Play (${playAdStatus?.watched ?? "…"}/${playAdStatus?.dailyLimit ?? 6})`}
              </Button>
              <Button disabled={playPurchaseBusy || playAdBusy || !sdk} onClick={buyExtraPlay}>
                {playPurchaseBusy ? "Processing Pi payment…" : "Pay 0.1 Pi · +1 Play"}
              </Button>
            </div>
            <div className="border-t border-[color:var(--gm-line)] pt-3">
              <Button
                className="w-full !border-green-500 !bg-green-600 font-bold !text-white shadow-md shadow-green-900/15 transition-colors hover:!bg-green-700 focus-visible:!ring-2 focus-visible:!ring-green-500 focus-visible:!ring-offset-2"
                onClick={() => {
                  setPlayLimitOpen(false);
                  onCasualPlay();
                }}
              >
                <IconPlay className="mr-2 h-4 w-4" />
                Play for Fun · Unlimited
              </Button>
              <p className="mt-1.5 text-center text-[11px] text-muted-foreground">No leaderboard · No rewards · Starts at Level 1</p>
            </div>
            {playAdStatus?.remaining === 0 ? <p className="text-xs text-muted-foreground">You have reached the shared limit of 6 rewarded ads today.</p> : null}
            {playPurchaseMessage ? <p className="break-words text-xs text-muted-foreground">{playPurchaseMessage}</p> : null}
            <DialogFooter className="flex-col-reverse sm:flex-row">
              <Button variant="outline" disabled={playPurchaseBusy || playAdBusy} onClick={() => setPlayLimitOpen(false)}>Close</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={challengeClaimOpen} onOpenChange={(open) => { if (!challengeClaiming) setChallengeClaimOpen(open) }}>
          <DialogContent className="max-w-sm rounded-2xl border-2 border-[color:var(--gm-line)] bg-card">
            <DialogHeader>
              <DialogTitle className="gm-display text-xl">Claim Daily Challenge prize</DialogTitle>
              <DialogDescription>
                You are the verified winner of {challengeEligibility?.challengeTitle || "the previous Daily Challenge"}. Enter your Pi Mainnet wallet address to receive 1 Pi.
              </DialogDescription>
            </DialogHeader>
            <input
              value={challengeWalletAddress}
              onChange={(event) => setChallengeWalletAddress(event.target.value.toUpperCase().replace(/\s/g, ""))}
              placeholder="Pi wallet address (G...)"
              autoComplete="off"
              maxLength={56}
              className="w-full rounded-xl border-2 border-[color:var(--gm-line)] bg-secondary px-3 py-3 text-sm outline-none focus:border-primary"
            />
            {challengeClaimMessage ? <p className="break-words text-xs text-destructive">{challengeClaimMessage}</p> : null}
            <DialogFooter className="flex-col-reverse sm:flex-row">
              <Button variant="outline" disabled={challengeClaiming} onClick={() => setChallengeClaimOpen(false)}>Cancel</Button>
              <Button disabled={challengeClaiming || !/^G[A-Z2-7]{55}$/.test(challengeWalletAddress.trim())} onClick={submitChallengeClaim}>
                {challengeClaiming ? "Submitting…" : "Confirm claim"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <Dialog open={!!challengeClaimReceipt} onOpenChange={(open) => { if (!open) setChallengeClaimReceipt(null) }}>
          <DialogContent className="max-w-sm rounded-2xl border-2 border-[color:var(--gm-line)] bg-card">
            <DialogHeader>
              <DialogTitle className="gm-display text-xl text-primary">Daily Challenge reward paid</DialogTitle>
              <DialogDescription>Your 1 Pi prize has been transferred to your Pi wallet.</DialogDescription>
            </DialogHeader>
            {challengeClaimReceipt ? (
              <div className="space-y-3 rounded-xl bg-secondary p-3 text-xs">
                <div><span className="text-muted-foreground">Amount</span><p className="gm-nums text-sm font-bold">1 π</p></div>
                <div><span className="text-muted-foreground">Recipient wallet</span><p className="break-all">{challengeClaimReceipt.walletAddress}</p></div>
                <div><span className="text-muted-foreground">Transaction</span><a className="break-all font-semibold text-primary underline" href={`https://blockexplorer.minepi.com/transactions/${encodeURIComponent(challengeClaimReceipt.txid)}`} target="_blank" rel="noopener noreferrer">{challengeClaimReceipt.txid}</a></div>
              </div>
            ) : null}
            <DialogFooter><Button className="w-full" onClick={() => setChallengeClaimReceipt(null)}>Done</Button></DialogFooter>
          </DialogContent>
        </Dialog>
        <Dialog open={claimOpen} onOpenChange={(open) => { if (!claiming) setClaimOpen(open) }}>
          <DialogContent className="max-w-sm rounded-2xl border-2 border-[color:var(--gm-line)] bg-card">
            <DialogHeader>
              <DialogTitle className="gm-display text-xl">Claim your prize</DialogTitle>
              <DialogDescription>
                You ranked #{eligibility?.rank} in {PERIOD_LABELS[previousPeriod]}. Enter the Pi wallet address where you want to receive {eligibility?.amountPi} Pi.
              </DialogDescription>
            </DialogHeader>
            <input
              value={walletAddress}
              onChange={(event) => setWalletAddress(event.target.value.toUpperCase().replace(/\s/g, ""))}
              placeholder="Pi wallet address (G...)"
              autoComplete="off"
              maxLength={56}
              className="w-full rounded-xl border-2 border-[color:var(--gm-line)] bg-secondary px-3 py-3 text-sm outline-none focus:border-primary"
            />
            {claimMessage ? <p className="break-words text-xs text-destructive">{claimMessage}</p> : null}
            <DialogFooter className="flex-col-reverse sm:flex-row">
              <Button variant="outline" disabled={claiming} onClick={() => setClaimOpen(false)}>Cancel</Button>
              <Button disabled={claiming || !/^G[A-Z2-7]{55}$/.test(walletAddress.trim())} onClick={submitClaim}>
                {claiming ? "Submitting…" : "Confirm claim"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={!!claimReceipt} onOpenChange={(open) => { if (!open) setClaimReceipt(null) }}>
          <DialogContent className="max-w-sm rounded-2xl border-2 border-[color:var(--gm-line)] bg-card">
            <DialogHeader>
              <DialogTitle className="gm-display text-xl text-primary">Reward paid successfully</DialogTitle>
              <DialogDescription>Your Gold Miner prize has been transferred to your Pi wallet.</DialogDescription>
            </DialogHeader>
            {claimReceipt ? (
              <div className="space-y-3 rounded-xl bg-secondary p-3 text-sm">
                <div className="flex justify-between gap-3"><span className="text-muted-foreground">Amount</span><strong>{claimReceipt.amountPi} Pi</strong></div>
                <div className="flex justify-between gap-3"><span className="text-muted-foreground">Ranking</span><strong>#{claimReceipt.rank}</strong></div>
                <div className="flex justify-between gap-3"><span className="text-muted-foreground">Reward period</span><strong>{PERIOD_LABELS[claimReceipt.period]} · {dateLabel(claimReceipt.periodKey, claimReceipt.period)}</strong></div>
                <div className="space-y-1"><span className="text-muted-foreground">Recipient wallet</span><p className="break-all text-xs">{claimReceipt.walletAddress}</p></div>
                <div className="space-y-1"><span className="text-muted-foreground">TxID</span><p className="break-all text-xs">{claimReceipt.txid || "Unavailable"}</p></div>
              </div>
            ) : null}
            <DialogFooter>
              <Button className="w-full" onClick={() => setClaimReceipt(null)}>Done</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <div className="gm-anim-fade-up gm-delay-2 flex gap-2">
          <StatTile label="Best level" value={record.bestLevel > 0 ? String(record.bestLevel) : "—"} icon={<IconLayers className="h-3.5 w-3.5" />} />
          <StatTile label="High score" value={record.bestScore > 0 ? formatScore(record.bestScore) : "—"} icon={<IconTrophy className="h-3.5 w-3.5" />} />
          <StatTile label="Your rank" value={rankValue} icon={<IconTrophy className="h-3.5 w-3.5" />} />
        </div>
        {statsError ? <p className="text-center text-xs text-destructive" role="status">Personal stats could not be loaded from the server. Please refresh to try again.</p> : null}

      </div>
    </main>
  )
}
