import type { Metadata } from "next";
import { Bullets, DocLayout, type DocSection } from "@/components/doc-layout";
import { ELYSIUM, SITE } from "@/config/site";
import { explorerAddress } from "@/lib/chain";

export const metadata: Metadata = { title: `Docs · ${SITE.brand.name}` };

function A({ address }: { address?: string }) {
  if (!address) return <span className="num text-[12px] text-dim">at launch</span>;
  return (
    <a href={explorerAddress(address)} target="_blank" rel="noreferrer" className="num break-all text-[12px] text-sea hover:underline">
      {address} ↗
    </a>
  );
}

export default function Docs() {
  const t = SITE.brand.ticker;
  const C = SITE.campaign;
  const sections: DocSection[] = [
    {
      id: "what",
      title: "What Backers does",
      body: (
        <p>
          Backers is all-or-nothing crowdfunding on Elysium (chain {ELYSIUM.id}). A creator sets a goal in HYPE or any coin and a deadline. Backers pledge; the contract holds
          their money. If the goal isn&apos;t reached, every backer takes back all of it. If it is, the creator is paid in parts, and backers can stop later parts if the work
          doesn&apos;t happen.
        </p>
      ),
    },
    {
      id: "start",
      title: "Starting a campaign",
      body: (
        <Bullets
          items={[
            <>
              <b>Title</b> (up to {C.maxTitle} characters) and <b>what it&apos;s for</b> (up to {C.maxAbout}). Both are public on-chain and can&apos;t be changed later.
            </>,
            <>
              <b>Goal</b>: in HYPE, or any coin on Elysium. Coins that take a cut on transfer are refused, so what backers pledge is exactly what&apos;s held.
            </>,
            <>
              <b>Raising for</b>: up to {C.maxFundingDays} days. Pledges close at the deadline. You can call the campaign off before then; backers take their pledges back.
            </>,
            <>
              <b>Payout plan</b>: all at once, or up to {C.maxParts} parts that add up to 100% of what&apos;s raised. More than the goal can be raised; the parts are shares of
              the total.
            </>,
            <>
              <b>Review</b> ({C.minReviewDays} to {C.maxReviewDays} days): how long backers have to object before each part after the first.
            </>,
            <>You can&apos;t back your own campaign.</>,
          ]}
        />
      ),
    },
    {
      id: "back",
      title: "Backing a campaign",
      body: (
        <Bullets
          items={[
            <>Pledge any amount before the deadline (coins need an approval first). You can add to it, or take all of it back, until the deadline.</>,
            <>If the goal isn&apos;t met by the deadline, press refund on the campaign&apos;s page to take back your whole pledge. Nothing is charged.</>,
            <>If it is met, anyone can release the first part to the creator. From then on your pledge can&apos;t be taken back, except through a stop below.</>,
          ]}
        />
      ),
    },
    {
      id: "parts",
      title: "Payouts, reviews and stops",
      body: (
        <Bullets
          items={[
            <>For each part after the first, the creator posts an update (up to {C.maxUpdate} characters) and a review opens for the campaign&apos;s review period.</>,
            <>
              During the review, each backer can object once, with the weight of their pledge. When the review ends, anyone can finish it: if objections reach half of what was
              raised, the campaign stops; otherwise the part is paid to the creator.
            </>,
            <>
              When a campaign stops, each backer can take back their share of what hasn&apos;t been paid out, in proportion to their pledge. For example, with 70% paid out, a
              backer who gave 10 HYPE takes back 3.
            </>,
            <>
              The creator can stop the campaign at any time. If they go {C.maxIdleDays} days since the last payout without asking for the next part, anyone can stop it.
            </>,
            <>
              The contract enforces these rules. It can&apos;t check that the creator kept their promise; that&apos;s what the review is for. Back people you can check, and read
              updates before a review ends.
            </>,
          ]}
        />
      ),
    },
    {
      id: "token",
      title: `Fees and $${t}`,
      body: (
        <p>
          The fee is taken only from HYPE paid to the creator: 0.5% of each part at launch, never above 2%, and fixed for each campaign when it starts. Coin campaigns, pledges,
          take-backs and refunds are free. The fee goes to the fee vault, which sends it only to the treasury. The owner of the contracts can change the fee for campaigns started
          later, and nothing else. ${t} is Backers&apos;s token on Montra.
        </p>
      ),
    },
    {
      id: "contracts",
      title: "Contracts & addresses",
      body: (
        <div className="space-y-2">
          {[
            ["Backers", SITE.addresses.backers],
            ["Fee vault", SITE.addresses.feeVault],
            [`$${t} token`, SITE.addresses.token],
          ].map(([k, v]) => (
            <div key={k} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line pb-2">
              <span className="text-text">{k}</span>
              <A address={v || undefined} />
            </div>
          ))}
        </div>
      ),
    },
    {
      id: "devs",
      title: "For developers",
      body: (
        <p>
          <span className="num">create(token, goal, deadline, plan, reviewPeriod, title, about)</span> returns the campaign&apos;s id (<span className="num">token</span>{" "}
          <span className="num">address(0)</span> is HYPE; <span className="num">plan</span> is in basis points adding up to 10,000).{" "}
          <span className="num">pledge(id, amount)</span> (send HYPE with it), <span className="num">unpledge(id)</span>, <span className="num">cancel(id)</span>,{" "}
          <span className="num">release(id)</span>, <span className="num">requestRelease(id, update)</span>, <span className="num">object(id)</span>,{" "}
          <span className="num">stop(id)</span>, <span className="num">refund(id)</span>, <span className="num">withdraw(wallet, tokens)</span>. Reads:{" "}
          <span className="num">getCampaign(s)</span>, <span className="num">getBackers(id, start, count)</span>, <span className="num">pledged</span>,{" "}
          <span className="num">refundable</span>, <span className="num">objectedIn</span>, <span className="num">createdBy</span>, <span className="num">backedBy</span>,{" "}
          <span className="num">owed(Many)</span>, <span className="num">campaignCount</span>. Events: <span className="num">Created</span>, <span className="num">Pledged</span>,{" "}
          <span className="num">Unpledged</span>, <span className="num">ReleaseRequested</span>, <span className="num">Objected</span>, <span className="num">Released</span>,{" "}
          <span className="num">Stopped</span>, <span className="num">Refunded</span>, <span className="num">Paid</span>, <span className="num">Withdrawn</span>. Campaign pages
          are <span className="num">/c/&lt;id&gt;</span>.
        </p>
      ),
    },
  ];
  return (
    <DocLayout
      label="Docs"
      title={`How ${SITE.brand.name} works`}
      summary={<p>All-or-nothing crowdfunding: backers get everything back if the goal isn&apos;t met, and the creator is paid in parts that backers can stop.</p>}
      sections={sections}
    />
  );
}
