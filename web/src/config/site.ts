/**
 * Every setting for the Backers site lives here. Until the Backers contract's address is set, the site shows its
 * pre-launch state.
 */

export const SITE = {
  brand: {
    name: "Backers",
    ticker: "BACK",
    tagline: "All-or-nothing crowdfunding on Elysium. Backers get everything back if the goal isn't met, and creators are paid in parts that backers can stop.",
  },

  /** On-chain addresses on Elysium mainnet (chain 99901). Empty = not deployed yet. */
  addresses: {
    backers: "0x6CA94e8e47A971557BEfb7090DA3205AEA928EA9" as `0x${string}` | "",
    feeVault: "0xa3e6cfA9Ec501FccFcdC53d447018f86326dBC62" as `0x${string}` | "",
    /** The $BACK token, once launched on Montra. */
    token: "0x7efb382c9a461e51833b33629e9caed82f6b91c2" as `0x${string}` | "",
  },
  /** Block Backers was deployed at. */
  deployBlock: 20170462,

  /** ElyNames on Elysium, for typing wallets as name.ely and showing names next to wallets. */
  elyNames: {
    resolver: "0xa4E247B5ACE7c8dCD0215018B296e6FBE2AD0B25" as `0x${string}`,
    reverse: "0xCa82F7456C08E7412F5F861D1eBA488428D9f283" as `0x${string}`,
  },

  /** How ipfs:// links (coin metadata and images) are fetched. */
  ipfsGateway: "https://ipfs.io/ipfs/",
  campaign: {
    /** Must match the contract's limits. */
    maxTitle: 80,
    maxAbout: 600,
    maxUpdate: 280,
    maxParts: 5,
    maxFundingDays: 90,
    minReviewDays: 2,
    maxReviewDays: 14,
    maxIdleDays: 180,
    /** Funding periods offered on the form, in days from now. */
    fundingDays: [3, 7, 14, 30, 60],
    defaultFundingDays: 14,
    /** Payout plans offered on the form, in percent of what's raised. Each adds up to 100. */
    plans: [[100], [50, 50], [40, 30, 30], [25, 25, 25, 25], [20, 20, 20, 20, 20]] as readonly (readonly number[])[],
    /** Review periods offered for plans with more than one part, in days. */
    reviewDays: [2, 3, 7, 14],
    defaultReviewDays: 3,
    /** Campaigns shown on the home page, newest first. */
    latest: 12,
    /** Campaigns listed per group on a wallet's page. */
    listed: 50,
    /** Backers listed on a campaign's page. */
    backersShown: 200,
  },

  links: {
    /** The site's own address: share cards and links on X use it. NEXT_PUBLIC_SITE_URL overrides it. */
    site: process.env.NEXT_PUBLIC_SITE_URL || "https://backers.example",
    montraTrade: "https://montramarkets.xyz",
    x: "",
    telegram: "",
  },
} as const;

/** Elysium mainnet (Kinetiq's Hyperliquid L2). */
export const ELYSIUM = {
  id: 99901,
  name: "Elysium",
  rpc: process.env.NEXT_PUBLIC_ELYSIUM_RPC_URL || "https://rpc.elysium.kinetiq.xyz",
  explorer: "https://elysium.kinetiq.xyz/explorer",
  multicall3: "0xcA11bde05977b3631167028862bE2a173976CA11" as `0x${string}`,
} as const;

/** Live once the Backers contract's address is set. */
export const IS_LIVE = Boolean(SITE.addresses.backers);
