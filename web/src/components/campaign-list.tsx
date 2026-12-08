"use client";

import Link from "next/link";
import type { Address } from "viem";
import { useAccount } from "wagmi";
import { IS_LIVE, SITE } from "@/config/site";
import { lastIds, useNames } from "@/lib/coins";
import { short } from "@/lib/format";
import { useMounted, useNow } from "@/lib/hooks";
import { allIds, amountText, pctOf, status, toneClass, useCampaignCount, useCampaigns, useTokenMeta, useWalletIds, type Campaign } from "@/lib/backers";
import { dateText, until } from "./send";
import { Section } from "./ui";

/** Campaigns as rows: title, creator, raised of goal with a bar, status. */
export function CampaignRows({ list, empty }: { list: Campaign[]; empty: string }) {
  const names = useNames(list.map((c) => c.creator));
  const meta = useTokenMeta(list.map((c) => c.token));
  const now = useNow();
  const mounted = useMounted();
  if (!list.length) return <p className="text-[13px] text-muted">{empty}</p>;
  return (
    <div className="divide-y divide-line border border-line">
      {list.map((c) => {
        const m = meta(c.token);
        const t = mounted ? now : 0;
        const st = status(c, t);
        const pct = pctOf(c.raised, c.goal);
        return (
          <Link key={c.id.toString()} href={`/c/${c.id}`} className="block px-3.5 py-3 hover:bg-panel-2">
            <span className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] text-text">
                  <span className="num text-[12px] text-dim">#{c.id.toString()} </span>
                  {c.title}
                </span>
                <span className="num block text-[11.5px] text-muted">
                  by {names(c.creator) ?? short(c.creator)}
                  {mounted ? (c.state === 0 && t < c.deadline ? ` · ends ${until(c.deadline, now)}` : ` · ${dateText(c.createdAt)}`) : ""}
                </span>
              </span>
              <span className="flex items-center gap-2">
                <span className="num text-[13px] text-text">
                  {amountText(c.raised, m.decimals)} / {amountText(c.goal, m.decimals)} {m.symbol}
                </span>
                <span className={`chip ${toneClass[st.tone]}`}>{st.text}</span>
              </span>
            </span>
            <span className="mt-2 block h-1 w-full bg-line">
              <span className="block h-1 bg-gold" style={{ width: `${Math.min(100, pct)}%` }} />
            </span>
          </Link>
        );
      })}
    </div>
  );
}

/** The newest campaigns on the contract. */
export function Latest({ index }: { index: string }) {
  const { count, loading } = useCampaignCount();
  const ids = lastIds(count, SITE.campaign.latest);
  const { list, loading: listLoading } = useCampaigns(ids);
  return (
    <Section id="campaigns" index={index} title="Latest campaigns" right={count ? <span className="num text-[11.5px] text-muted">{count.toString()} in all</span> : undefined}>
      {!IS_LIVE ? (
        <p className="text-[13px] text-muted">Campaigns appear here once the contract is live.</p>
      ) : loading || listLoading ? (
        <p className="text-[13px] text-muted">Loading…</p>
      ) : (
        <CampaignRows list={list} empty="No campaigns yet. Start the first one above." />
      )}
      <p className="mt-2 text-[12px] text-muted">Anyone can start a campaign. Check who&apos;s behind it before you back it: the contract protects the money, not the promise.</p>
    </Section>
  );
}

/** The connected wallet's campaigns. */
export function Mine({ index }: { index: string }) {
  const { address } = useAccount();
  const off = !IS_LIVE ? "This fills in once the contract is live." : !address ? "Connect your wallet to see your campaigns." : null;
  return (
    <Section id="mine" index={index} title="Your campaigns">
      {off ? <p className="text-[13px] text-muted">{off}</p> : <WalletCampaigns wallet={address!} you />}
    </Section>
  );
}

/** Any wallet's campaigns: started, and backed. */
export function WalletCampaigns({ wallet, you = false }: { wallet: Address; you?: boolean }) {
  const ids = useWalletIds(wallet);
  const { list, loading } = useCampaigns(allIds(ids.created, ids.backed));
  if (!IS_LIVE) return <p className="text-[13px] text-muted">Campaigns appear here once the contract is live.</p>;
  if (ids.loading || loading) return <p className="text-[13px] text-muted">Loading…</p>;
  const created = list.filter((c) => ids.created.includes(c.id));
  const backed = list.filter((c) => ids.backed.includes(c.id));
  const groups: [string, Campaign[], string][] = [
    [you ? "Started by you" : "Started", created, you ? "You haven't started a campaign yet." : "None."],
    [you ? "Backed by you" : "Backed", backed, you ? "Campaigns you pledge to show up here." : "None."],
  ];
  return (
    <div className="space-y-5">
      {groups.map(([title, l, empty]) => (
        <div key={title}>
          <span className="label mb-2 block">
            {title}
            {l.length ? ` · ${l.length}` : ""}
          </span>
          <CampaignRows list={l} empty={empty} />
        </div>
      ))}
    </div>
  );
}
