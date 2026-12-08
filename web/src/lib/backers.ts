"use client";

import { formatUnits, parseUnits, type Address } from "viem";
import { useReadContract, useReadContracts } from "wagmi";
import { ELYSIUM, IS_LIVE, SITE } from "@/config/site";
import { elyResolverAbi, erc20Abi } from "./abis";
import { backers, ZERO } from "./coins";

export const HYPE = ZERO;
export const BPS = 10_000;

/** The contract's stages: raising pledges, paying out in parts, stopped (refunds open), fully paid out. */
export const STATE = { Funding: 0, Active: 1, Stopped: 2, Done: 3 } as const;

export type Campaign = {
  id: bigint;
  creator: Address;
  token: Address; // ZERO = HYPE
  goal: bigint;
  raised: bigint;
  released: bigint;
  objections: bigint;
  createdAt: number;
  deadline: number;
  reviewEnds: number; // 0 while no review is open
  lastActionAt: number;
  endedAt: number;
  reviewPeriod: number;
  backers: number;
  feeBps: number;
  nextPart: number;
  round: number;
  state: number;
  plan: number[]; // basis points per part
  title: string;
  about: string;
  update: string;
};

type Raw = {
  creator: Address;
  token: Address;
  goal: bigint;
  raised: bigint;
  released: bigint;
  objections: bigint;
  createdAt: number;
  deadline: number;
  reviewEnds: number;
  lastActionAt: number;
  endedAt: number;
  reviewPeriod: number;
  backers: number;
  feeBps: number;
  nextPart: number;
  round: number;
  state: number;
  plan: readonly number[];
  title: string;
  about: string;
  update: string;
};

export const toCampaign = (id: bigint, r: Raw): Campaign => ({
  id,
  creator: r.creator,
  token: r.token,
  goal: r.goal,
  raised: r.raised,
  released: r.released,
  objections: r.objections,
  createdAt: Number(r.createdAt),
  deadline: Number(r.deadline),
  reviewEnds: Number(r.reviewEnds),
  lastActionAt: Number(r.lastActionAt),
  endedAt: Number(r.endedAt),
  reviewPeriod: Number(r.reviewPeriod),
  backers: Number(r.backers),
  feeBps: Number(r.feeBps),
  nextPart: Number(r.nextPart),
  round: Number(r.round),
  state: Number(r.state),
  plan: r.plan.map(Number),
  title: r.title,
  about: r.about,
  update: r.update,
});

/** Still taking pledges (by the viewer's clock; 0 before the page has one). */
export const isFunding = (c: Campaign, now: number) => c.state === STATE.Funding && (!now || now < c.deadline);
/** Past the deadline with the goal met, waiting for the first release. */
export const isReached = (c: Campaign, now: number) => c.state === STATE.Funding && !!now && now >= c.deadline && c.raised >= c.goal;
/** Past the deadline short of the goal: every backer can take their whole pledge back. */
export const isFailed = (c: Campaign, now: number) => c.state === STATE.Funding && !!now && now >= c.deadline && c.raised < c.goal;
export const reviewOpen = (c: Campaign, now: number) => c.state === STATE.Active && c.reviewEnds > 0 && (!now || now < c.reviewEnds);
export const reviewOver = (c: Campaign, now: number) => c.state === STATE.Active && c.reviewEnds > 0 && !!now && now >= c.reviewEnds;
/** Backers holding at least half of what was raised have objected: the part under review would stop the campaign. */
export const blocked = (c: Campaign) => c.raised > 0n && c.objections * 2n >= c.raised;

/** What each part pays (fee included), from what's raised; the last part takes any rounding. */
export function partAmounts(c: Pick<Campaign, "raised" | "plan">) {
  let sum = 0n;
  return c.plan.map((bps, i) => {
    const v = i + 1 === c.plan.length ? c.raised - sum : (c.raised * BigInt(bps)) / BigInt(BPS);
    sum += v;
    return v;
  });
}

/** The fee on a payout to the creator (HYPE only). */
export const feeOn = (c: Pick<Campaign, "token" | "feeBps">, amount: bigint) => (c.token === HYPE ? (amount * BigInt(c.feeBps)) / BigInt(BPS) : 0n);
export const pctOf = (part: bigint, whole: bigint) => (whole > 0n ? Number((part * 10_000n) / whole) / 100 : 0);
export const planText = (plan: readonly number[]) => (plan.length === 1 ? "All at once" : plan.map((b) => `${b / 100}%`).join(" · "));

export type Tone = "gold" | "sea" | "amber" | "dim";

/** Where a campaign stands, in words and a colour, by the viewer's clock (0 before the page has a clock). */
export function status(c: Campaign, now: number): { text: string; tone: Tone } {
  const n = c.plan.length;
  if (c.state === STATE.Done) return { text: "Funded · fully paid out", tone: "gold" };
  if (c.state === STATE.Stopped) return { text: c.released > 0n ? "Stopped · refunds open" : "Called off · refunds open", tone: "amber" };
  if (c.state === STATE.Active) {
    if (reviewOpen(c, now)) return { text: `Review · part ${c.nextPart + 1} of ${n}`, tone: "sea" };
    if (reviewOver(c, now)) return { text: blocked(c) ? "Objected · stops on release" : `Part ${c.nextPart + 1} ready`, tone: blocked(c) ? "amber" : "gold" };
    return { text: `Funded · ${c.nextPart} of ${n} parts paid`, tone: "gold" };
  }
  if (isReached(c, now)) return { text: "Goal reached · ready", tone: "gold" };
  if (isFailed(c, now)) return { text: "Missed goal · refunds open", tone: "amber" };
  return { text: `Funding · ${Math.floor(pctOf(c.raised, c.goal))}%`, tone: "sea" };
}

export const toneClass = { gold: "border-gold/60 text-gold", sea: "border-sea/50 text-sea", amber: "border-amber/60 text-amber", dim: "text-muted" } as const;

// -------------------------------------------------------------------- reads

export function useCampaign(id: bigint) {
  const q = useReadContract({ ...backers, functionName: "getCampaign", args: [id], query: { enabled: IS_LIVE, refetchInterval: 8_000, retry: 1 } });
  return { c: q.data ? toCampaign(id, q.data as Raw) : undefined, loading: q.isLoading && IS_LIVE };
}

export function useCampaigns(ids: readonly bigint[]) {
  const q = useReadContract({ ...backers, functionName: "getCampaigns", args: [ids], query: { enabled: IS_LIVE && ids.length > 0, refetchInterval: 15_000 } });
  const list = ((q.data as readonly Raw[] | undefined) ?? []).map((r, i) => toCampaign(ids[i], r));
  return { list, loading: q.isLoading && ids.length > 0 };
}

export function useCampaignCount() {
  const q = useReadContract({ ...backers, functionName: "campaignCount", query: { enabled: IS_LIVE, refetchInterval: 15_000 } });
  return { count: q.data as bigint | undefined, loading: q.isLoading && IS_LIVE };
}

export type Backer = { wallet: Address; amount: bigint };

/** A campaign's backers with what they've pledged now (wallets that took their pledge back are left out). */
export function useBackers(id: bigint, enabled = true) {
  const q = useReadContract({
    ...backers,
    functionName: "getBackers",
    args: [id, 0n, BigInt(SITE.campaign.backersShown)],
    query: { enabled: IS_LIVE && enabled, refetchInterval: 8_000 },
  });
  const [wallets, amounts] = (q.data as readonly [readonly Address[], readonly bigint[]] | undefined) ?? [[], []];
  return wallets.map((wallet, i) => ({ wallet, amount: amounts[i] ?? 0n })).filter((b) => b.amount > 0n);
}

/** One wallet's place in a campaign: its pledge, whether it took a refund, whether it objected this round, and what it could take back now. */
export function useMine(id: bigint, wallet?: Address) {
  const args = [id, wallet ?? ZERO] as const;
  const q = useReadContracts({
    contracts: (["pledged", "refunded", "objectedIn", "refundable"] as const).map((functionName) => ({ ...backers, functionName, args })),
    query: { enabled: IS_LIVE && !!wallet, refetchInterval: 8_000 },
  });
  const r = q.data;
  return {
    pledged: (r?.[0]?.result as bigint | undefined) ?? 0n,
    refunded: (r?.[1]?.result as boolean | undefined) ?? false,
    objectedIn: Number((r?.[2]?.result as number | undefined) ?? 0),
    refundable: (r?.[3]?.result as bigint | undefined) ?? 0n,
  };
}

/** A wallet's campaigns, newest first: ones it started, and ones it backed. */
export function useWalletIds(wallet?: Address) {
  const fns = ["createdBy", "backedBy"] as const;
  const q = useReadContracts({
    contracts: fns.map((functionName) => ({ ...backers, functionName, args: [wallet ?? ZERO] as const })),
    query: { enabled: IS_LIVE && !!wallet, refetchInterval: 15_000 },
  });
  const ids = (i: number) => ((q.data?.[i]?.result as readonly bigint[] | undefined) ?? []).slice().reverse().slice(0, SITE.campaign.listed);
  return { created: ids(0), backed: ids(1), loading: q.isLoading };
}

/** What's waiting for a wallet (payments its wallet didn't accept), per coin. */
export function useOwed(wallet: Address | undefined, tokens: readonly Address[]) {
  const q = useReadContract({
    ...backers,
    functionName: "owedMany",
    args: [wallet ?? ZERO, tokens],
    query: { enabled: IS_LIVE && !!wallet && tokens.length > 0, refetchInterval: 15_000 },
  });
  const r = (q.data as readonly bigint[] | undefined) ?? [];
  return tokens.map((token, i) => ({ token, amount: r[i] ?? 0n }));
}

/** An amount in a coin's own decimals, kept short. */
export function amountText(v: bigint, decimals = 18) {
  const x = Number(formatUnits(v, decimals));
  return x.toLocaleString("en-US", { maximumFractionDigits: x >= 1000 ? 2 : x >= 1 ? 4 : 6 });
}

/** Parses a typed amount in a coin's decimals; undefined if it isn't a number above 0 that fits. */
export function toUnits(text: string, decimals: number) {
  const t = text.trim().replace(/,/g, "");
  if (!/^\d+(\.\d+)?$/.test(t)) return undefined;
  try {
    const v = parseUnits(t, decimals);
    return v > 0n && v < 2n ** 128n ? v : undefined;
  } catch {
    return undefined;
  }
}

/** Every id in the lists, once, newest first. */
export const allIds = (...lists: (readonly bigint[])[]) => [...new Set(lists.flat().map(String))].map(BigInt).sort((a, b) => (a > b ? -1 : 1));

export type TokenMeta = { symbol: string; decimals: number; ok: boolean };

/** Ticker and decimals for each coin (HYPE for the zero address). `ok` is false until the coin answers as a token. */
export function useTokenMeta(tokens: readonly Address[]) {
  const list = [...new Set(tokens.map((t) => t.toLowerCase()))].filter((t) => t !== HYPE) as Address[];
  const q = useReadContracts({
    allowFailure: true,
    contracts: list.flatMap((address) => [
      { address, abi: erc20Abi, functionName: "symbol" as const, chainId: ELYSIUM.id },
      { address, abi: erc20Abi, functionName: "decimals" as const, chainId: ELYSIUM.id },
    ]),
    query: { enabled: list.length > 0, staleTime: 300_000 },
  });
  return (t: Address): TokenMeta => {
    if (t === HYPE) return { symbol: "HYPE", decimals: 18, ok: true };
    const i = list.indexOf(t.toLowerCase() as Address);
    const sym = q.data?.[2 * i]?.result as string | undefined;
    const dec = q.data?.[2 * i + 1]?.result as number | undefined;
    return { symbol: sym ? `$${sym}` : `${t.slice(0, 6)}…`, decimals: dec ?? 18, ok: sym != null && dec != null };
  };
}

const ELY = /^[a-z0-9-]+\.ely$/i;
const HEX = /^0x[0-9a-fA-F]{40}$/;

/** A wallet typed as 0x… or name.ely. Undefined until it resolves. */
export function useWalletInput(text: string) {
  const t = text.trim();
  const label = ELY.test(t) ? t.slice(0, -4).toLowerCase() : null;
  const q = useReadContract({
    address: SITE.elyNames.resolver,
    abi: elyResolverAbi,
    functionName: "resolve",
    args: [label ?? ""],
    chainId: ELYSIUM.id,
    query: { enabled: !!label, staleTime: 60_000 },
  });
  const r = q.data as Address | undefined;
  const address = HEX.test(t) ? (t as Address) : label && r && r !== ZERO ? r : undefined;
  const looking = !!label && q.isLoading;
  return { address, looking, unknown: !!t && !looking && !address };
}

export const textBytes = (s: string) => new TextEncoder().encode(s).length;
export const same = (a?: string, b?: string) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
export const daysText = (d: number) => (d === 1 ? "1 day" : `${d} days`);
