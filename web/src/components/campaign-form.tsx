"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { isAddress, parseEventLogs, type Address } from "viem";
import { useAccount, useReadContract } from "wagmi";
import { IS_LIVE, SITE } from "@/config/site";
import { backersAbi } from "@/lib/abis";
import { backers } from "@/lib/coins";
import { explain, useReadyWallet } from "@/lib/hooks";
import { HYPE, amountText, daysText, partAmounts, planText, textBytes, toUnits, useTokenMeta } from "@/lib/backers";
import { Note, chip, useSend } from "./send";

const input = "h-10 w-full border border-line bg-panel-2 px-3 text-[13.5px] outline-none focus:border-gold/60";

/** Start a campaign: what it's for, the goal in HYPE or a coin, how long it raises, and how the money is paid out. */
export function CampaignForm() {
  const router = useRouter();
  const { address } = useAccount();
  const C = SITE.campaign;
  const [title, setTitle] = useState("");
  const [about, setAbout] = useState("");
  const [goalIn, setGoalIn] = useState("");
  const [coinMode, setCoinMode] = useState<"hype" | "coin">("hype");
  const [coinIn, setCoinIn] = useState("");
  const [days, setDays] = useState<number>(C.defaultFundingDays);
  const [planAt, setPlanAt] = useState(0);
  const [review, setReview] = useState<number>(C.defaultReviewDays);
  const feeBps = Number((useReadContract({ ...backers, functionName: "feeBps", query: { enabled: IS_LIVE } }).data as number | undefined) ?? 0);
  const send = useSend();
  const { ensure } = useReadyWallet();
  const [connectErr, setConnectErr] = useState<string | null>(null);

  const token: Address | undefined = coinMode === "hype" ? HYPE : isAddress(coinIn.trim()) ? (coinIn.trim() as Address) : undefined;
  const meta = useTokenMeta(token && token !== HYPE ? [token] : []);
  const m = token ? meta(token) : undefined;
  const goal = m?.ok ? toUnits(goalIn, m.decimals) : undefined;
  const plan = C.plans[planAt].map((p) => p * 100);
  const parts = plan.length;
  const sym = m?.ok ? m.symbol : "";

  const problem = !IS_LIVE
    ? "Backers isn't live yet."
    : !title.trim()
      ? "Give the campaign a title."
      : textBytes(title.trim()) > C.maxTitle
        ? `Keep the title to ${C.maxTitle} characters.`
        : textBytes(about.trim()) > C.maxAbout
          ? `Keep the description to ${C.maxAbout} characters.`
          : coinMode === "coin" && !token
            ? "Paste the coin's address."
            : !m?.ok
              ? "That address isn't a coin on Elysium."
              : !goal
                ? "Enter the goal."
                : null;

  const create = () => {
    const now = Math.floor(Date.now() / 1000);
    return send
      .run(
        (w) =>
          w({
            ...backers,
            functionName: "create",
            args: [token!, goal!, now + days * 86_400, plan, parts > 1 ? review * 86_400 : 0, title.trim(), about.trim()],
          }),
        "Your campaign is live. Opening it…",
      )
      .then((r) => {
        if (!r) return;
        const ev = parseEventLogs({ abi: backersAbi, logs: r.logs, eventName: "Created" })[0];
        if (ev) router.push(`/c/${ev.args.id}`);
      });
  };
  const connect = async () => {
    try {
      await ensure();
    } catch (e) {
      setConnectErr(explain(e));
    }
  };

  const amounts = goal ? partAmounts({ raised: goal, plan }) : [];
  return (
    <div className="space-y-4">
      <div>
        <span className="label block">Title</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. A recording studio for the community" aria-label="title" className={`mt-1.5 ${input}`} />
      </div>
      <div>
        <span className="label block">What it&apos;s for (optional)</span>
        <textarea
          value={about}
          onChange={(e) => setAbout(e.target.value)}
          rows={3}
          placeholder="What you'll do with the money, and how backers can follow along."
          aria-label="about"
          className="mt-1.5 w-full resize-y border border-line bg-panel-2 px-3 py-2 text-[13.5px] leading-relaxed outline-none focus:border-gold/60"
        />
        <span className="num mt-0.5 block text-right text-[11px] text-dim">
          {textBytes(about.trim())} / {C.maxAbout}
        </span>
      </div>

      <div className="space-y-1.5">
        <span className="label block">Goal</span>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setCoinMode("hype")} className={chip(coinMode === "hype")}>
            HYPE
          </button>
          <button type="button" onClick={() => setCoinMode("coin")} className={chip(coinMode === "coin")}>
            Another coin
          </button>
        </div>
        {coinMode === "coin" && <input value={coinIn} onChange={(e) => setCoinIn(e.target.value.trim())} placeholder="0x… coin address" aria-label="coin" spellCheck={false} className={`num ${input}`} />}
        <div className="flex items-center gap-2">
          <input value={goalIn} onChange={(e) => setGoalIn(e.target.value)} placeholder="0.0" inputMode="decimal" aria-label="goal" className={`num ${input}`} />
          <span className="num w-24 flex-none truncate text-[13px] text-soft">{sym || "—"}</span>
        </div>
      </div>

      <div className="space-y-1.5">
        <span className="label block">Raising for</span>
        <div className="flex flex-wrap gap-2">
          {C.fundingDays.map((d) => (
            <button key={d} type="button" onClick={() => setDays(d)} className={chip(days === d)}>
              {daysText(d)}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        <span className="label block">Payout plan</span>
        <div className="flex flex-wrap gap-2">
          {C.plans.map((p, i) => (
            <button key={i} type="button" onClick={() => setPlanAt(i)} className={chip(planAt === i)}>
              {planText(p.map((x) => x * 100))}
            </button>
          ))}
        </div>
      </div>

      {parts > 1 && (
        <div className="space-y-1.5">
          <span className="label block">Review before each later part</span>
          <div className="flex flex-wrap gap-2">
            {C.reviewDays.map((d) => (
              <button key={d} type="button" onClick={() => setReview(d)} className={chip(review === d)}>
                {daysText(d)}
              </button>
            ))}
          </div>
        </div>
      )}

      {goal && m && !problem && (
        <div className="border border-line bg-panel-2 px-3.5 py-3 text-[13px] leading-relaxed text-soft">
          Backers pledge for {daysText(days)} and can take their pledge back until then. If <b className="text-gold">{amountText(goal, m.decimals)} {sym}</b> isn&apos;t
          reached, everyone gets everything back.{" "}
          {parts === 1 ? (
            <>If it is, everything raised is paid to you at once.</>
          ) : (
            <>
              If it is, you get {plan[0] / 100}% first (at the goal: {amountText(amounts[0], m.decimals)} {sym}). For each later part you post an update, and backers have{" "}
              {daysText(review)} to object; if backers holding half of what was raised object, the campaign stops and they share what&apos;s left. If you go quiet for{" "}
              {C.maxIdleDays} days, anyone can stop it the same way.
            </>
          )}{" "}
          {token === HYPE ? `${feeBps / 100}% of each payout to you goes to the fee vault; refunds are free.` : "No fee on coin campaigns."}
        </div>
      )}

      {!address ? (
        <button type="button" onClick={() => void connect()} className="btn btn-gold h-11 w-full">
          Connect wallet
        </button>
      ) : (
        <button type="button" onClick={() => void create()} disabled={!!problem || !!send.busy} className="btn btn-gold h-11 w-full">
          {send.busy ?? "Start the campaign"}
        </button>
      )}
      {problem && !send.busy && <p className="text-[12px] text-muted">{problem}</p>}
      {connectErr && <p className="text-[12px] text-amber">{connectErr}</p>}
      <Note msg={send.msg} />
    </div>
  );
}
