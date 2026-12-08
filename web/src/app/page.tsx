import { CampaignForm } from "@/components/campaign-form";
import { Latest, Mine } from "@/components/campaign-list";
import { Contracts } from "@/components/contracts";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { Lookup } from "@/components/lookup";
import { Section } from "@/components/ui";

const STEPS = [
  ["Set a goal", "In HYPE or any coin on Elysium, with a deadline up to 90 days away and a plan for how the money is paid out: all at once, or in up to five parts."],
  ["Backers pledge", "Pledges sit in the contract, not with the creator. Backers can take theirs back until the deadline. If the goal isn't reached, everyone gets everything back."],
  ["Paid in parts", "For each later part the creator posts an update, and backers can object. If backers holding half of what was raised object, it stops and they share what's left."],
] as const;

export default function Home() {
  return (
    <div id="top">
      <Header />
      <main className="mx-auto max-w-[1240px] space-y-4 px-4 pb-16 sm:px-6">
        <div className="py-8 sm:py-12">
          <span className="label !text-sea">All-or-nothing crowdfunding on Elysium mainnet</span>
          <h1 className="mt-3 max-w-[900px] text-[32px] font-semibold leading-[1.08] tracking-tight sm:text-[48px]">
            Raise it together. <span className="text-gold">Or everyone gets it back.</span>
          </h1>
          <p className="mt-4 max-w-[720px] text-[15px] leading-relaxed text-soft">
            For a community project, an event, a tool or a cause. Backers&apos; money is held by the contract until the goal is met, and paid out in parts they can stop if
            the work doesn&apos;t happen.
          </p>
        </div>
        <Section id="start" index="01" title="Start a campaign">
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
            <CampaignForm />
            <ol className="space-y-4 self-start border border-line bg-panel-2 p-4">
              {STEPS.map(([t, d], i) => (
                <li key={t} className="flex gap-3">
                  <span className="num text-[12px] text-sea">{String(i + 1).padStart(2, "0")}</span>
                  <span>
                    <span className="block text-[14px] font-semibold text-text">{t}</span>
                    <span className="mt-1 block text-[13px] leading-relaxed text-soft">{d}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </Section>
        <Latest index="02" />
        <Mine index="03" />
        <Lookup index="04" />
        <Contracts index="05" />
      </main>
      <Footer />
    </div>
  );
}
