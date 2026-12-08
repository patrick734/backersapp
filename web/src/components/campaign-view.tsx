"use client";

import Link from "next/link";
import { useState } from "react";
import type { Address } from "viem";
import { useAccount, useBalance, useReadContract } from "wagmi";
import { ELYSIUM, IS_LIVE, SITE } from "@/config/site";
import { erc20Abi } from "@/lib/abis";
import { backers, useNames, ZERO } from "@/lib/coins";
import { short } from "@/lib/format";
import { explain, useMounted, useNow, useReadyWallet } from "@/lib/hooks";
import {
  HYPE,
  STATE,
  amountText,
  blocked,
  daysText,
  feeOn,
  isFailed,
  isFunding,
  isReached,
  partAmounts,
  pctOf,
  planText,
  reviewOpen,
  reviewOver,
  same,
  status,
  textBytes,
  toUnits,
  toneClass,
  useBackers,
  useCampaign,
  useMine,
  useOwed,
  useTokenMeta,
  type Backer,
  type Campaign,
  type TokenMeta,
} from "@/lib/backers";
import { Note, dateText, until, useSend } from "./send";

type Who = (w: Address) => string;
type Send = ReturnType<typeof useSend>;
type Mine = ReturnType<typeof useMine>;
const DAY = 86_400;

/** One campaign: its progress, the payout plan, backing it, and every step after the deadline. */
export function CampaignView({ id }: { id: bigint }) {
  const { address } = useAccount();
  const now = useNow();
  const mounted = useMounted();
  const { c, loading } = useCampaign(id);
  const list = useBackers(id, !!c);
  const names = useNames(c ? [c.creator, ...list.map((b) => b.wallet)] : []);
  const meta = useTokenMeta(c ? [c.token] : []);
  const mine = useMine(id, address);
  // Kept above the boxes so their messages stay on screen after the box they came from goes away.
  const pledge = useSend();
  const approve = useSend();
  const back = useSend();
  const release = useSend();
  const creator = useSend();
  const object = useSend();
  const refund = useSend();
  if (!IS_LIVE) return <p className="panel p-5 text-[14px] text-soft">Campaigns appear here once the contract is live.</p>;
  if (loading) return <p className="panel p-5 text-[14px] text-muted">Loading campaign #{id.toString()}…</p>;
  if (!c) return <p className="panel p-5 text-[14px] text-soft">There&apos;s no campaign #{id.toString()}.</p>;

  const who: Who = (w) => (names(w) ?? short(w)) + (same(w, address) ? " (you)" : "");
  const m = meta(c.token);
  const t = mounted ? now : 0;
  const st = status(c, t);
  const isCreator = same(address, c.creator);
  const pct = pctOf(c.raised, c.goal);
  const funding = isFunding(c, t);
  const idleStop = c.state === STATE.Active && c.reviewEnds === 0 && !!t && t >= c.lastActionAt + SITE.campaign.maxIdleDays * DAY;
  const ends = !mounted ? "…" : funding ? until(c.deadline, now) : new Date(c.deadline * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

  return (
    <div className="space-y-4">
      <div className="panel p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="label">Campaign #{c.id.toString()}</span>
            <h1 className="mt-1 break-words text-[24px] font-semibold tracking-tight sm:text-[32px]">{c.title}</h1>
            <p className="num mt-1 text-[12px] text-muted">
              by{" "}
              <Link href={`/wallet/${c.creator}`} className="text-soft hover:text-sea">
                {who(c.creator)}
              </Link>{" "}
              · {mounted ? dateText(c.createdAt) : ""}
            </p>
          </div>
          <span className={`chip ${toneClass[st.tone]}`}>
            <span className="dot !h-1.5 !w-1.5" />
            {st.text}
          </span>
        </div>
        {c.about && <p className="mt-3 max-w-[820px] whitespace-pre-line break-words text-[14px] leading-relaxed text-soft">{c.about}</p>}
        <div className="mt-4 border border-gold/40 bg-panel-2 px-3.5 py-3">
          <span className="label block">Raised</span>
          <p className="num mt-1 text-[26px] font-semibold text-gold sm:text-[34px]">
            {amountText(c.raised, m.decimals)}{" "}
            <span className="text-[16px] text-soft sm:text-[20px]">
              of {amountText(c.goal, m.decimals)} {m.symbol}
            </span>
          </p>
          <div className="mt-2 h-1.5 w-full bg-line">
            <div className="h-1.5 bg-gold" style={{ width: `${Math.min(100, pct)}%` }} />
          </div>
          <p className="num mt-1.5 text-[12px] text-muted">
            {pct.toLocaleString("en-US", { maximumFractionDigits: 1 })}% · {c.backers} {c.backers === 1 ? "backer" : "backers"}
            {c.released > 0n ? ` · ${amountText(c.released, m.decimals)} ${m.symbol} paid out` : ""}
          </p>
          {c.token !== HYPE && (
            <p className="num mt-1 break-all text-[11.5px] text-muted">
              coin{" "}
              <a href={`${ELYSIUM.explorer}/address/${c.token}`} target="_blank" rel="noreferrer" className="hover:text-sea">
                {c.token}
              </a>
            </p>
          )}
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 border-t border-line pt-4 sm:grid-cols-4">
          <Fact label={funding ? "Pledges close" : "Deadline"} value={ends} title={mounted ? dateText(c.deadline) : undefined} accent={funding && !!t && c.deadline - t < DAY} />
          <Fact label="Payout plan" value={planText(c.plan)} />
          <Fact label="Review" value={c.plan.length > 1 ? daysText(c.reviewPeriod / DAY) : "None needed"} />
          <Fact label="Fee" value={c.token === HYPE ? `${c.feeBps / 100}% of payouts` : "None"} />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_420px]">
        <div className="order-2 space-y-4 lg:order-1">
          <Plan c={c} m={m} t={t} mounted={mounted} />
          <Backers c={c} m={m} list={list} who={who} />
        </div>
        <div className="order-1 space-y-4 empty:hidden lg:order-2">
          {funding && !isCreator && <PledgeBox c={c} m={m} mine={mine} pledge={pledge} approve={approve} />}
          <Note msg={approve.msg} />
          <Note msg={pledge.msg} />
          {funding && mine.pledged > 0n && <TakeBack c={c} m={m} mine={mine} back={back} />}
          <Note msg={back.msg} />
          {(isReached(c, t) || reviewOver(c, t)) && <ReleaseBox c={c} m={m} release={release} />}
          <Note msg={release.msg} />
          {reviewOpen(c, t) && mine.pledged > 0n && <ObjectBox c={c} m={m} mine={mine} object={object} now={now} />}
          <Note msg={object.msg} />
          {isCreator && (funding || c.state === STATE.Active) && <CreatorBox c={c} m={m} t={t} creator={creator} />}
          {!isCreator && idleStop && <IdleStop c={c} m={m} creator={creator} />}
          <Note msg={creator.msg} />
          {(isFailed(c, t) || c.state === STATE.Stopped) && <RefundBox c={c} m={m} mine={mine} refund={refund} />}
          <Note msg={refund.msg} />
          <OwedBox token={c.token} m={m} />
        </div>
      </div>
    </div>
  );
}

function Fact({ label, value, title, accent }: { label: string; value: string; title?: string; accent?: boolean }) {
  return (
    <div className="min-w-0 border border-line bg-panel-2 px-3 py-2.5" title={title}>
      <span className="label block truncate">{label}</span>
      <span className={`num mt-1 block truncate text-[13.5px] ${accent ? "text-amber" : "text-soft"}`}>{value}</span>
    </div>
  );
}

function Box({ title, tone, children }: { title: string; tone?: "gold" | "amber"; children: React.ReactNode }) {
  const border = tone === "gold" ? "border-gold/40" : tone === "amber" ? "border-amber/50" : "";
  const text = tone === "gold" ? "!text-gold" : tone === "amber" ? "!text-amber" : "";
  return (
    <div className={`panel space-y-2.5 p-4 sm:p-5 ${border}`}>
      <span className={`label block ${text}`}>{title}</span>
      {children}
    </div>
  );
}

/** The payout plan, part by part, with the creator's latest update. */
function Plan({ c, m, t, mounted }: { c: Campaign; m: TokenMeta; t: number; mounted: boolean }) {
  const base = c.state === STATE.Funding && c.raised < c.goal ? c.goal : c.raised;
  const amounts = partAmounts({ raised: base, plan: c.plan });
  const ended = c.state === STATE.Stopped || isFailed(c, t);
  const label = (i: number) => {
    if (i < c.nextPart) return { text: "Paid", cls: "text-gold" };
    if (ended) return { text: "Not paid", cls: "text-dim" };
    if (i === c.nextPart && c.state === STATE.Active) {
      if (reviewOpen(c, t)) return { text: `In review · ends ${mounted ? until(c.reviewEnds, t) : ""}`, cls: "text-sea" };
      if (reviewOver(c, t)) return { text: blocked(c) ? "Objected" : "Ready", cls: blocked(c) ? "text-amber" : "text-gold" };
      return { text: "Next · after an update", cls: "text-soft" };
    }
    if (i === 0) return { text: "When the goal is met", cls: "text-soft" };
    return { text: "Later", cls: "text-muted" };
  };
  return (
    <div className="panel space-y-3 p-4 sm:p-5">
      <span className="label block">How it&apos;s paid out</span>
      <div className="divide-y divide-line border border-line">
        {c.plan.map((bps, i) => {
          const l = label(i);
          return (
            <div key={i} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3.5 py-2.5">
              <span className="num text-[12.5px] text-soft">
                Part {i + 1} · {bps / 100}%
              </span>
              <span className="flex items-center gap-3">
                <span className="num text-[13px] text-text">
                  {c.state === STATE.Funding && c.raised < c.goal ? "≥ " : ""}
                  {amountText(amounts[i], m.decimals)} {m.symbol}
                </span>
                <span className={`num text-[11.5px] ${l.cls}`}>{l.text}</span>
              </span>
            </div>
          );
        })}
      </div>
      {c.plan.length > 1 && (
        <p className="text-[12px] leading-relaxed text-muted">
          After the first part, the creator posts an update to ask for each next one. Backers have {daysText(c.reviewPeriod / DAY)} to object; if backers holding half of what
          was raised object, the campaign stops and backers share what hasn&apos;t been paid out.
        </p>
      )}
      {c.update && (
        <div className="border border-sea/40 bg-panel-2 px-3.5 py-3">
          <span className="label block !text-sea">Creator&apos;s latest update</span>
          <p className="mt-1 whitespace-pre-line break-words text-[13.5px] leading-relaxed text-soft">{c.update}</p>
        </div>
      )}
    </div>
  );
}

/** Everyone backing it, biggest first. */
function Backers({ c, m, list, who }: { c: Campaign; m: TokenMeta; list: Backer[]; who: Who }) {
  const sorted = [...list].sort((a, b) => (b.amount > a.amount ? 1 : b.amount < a.amount ? -1 : 0));
  return (
    <div className="panel space-y-3 p-4 sm:p-5">
      <span className="label block">Backers{c.backers ? ` · ${c.backers}` : ""}</span>
      {!sorted.length ? (
        <p className="text-[13px] text-muted">Nobody has backed it yet.</p>
      ) : (
        <div className="divide-y divide-line border border-line">
          {sorted.map((b) => (
            <div key={b.wallet} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3.5 py-2.5">
              <Link href={`/wallet/${b.wallet}`} className="num min-w-0 truncate text-[12.5px] text-soft hover:text-sea">
                {who(b.wallet)}
              </Link>
              <span className="num text-[13px] text-gold">
                {amountText(b.amount, m.decimals)} {m.symbol}
                <span className="ml-2 text-[11px] text-muted">{pctOf(b.amount, c.raised).toLocaleString("en-US", { maximumFractionDigits: 1 })}%</span>
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Pledging, with an approval first for coins. */
function PledgeBox({ c, m, mine, pledge, approve }: { c: Campaign; m: TokenMeta; mine: Mine; pledge: Send; approve: Send }) {
  const { address } = useAccount();
  const { ensure } = useReadyWallet();
  const [connectErr, setConnectErr] = useState<string | null>(null);
  const [amountIn, setAmountIn] = useState("");
  const isHype = c.token === HYPE;
  const amount = m.ok ? toUnits(amountIn, m.decimals) : undefined;
  const hype = useBalance({ address, chainId: ELYSIUM.id, query: { enabled: !!address && isHype } }).data?.value;
  const coinQ = useReadContract({ address: c.token, abi: erc20Abi, functionName: "balanceOf", args: [address ?? ZERO], chainId: ELYSIUM.id, query: { enabled: !!address && !isHype } });
  const allowQ = useReadContract({
    address: c.token,
    abi: erc20Abi,
    functionName: "allowance",
    args: [address ?? ZERO, SITE.addresses.backers as Address],
    chainId: ELYSIUM.id,
    query: { enabled: !!address && !isHype },
  });
  const balance = isHype ? hype : (coinQ.data as bigint | undefined);
  const allowance = (allowQ.data as bigint | undefined) ?? 0n;
  const left = c.goal > c.raised ? c.goal - c.raised : 0n;
  const problem = !amount ? "Enter how much to pledge." : address && balance != null && balance < amount ? `Your wallet has ${amountText(balance, m.decimals)} ${m.symbol}.` : null;
  const needsApproval = !isHype && !!address && !!amount && allowance < amount;
  const run = () =>
    void pledge
      .run((w) => w({ ...backers, functionName: "pledge", args: [c.id, amount!], value: isHype ? amount : undefined }), `Pledged ${amountText(amount!, m.decimals)} ${m.symbol}. Thank you.`)
      .then((r) => r && setAmountIn(""));
  return (
    <Box title="Back this campaign" tone="gold">
      <p className="text-[13px] text-soft">
        {mine.pledged > 0n ? `You've pledged ${amountText(mine.pledged, m.decimals)} ${m.symbol}. Add more below.` : "Your pledge is held by the contract until the deadline."}{" "}
        {left > 0n ? `${amountText(left, m.decimals)} ${m.symbol} to go.` : "The goal is already met; more is welcome."}
      </p>
      <div className="flex items-center gap-2">
        <input
          value={amountIn}
          onChange={(e) => setAmountIn(e.target.value)}
          placeholder="0.0"
          inputMode="decimal"
          aria-label="pledge"
          className="num h-10 w-full border border-line bg-panel-2 px-3 text-[13.5px] outline-none focus:border-gold/60"
        />
        <span className="num w-20 flex-none truncate text-[13px] text-soft">{m.symbol}</span>
      </div>
      {!address ? (
        <button type="button" onClick={() => void ensure().catch((e) => setConnectErr(explain(e)))} className="btn btn-gold h-11 w-full">
          Connect wallet to back it
        </button>
      ) : needsApproval && !problem ? (
        <button
          type="button"
          onClick={() =>
            void approve.run(
              (w) => w({ address: c.token, abi: erc20Abi, functionName: "approve", args: [SITE.addresses.backers as Address, amount!], chainId: ELYSIUM.id }),
              `${m.symbol} approved. Now pledge.`,
            )
          }
          disabled={!!approve.busy}
          className="btn btn-gold h-11 w-full"
        >
          {approve.busy ?? `Approve ${amountText(amount!, m.decimals)} ${m.symbol}`}
        </button>
      ) : (
        <button type="button" onClick={run} disabled={!!problem || !!pledge.busy} className="btn btn-gold h-11 w-full">
          {pledge.busy ?? "Pledge"}
        </button>
      )}
      {problem && !pledge.busy && amountIn && <p className="text-[12px] text-muted">{problem}</p>}
      {connectErr && <p className="text-[12px] text-amber">{connectErr}</p>}
      <p className="text-[11.5px] leading-relaxed text-muted">
        You can take it back until the deadline. If the goal isn&apos;t met, you get all of it back.
        {c.plan.length > 1 ? " If it is, you can object to each later payout." : ""}
      </p>
    </Box>
  );
}

/** A backer takes their whole pledge back before the deadline. */
function TakeBack({ c, m, mine, back }: { c: Campaign; m: TokenMeta; mine: Mine; back: Send }) {
  const [sure, setSure] = useState(false);
  const run = () =>
    void back.run((w) => w({ ...backers, functionName: "unpledge", args: [c.id] }), `Your ${amountText(mine.pledged, m.decimals)} ${m.symbol} is back in your wallet.`).then(() => setSure(false));
  return (
    <Box title="Your pledge">
      <p className="num text-[13px] text-soft">
        {amountText(mine.pledged, m.decimals)} {m.symbol}
      </p>
      {!sure ? (
        <button type="button" onClick={() => setSure(true)} disabled={!!back.busy} className="btn h-10 w-full">
          Take my pledge back
        </button>
      ) : (
        <div className="space-y-2">
          <p className="text-[12.5px] text-amber">All of it comes back to you, and you&apos;re no longer a backer. You can pledge again before the deadline.</p>
          <div className="flex gap-2">
            <button type="button" onClick={run} disabled={!!back.busy} className="btn h-10 flex-1 border-amber/60 text-amber">
              {back.busy ?? "Yes, take it back"}
            </button>
            <button type="button" onClick={() => setSure(false)} className="btn h-10">
              Back
            </button>
          </div>
        </div>
      )}
    </Box>
  );
}

/** Anyone can send the next part once it's due, or stop the campaign if backers objected. */
function ReleaseBox({ c, m, release }: { c: Campaign; m: TokenMeta; release: Send }) {
  const amounts = partAmounts(c);
  const part = c.nextPart;
  const amount = amounts[part] ?? 0n;
  const stops = c.state === STATE.Active && blocked(c);
  const done = stops ? "The campaign stopped. Backers can take back what wasn't paid out." : `Part ${part + 1} was paid to the creator.`;
  return (
    <Box title={stops ? "Backers objected" : `Part ${part + 1} is due`} tone={stops ? "amber" : "gold"}>
      <p className="text-[13px] text-soft">
        {stops
          ? `Backers holding ${pctOf(c.objections, c.raised).toLocaleString("en-US", { maximumFractionDigits: 1 })}% of what was raised objected. Finishing the review stops the campaign, and backers share the ${amountText(c.raised - c.released, m.decimals)} ${m.symbol} not paid out.`
          : `${amountText(amount - feeOn(c, amount), m.decimals)} ${m.symbol} goes to the creator${feeOn(c, amount) > 0n ? ` (after the ${c.feeBps / 100}% fee)` : ""}. Anyone can press this; whoever does gets nothing.`}
      </p>
      <button type="button" onClick={() => void release.run((w) => w({ ...backers, functionName: "release", args: [c.id] }), done)} disabled={!!release.busy} className="btn btn-gold h-11 w-full">
        {release.busy ?? (stops ? "Finish the review" : `Release part ${part + 1}`)}
      </button>
    </Box>
  );
}

/** A backer objects to the part under review, once per review. */
function ObjectBox({ c, m, mine, object, now }: { c: Campaign; m: TokenMeta; mine: Mine; object: Send; now: number }) {
  const done = mine.objectedIn === c.round;
  return (
    <Box title={`Review of part ${c.nextPart + 1}`} tone="amber">
      <p className="text-[13px] text-soft">
        The creator asked for the next part. Objections so far: {pctOf(c.objections, c.raised).toLocaleString("en-US", { maximumFractionDigits: 1 })}% of what was raised; 50%
        stops the campaign. The review ends {until(c.reviewEnds, now)}.
      </p>
      {done ? (
        <p className="text-[12.5px] text-amber">You objected to this part.</p>
      ) : (
        <button
          type="button"
          onClick={() => void object.run((w) => w({ ...backers, functionName: "object", args: [c.id] }), "Your objection counts.")}
          disabled={!!object.busy}
          className="btn h-10 w-full border-amber/60 text-amber"
        >
          {object.busy ?? `Object with my ${amountText(mine.pledged, m.decimals)} ${m.symbol}`}
        </button>
      )}
      <p className="text-[11.5px] leading-relaxed text-muted">Read the creator&apos;s update first. Doing nothing counts as no objection.</p>
    </Box>
  );
}

/** The creator's tools: call it off while raising; ask for the next part or stop it after. */
function CreatorBox({ c, m, t, creator }: { c: Campaign; m: TokenMeta; t: number; creator: Send }) {
  const [update, setUpdate] = useState("");
  const [sure, setSure] = useState(false);
  const C = SITE.campaign;
  const funding = c.state === STATE.Funding;
  const canAsk = c.state === STATE.Active && c.reviewEnds === 0;
  const tooLong = textBytes(update.trim()) > C.maxUpdate;
  const ask = () =>
    void creator
      .run(
        (w) => w({ ...backers, functionName: "requestRelease", args: [c.id, update.trim()] }),
        `Asked for part ${c.nextPart + 1}. Backers have ${daysText(c.reviewPeriod / DAY)} to object; then anyone can release it.`,
      )
      .then((r) => r && setUpdate(""));
  const end = () =>
    void creator
      .run((w) => w({ ...backers, functionName: funding ? "cancel" : "stop", args: [c.id] }), funding ? "Called off. Backers can take their pledges back." : "Stopped. Backers can take back what wasn't paid out.")
      .then(() => setSure(false));
  return (
    <Box title="Your campaign">
      {canAsk && (
        <div className="space-y-2">
          <p className="text-[13px] text-soft">
            Ask for part {c.nextPart + 1} ({c.plan[c.nextPart] / 100}%): tell backers what you&apos;ve done. They then have {daysText(c.reviewPeriod / DAY)} to object.
          </p>
          <textarea
            value={update}
            onChange={(e) => setUpdate(e.target.value)}
            rows={3}
            placeholder="What's done so far, with links backers can check."
            aria-label="update"
            className="w-full resize-y border border-line bg-panel-2 px-3 py-2 text-[13.5px] leading-relaxed outline-none focus:border-gold/60"
          />
          <button type="button" onClick={ask} disabled={!update.trim() || tooLong || !!creator.busy} className="btn btn-gold h-10 w-full">
            {creator.busy ?? `Ask for part ${c.nextPart + 1}`}
          </button>
          {tooLong && <p className="text-[12px] text-muted">Keep the update to {C.maxUpdate} characters.</p>}
        </div>
      )}
      {reviewOpen(c, t) && <p className="text-[13px] text-soft">Part {c.nextPart + 1} is in review. When it ends, anyone can release it.</p>}
      {funding && <p className="text-[13px] text-soft">Backers can pledge until the deadline. You can call it off before then; everyone gets their pledge back.</p>}
      {!sure ? (
        <button type="button" onClick={() => setSure(true)} disabled={!!creator.busy} className="btn h-10 w-full">
          {funding ? "Call off the campaign" : "Stop the campaign"}
        </button>
      ) : (
        <div className="space-y-2">
          <p className="text-[12.5px] text-amber">
            {funding
              ? "It ends for good, and every backer can take their pledge back."
              : `It ends for good. Backers share the ${amountText(c.raised - c.released, m.decimals)} ${m.symbol} not paid out yet.`}
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={end} disabled={!!creator.busy} className="btn h-10 flex-1 border-amber/60 text-amber">
              {creator.busy ?? (funding ? "Yes, call it off" : "Yes, stop it")}
            </button>
            <button type="button" onClick={() => setSure(false)} className="btn h-10">
              Back
            </button>
          </div>
        </div>
      )}
    </Box>
  );
}

/** After the creator has gone quiet for long enough, anyone can stop the campaign. */
function IdleStop({ c, m, creator }: { c: Campaign; m: TokenMeta; creator: Send }) {
  return (
    <Box title="The creator went quiet" tone="amber">
      <p className="text-[13px] text-soft">
        Nothing has been asked for in {SITE.campaign.maxIdleDays} days. Anyone can stop the campaign so backers can share the {amountText(c.raised - c.released, m.decimals)} {m.symbol}{" "}
        not paid out.
      </p>
      <button
        type="button"
        onClick={() => void creator.run((w) => w({ ...backers, functionName: "stop", args: [c.id] }), "Stopped. Backers can take back what wasn't paid out.")}
        disabled={!!creator.busy}
        className="btn h-10 w-full border-amber/60 text-amber"
      >
        {creator.busy ?? "Stop the campaign"}
      </button>
    </Box>
  );
}

/** A backer's refund once the campaign failed, was called off, or stopped. */
function RefundBox({ c, m, mine, refund }: { c: Campaign; m: TokenMeta; mine: Mine; refund: Send }) {
  const { address } = useAccount();
  if (!address || mine.pledged === 0n) return null;
  if (mine.refunded)
    return (
      <Box title="Refund">
        <p className="text-[13px] text-soft">You&apos;ve taken your share back.</p>
      </Box>
    );
  if (mine.refundable === 0n) return null;
  return (
    <Box title="Take your share back" tone="gold">
      <p className="text-[13px] text-soft">
        {c.released > 0n
          ? `You pledged ${amountText(mine.pledged, m.decimals)} ${m.symbol}. Your share of what wasn't paid out is ${amountText(mine.refundable, m.decimals)} ${m.symbol}.`
          : `All ${amountText(mine.refundable, m.decimals)} ${m.symbol} of your pledge comes back.`}
      </p>
      <button
        type="button"
        onClick={() => void refund.run((w) => w({ ...backers, functionName: "refund", args: [c.id] }), `${amountText(mine.refundable, m.decimals)} ${m.symbol} is back in your wallet.`)}
        disabled={!!refund.busy}
        className="btn btn-gold h-11 w-full"
      >
        {refund.busy ?? `Take back ${amountText(mine.refundable, m.decimals)} ${m.symbol}`}
      </button>
    </Box>
  );
}

/** Payments the connected wallet didn't accept wait in the contract until it withdraws them. */
function OwedBox({ token, m }: { token: Address; m: TokenMeta }) {
  const { address } = useAccount();
  const [owed] = useOwed(address, [token]);
  const w = useSend();
  if (!address || !owed?.amount) return w.msg ? <Note msg={w.msg} /> : null;
  return (
    <Box title="Waiting for you" tone="amber">
      <p className="text-[12.5px] text-muted">
        {amountText(owed.amount, m.decimals)} {m.symbol} couldn&apos;t be pushed to your wallet, so it&apos;s kept for you here.
      </p>
      <button type="button" onClick={() => void w.run((x) => x({ ...backers, functionName: "withdraw", args: [address, [token]] }), "Withdrawn.")} disabled={!!w.busy} className="btn h-10 w-full">
        {w.busy ?? "Withdraw"}
      </button>
      <Note msg={w.msg} />
    </Box>
  );
}
