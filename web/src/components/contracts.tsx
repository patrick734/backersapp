"use client";

import { SITE } from "@/config/site";
import { explorerAddress } from "@/lib/chain";
import { Section } from "./ui";

/** What the contracts guarantee, and every address worth checking. */
export function Contracts({ index }: { index: string }) {
  const a = SITE.addresses;
  const C = SITE.campaign;
  const rows: [string, string][] = [
    ["Backers", a.backers],
    ["Fee vault", a.feeVault],
    ["$" + SITE.brand.ticker + " token", a.token],
  ];
  const rules = [
    "Pledges sit in the Backers contract, not with the creator. Nobody else can move them, including the Backers team.",
    "Backers can take their pledge back until the deadline. If the goal isn't reached by then, every backer can take back all of it.",
    "Once the goal is met, the first part of the plan can be paid to the creator. Each later part needs an update from the creator and a review of 2 to 14 days.",
    "If backers holding at least half of what was raised object during a review, the campaign stops. Backers then share what hasn't been paid out, by the size of their pledges.",
    `The creator can stop a campaign at any time. If they go ${C.maxIdleDays} days without asking for the next part, anyone can stop it.`,
    "The fee is set when a campaign starts (0.5% now, never above 2%) and is taken only from HYPE paid to the creator. Pledges, take-backs and refunds are free.",
    "The team can change only the fee for campaigns started later. Nobody can change a campaign once it's started.",
  ];
  return (
    <Section id="contracts" index={index} title="Contracts & guarantees">
      <div className="grid gap-5 lg:grid-cols-2">
        <ul className="space-y-2 text-[13.5px] leading-relaxed text-soft">
          {rules.map((r) => (
            <li key={r} className="flex gap-2.5">
              <span className="num text-gold">›</span>
              {r}
            </li>
          ))}
        </ul>
        <div className="space-y-3 self-start">
          <div className="divide-y divide-line border border-line">
            {rows.map(([label, addr]) => (
              <div key={label} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3.5 py-2.5">
                <span className="text-[13px] text-soft">{label}</span>
                {addr ? (
                  <a href={explorerAddress(addr)} target="_blank" rel="noreferrer" className="num break-all text-[11.5px] text-sea hover:underline">
                    {addr} ↗
                  </a>
                ) : (
                  <span className="num text-[11.5px] text-dim">at launch</span>
                )}
              </div>
            ))}
          </div>
          <p className="text-[12px] leading-relaxed text-muted">
            The contract makes sure money is only paid out by the rules above. It can&apos;t make sure the creator does what they promised; that&apos;s what reviews and
            objections are for. Back people and projects you can check.
          </p>
        </div>
      </div>
    </Section>
  );
}
