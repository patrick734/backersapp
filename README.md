# Backers ($BACK)

All-or-nothing crowdfunding on **Elysium mainnet** (chain 99901). A creator sets a goal in HYPE or any coin, a deadline
and a payout plan. Backers pledge, and the contract holds the money. If the goal isn't reached, every backer takes back
all of it. If it is, the creator is paid in parts, and backers can stop the later parts if the work doesn't happen.

| Folder | What's in it |
|---|---|
| `contracts/` | Foundry: `Backers`, `BackersFeeVault`, tests (incl. a fuzz test and a fork test), deploy and verify scripts |
| `web/` | Next.js site: start a campaign (HYPE or a coin, deadline, payout plan, review), each campaign's page (progress, pledge with approval, take a pledge back, release, ask for the next part with an update, object, call off or stop, refunds, backers, withdraw), latest campaigns, yours (started, backed), find (by link, number, wallet or name), wallet pages, docs, terms, privacy |
| `brand/` | Token image, X profile picture and banner, and the script that renders them |

## How it works

- **Starting.** `create(token, goal, deadline, plan, reviewPeriod, title, about)`: a goal in HYPE or a coin (coins that
  take a cut on transfer are refused), a deadline up to 90 days away, a plan of 1–5 parts in basis points adding up to
  10,000, a review of 2–14 days when there's more than one part, a title up to 80 bytes and a description up to 600.
- **Pledging.** `pledge(id, amount)` until the deadline (HYPE sent with the call, or a coin approved first).
  `unpledge(id)` takes the whole pledge back, also until the deadline. The creator can't back their own campaign.
  `cancel(id)`: the creator calls it off before the deadline.
- **Missing the goal.** After the deadline with less than the goal, `refund(id)` gives each backer their whole pledge.
- **Reaching it.** After the deadline with the goal met, anyone can call `release(id)` to pay the first part. Each part
  is a share of everything raised (more than the goal can be raised); the last part takes any rounding.
- **Later parts.** The creator calls `requestRelease(id, update)` with an update of up to 280 bytes, which opens a
  review. Each backer can `object(id)` once per review, weighted by their pledge. When the review ends anyone can call
  `release(id)`: if objections reach half of what was raised, the campaign stops; otherwise the part is paid.
- **Stopping.** `stop(id)`: the creator at any time; anyone once 180 days have passed since the last payout with no
  review open. After a stop, `refund(id)` gives each backer `pledge × unreleased / raised`.
- **Wallets that refuse payments.** HYPE is pushed with a gas limit; if a wallet refuses it or burns the gas, the amount
  is kept for that wallet (`owed`) and it calls `withdraw(wallet, tokens)` later. No wallet can block a payout or refund.
- **Fees.** `feeBps` (0.5% at launch, capped at 2%) is fixed per campaign when it starts and taken only from HYPE paid
  to the creator. Pledges, take-backs, refunds and coin campaigns are free. It goes to `BackersFeeVault`, which sends
  only to the treasury.
- **Reading.** `getCampaign(s)`, `getBackers(id, start, count)`, `pledged`, `refunded`, `objectedIn`, `refundable`,
  `createdBy`, `backedBy`, `owed(Many)`, `campaignCount`; events `Created`, `Pledged`, `Unpledged`,
  `ReleaseRequested`, `Objected`, `Released`, `Stopped`, `Refunded`, `Paid`, `Withdrawn`.
- **Owner:** can change only the fee for campaigns started later. It can't change a campaign or move anyone's money.

The contract enforces the money rules, not the creator's promise. The site says so next to every list of campaigns.

## Tests

```bash
cd contracts && npm install && forge test        # 11 tests incl. a fuzz test: what's paid out and refunded always adds up to what was pledged
ELYSIUM_RPC_URL=https://rpc.elysium.kinetiq.xyz forge test --match-contract BackersFork -vv
cd ../web && npm install && npm run typecheck && npm run build
```

On the fork, a live Jointly 2-of-3 shared wallet started a 10 HYPE campaign in two halves (through its own proposals),
was backed with 12 HYPE and got both parts, 11.94 HYPE with 0.06 to the vault; a 1,000,000 $ROOM campaign reached
700,000 and both backers took their coins back.

The site was also tested end to end on a fork with browser wallets:
- the form asked for a title, refused one over 80 characters, hid the review choice for an all-at-once plan, and showed
  4 HYPE first for a 10 HYPE goal on a 40/30/30 plan;
- a 10 HYPE campaign on 40/30/30: the creator wasn't offered a pledge box; three wallets pledged 6, 3 and 2, the last
  took its 2 back and pledged 1 again;
- a $ROOM campaign: a backer approved and pledged 400,000, it missed its goal, and the backer took all of it back;
- a campaign called off by its creator: the backer took their 1 HYPE back;
- part 1 released by a stranger (3.98 HYPE to the creator, 0.02 to the vault); for part 2 the creator posted an update,
  a 30% backer read it and objected, and it was still paid (2.985); for part 3, backers with 70% objected, the review
  stopped the campaign, and the three backers took back 1.8, 0.9 and 0.3 HYPE, leaving the contract empty;
- the lists showed 3 campaigns in all, started and backed per wallet; Find opened a pasted campaign link;
- no page errors, and no horizontal overflow on a phone.

## Launch runbook

1. **Deploy** from a fresh wallet: `forge script script/Deploy.s.sol --rpc-url https://rpc.elysium.kinetiq.xyz --broadcast --account <keystore>`.
   Optional env: `OWNER`, `TREASURY`, `FEE_BPS`.
2. **Verify**: `OWNER=0x… ./script/verify.sh <vault> <backers>`.
3. **Fill in `web/src/config/site.ts`** (`backers`, `feeVault`, `deployBlock`) and put the site on Vercel (root `web`).
4. **Before launching $BACK**: `python3 tools/launch-check.py bots` from the Flip repo; afterwards its `report` command.
5. **After $BACK launches**: set `addresses.token`.
