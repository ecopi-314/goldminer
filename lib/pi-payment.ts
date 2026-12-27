import type { PiGameSdk, PiPaymentCallbacks } from "@/contexts/pi-auth-context";
import { api } from "@/lib/api";

export const GOLD_MINER_BOOSTER_PRICE_PI = 0.1 as const;

export type GoldMinerBoosterType = "time_15s" | "gold_x2" | "diamond_x2" | "bomb_1" | "power_12s";
export type BoosterInventory = Record<GoldMinerBoosterType, number>;

export const EMPTY_BOOSTER_INVENTORY: BoosterInventory = {
  time_15s: 0,
  gold_x2: 0,
  diamond_x2: 0,
  bomb_1: 0,
  power_12s: 0,
};

export interface RewardedAdStatus {
  watched: number;
  dailyLimit: number;
  remaining: number;
  boosters: BoosterInventory;
}

export async function getRewardedAdStatus(accessToken: string): Promise<RewardedAdStatus> {
  const { data } = await api.post<{ success: boolean } & RewardedAdStatus>(
    "/api/goldminer/ads/status",
    { accessToken },
  );
  if (!data?.success) throw new Error("Unable to load daily ad limit.");
  return {
    watched: Number(data.watched) || 0,
    dailyLimit: Number(data.dailyLimit) || 6,
    remaining: Number(data.remaining) || 0,
    boosters: { ...EMPTY_BOOSTER_INVENTORY, ...data.boosters },
  };
}

export async function logRewardedAd(
  accessToken: string,
  boostType: GoldMinerBoosterType,
  adId?: string,
  playMode: "ranked" | "casual" = "ranked",
): Promise<RewardedAdStatus> {
  let data: ({ success: boolean; error?: string } & RewardedAdStatus)
  try {
    ({ data } = await api.post<{ success: boolean; error?: string } & RewardedAdStatus>(
      "/api/goldminer/ads/log",
      {
        accessToken,
        boost_type: boostType,
        play_mode: playMode,
        status: "completed",
        ad_id: adId || null,
        request_id: crypto.randomUUID(),
      },
    ));
  } catch (error) {
    const apiError = error as { data?: { error?: string } }
    throw new Error(apiError.data?.error || (error instanceof Error ? error.message : "Unable to record rewarded ad."))
  }
  if (!data?.success) throw new Error(data?.error || "Unable to record rewarded ad.");
  return {
    watched: Number(data.watched) || 0,
    dailyLimit: Number(data.dailyLimit) || 6,
    remaining: Number(data.remaining) || 0,
    boosters: { ...EMPTY_BOOSTER_INVENTORY, ...data.boosters },
  };
}


export interface PlayAllowance {
  freeLimit: number;
  freeUsed: number;
  freeRemaining: number;
  bonusAvailable: number;
  resetTimezone: string;
  canPlay: boolean;
}

export async function getPlayAllowance(accessToken: string): Promise<PlayAllowance> {
  const { data } = await api.post<{ success: boolean; canPlay: boolean } & PlayAllowance>(
    "/api/goldminer/plays/status", { accessToken },
  );
  if (!data?.success) throw new Error("Unable to load daily plays.");
  return data;
}

export async function rewardExtraPlayForAd(accessToken: string): Promise<PlayAllowance> {
  const adResult = await showRewardedBoosterAd();
  const { data } = await api.post<{ success: boolean; granted: boolean; error?: string } & PlayAllowance>(
    "/api/goldminer/plays/reward-ad",
    { accessToken, adId: adResult.adId || null, requestId: crypto.randomUUID() },
  );
  if (!data?.success || !data.granted) throw new Error(data?.error || "The rewarded ad could not be recorded.");
  return data;
}

export function purchaseExtraPlay(sdk: PiGameSdk): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const fail = (error: Error) => { if (!settled) { settled = true; reject(error); } };
    const callbacks: PiPaymentCallbacks = {
      onReadyForServerApproval: async (paymentId) => {
        const { data } = await api.post<{ success: boolean; approved: boolean; error?: string }>(
          "/api/goldminer/plays/approve", { accessToken: sdk.accessToken, paymentId },
        );
        if (!data?.success || !data.approved) throw new Error(data?.error || "Pi payment approval failed.");
      },
      onReadyForServerCompletion: async (paymentId, txid) => {
        const { data } = await api.post<{ success: boolean; granted: boolean; error?: string }>(
          "/api/goldminer/plays/complete", { accessToken: sdk.accessToken, paymentId, txid },
        );
        if (!data?.success || !data.granted) throw new Error(data?.error || "Extra play could not be delivered.");
        if (!settled) { settled = true; resolve(); }
      },
      onCancel: () => fail(new Error("Pi payment cancelled.")),
      onError: (error) => fail(error instanceof Error ? error : new Error(String(error || "Pi payment failed."))),
    };
    try {
      sdk.createPayment({
        amount: 0.1,
        memo: "Gold Miner: 1 Extra Play",
        metadata: { app: "goldminer", purpose: "extra_play_purchase", buyerUid: sdk.user.uid },
      }, callbacks);
    } catch (error) {
      fail(error instanceof Error ? error : new Error("Unable to start Pi payment."));
    }
  });
}

export async function recoverIncompletePlayPayment(accessToken: string, payment: unknown): Promise<boolean> {
  if (!payment || typeof payment !== "object") return false;
  const dto = payment as { identifier?: unknown; metadata?: { app?: unknown; purpose?: unknown }; transaction?: { txid?: unknown } };
  const paymentId = typeof dto.identifier === "string" ? dto.identifier : "";
  const txid = typeof dto.transaction?.txid === "string" ? dto.transaction.txid : "";
  if (!paymentId || !txid || dto.metadata?.app !== "goldminer" || dto.metadata?.purpose !== "extra_play_purchase") return false;
  await api.post("/api/goldminer/plays/approve", { accessToken, paymentId });
  const { data } = await api.post<{ success: boolean; granted: boolean }>(
    "/api/goldminer/plays/complete", { accessToken, paymentId, txid },
  );
  return Boolean(data?.success && data.granted);
}

export const GOLD_MINER_BOOSTERS: Record<GoldMinerBoosterType, {
  label: string;
  description: string;
  memo: string;
}> = {
  time_15s: {
    label: "+15 Seconds",
    description: "Add 15 seconds to the current level.",
    memo: "Gold Miner Booster: +15 Seconds",
  },
  gold_x2: {
    label: "2× Gold Rewards",
    description: "Double gold points for the current level only.",
    memo: "Gold Miner Booster: 2x Gold Rewards",
  },
  diamond_x2: {
    label: "2× Diamond Rewards",
    description: "Double diamond points for the current level only. Available from Level 18.",
    memo: "Gold Miner Booster: 2x Diamond Rewards",
  },
  bomb_1: {
    label: "+1 Bomb",
    description: "Add one dynamite to your inventory.",
    memo: "Gold Miner Booster: +1 Bomb",
  },
  power_12s: {
    label: "Power Boost",
    description: "Activate the Lucky Bag or Booster power effect: pull items faster for 12 seconds.",
    memo: "Gold Miner Booster: Power Boost",
  },
};

export async function getBoosterInventory(accessToken: string): Promise<BoosterInventory> {
  const { data } = await api.post<{ success: boolean; inventory: BoosterInventory }>(
    "/api/goldminer/boosters/inventory",
    { accessToken },
  );
  if (!data?.success || !data.inventory) throw new Error("Unable to load Booster inventory.");
  return { ...EMPTY_BOOSTER_INVENTORY, ...data.inventory };
}

export async function consumeBooster(
  accessToken: string,
  boosterType: GoldMinerBoosterType,
): Promise<number> {
  const { data } = await api.post<{ success: boolean; quantity: number; error?: string }>(
    "/api/goldminer/boosters/consume",
    { accessToken, boosterType },
  );
  if (!data?.success) throw new Error(data?.error || "Unable to use Booster.");
  return Number(data.quantity) || 0;
}

export function purchaseBooster(
  sdk: PiGameSdk,
  boosterType: GoldMinerBoosterType,
): Promise<void> {
  const booster = GOLD_MINER_BOOSTERS[boosterType];
  return new Promise((resolve, reject) => {
    let settled = false;
    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };
    const callbacks: PiPaymentCallbacks = {
      onReadyForServerApproval: async (paymentId) => {
        const { data } = await api.post<{ success: boolean; approved: boolean; error?: string }>(
          "/api/goldminer/boosters/approve",
          { accessToken: sdk.accessToken, paymentId, boosterType },
        );
        if (!data?.success || !data.approved) {
          throw new Error(data?.error || "Payment approval failed.");
        }
      },
      onReadyForServerCompletion: async (paymentId, txid) => {
        const { data } = await api.post<{ success: boolean; granted: boolean; error?: string }>(
          "/api/goldminer/boosters/complete",
          { accessToken: sdk.accessToken, paymentId, txid, boosterType },
        );
        if (!data?.success || !data.granted) {
          throw new Error(data?.error || "Booster delivery could not be verified.");
        }
        if (!settled) {
          settled = true;
          resolve();
        }
      },
      onCancel: () => fail(new Error("Payment cancelled.")),
      onError: (error) => fail(error instanceof Error ? error : new Error(String(error || "Pi payment failed."))),
    };

    try {
      sdk.createPayment({
        amount: GOLD_MINER_BOOSTER_PRICE_PI,
        memo: booster.memo,
        metadata: {
          app: "goldminer",
          purpose: "booster_purchase",
          boosterType,
          buyerUid: sdk.user.uid,
        },
      }, callbacks);
    } catch (error) {
      fail(error instanceof Error ? error : new Error("Unable to start Pi payment."));
    }
  });
}

/** Recover a blockchain-submitted payment interrupted before server completion. */
export async function recoverIncompleteBoosterPayment(
  accessToken: string,
  payment: unknown,
): Promise<boolean> {
  if (!payment || typeof payment !== "object") return false;
  const dto = payment as {
    identifier?: unknown;
    metadata?: { app?: unknown; purpose?: unknown; boosterType?: unknown };
    transaction?: { txid?: unknown };
  };
  const paymentId = typeof dto.identifier === "string" ? dto.identifier : "";
  const boosterType = dto.metadata?.boosterType;
  const txid = typeof dto.transaction?.txid === "string" ? dto.transaction.txid : "";
  if (!paymentId || dto.metadata?.app !== "goldminer" ||
      dto.metadata?.purpose !== "booster_purchase" ||
      (boosterType !== "time_15s" && boosterType !== "gold_x2" && boosterType !== "diamond_x2" && boosterType !== "bomb_1" && boosterType !== "power_12s") || !txid) {
    return false;
  }

  await api.post("/api/goldminer/boosters/approve", { accessToken, paymentId, boosterType });
  const { data } = await api.post<{ success: boolean; granted: boolean }>(
    "/api/goldminer/boosters/complete",
    { accessToken, paymentId, txid, boosterType },
  );
  return Boolean(data?.success && data.granted);
}


/**
 * Rewarded ad flow for the current temporary product policy.
 * Returns only after the Pi SDK reports AD_REWARDED. The caller must then
 * record that result through the Gold Miner backend before granting a Booster.
 * This client signal is not independently verifiable and can be spoofed.
 */
export async function showRewardedBoosterAd(): Promise<{ adId?: string }> {
  const ads = window.Pi?.Ads;
  if (!ads) {
    throw new Error("Pi rewarded ads are not available in this Pi Browser version.");
  }

  const readiness = await ads.isAdReady("rewarded");
  if (!readiness.ready) {
    const requested = await ads.requestAd("rewarded");
    if (requested.result !== "AD_LOADED") {
      throw new Error("A rewarded ad is not available right now. Please try again later.");
    }
  }

  const result = await ads.showAd("rewarded");
  if (result.result !== "AD_REWARDED") {
    const messages: Record<string, string> = {
      AD_CLOSED: "The ad was closed before the reward was completed.",
      AD_DISPLAY_ERROR: "The rewarded ad could not be displayed.",
      AD_NETWORK_ERROR: "Pi Ads network error. Please try again.",
      AD_NOT_AVAILABLE: "No rewarded ad is available right now.",
      ADS_NOT_SUPPORTED: "Please update Pi Browser to use rewarded ads.",
      USER_UNAUTHENTICATED: "Please sign in to Pi Network again.",
    };
    throw new Error(messages[result.result] || "Rewarded ad was not completed.");
  }
  return { adId: typeof result.adId === "string" ? result.adId : undefined };
}
