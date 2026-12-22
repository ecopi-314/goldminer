"use client"

import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-1.5">
      <h3 className="gm-display text-base">{title}</h3>
      <div className="flex flex-col gap-1.5 text-sm leading-relaxed text-foreground/75">{children}</div>
    </section>
  )
}

export function RulesDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="gm-display text-2xl">Rules and Fair Play</DialogTitle>
          <DialogDescription>Everything you need to know before you dig.</DialogDescription>
        </DialogHeader>
        <Tabs defaultValue="play" className="w-full">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="play">How to play</TabsTrigger>
            <TabsTrigger value="rewards">Rewards</TabsTrigger>
          </TabsList>

          <TabsContent value="play" className="mt-4 flex flex-col gap-4">
            <Section title="Goal">
              <p>Swing the hook and drop it to grab gold, diamonds and other treasure. Reach the target score before time runs out to move to the next level.</p>
            </Section>
            <Section title="Controls">
              <p>Tap the screen, press Space or the Down arrow to drop the hook. Press the Up arrow or the dynamite button to blow up what you are pulling.</p>
            </Section>
            <Section title="Items">
              <p>Bigger gold is worth more but pulls slowly. Diamonds are small, valuable and fast. Rocks are heavy and worth little. Lucky bags hold a surprise. Wild boars move around. Dynamite barrels explode when hit.</p>
            </Section>
            <Section title="Practice and challenges">
              <p>Practice is a short round with no sign-in. It never counts toward a leaderboard and gives no rewards. Daily challenges have a goal for the Vietnam calendar day (UTC+7) and their own separate leaderboards. Challenge results do not count toward prize rankings.</p>
            </Section>
          </TabsContent>

          <TabsContent value="rewards" className="mt-4 flex flex-col gap-4">
            <Section title="Prizes">
              <p>The Top 3 players in each Daily and Monthly reward period are eligible for the announced Pi prizes.</p>
            </Section>
            <Section title="Score calculation">
              <p>Only scores from completed levels in ranked runs count. Scores are added together throughout each reward period.</p>
            </Section>
            <Section title="Tie-breaker">
              <p>Higher total scores rank first. In a tie, the player who reached their total score earlier ranks higher.</p>
            </Section>
            <Section title="Daily rotation">
              <p>**Daily Rotation:** To prevent the same players from dominating the Daily leaderboard, anyone who has received a Daily reward is excluded from the Daily leaderboard for the next 2 days.</p>
            </Section>
            <Section title="Claiming rewards">
              <p>Winners must claim their prize with a valid Pi Mainnet wallet. A transaction ID is shown after a successful payout.</p>
            </Section>
            <Section title="Fair play and funding">
              <p>Prizes are funded by a reward pool managed by the game development team, supported by revenue from users who watch rewarded ads to use boosters and make Pi payments for in-game features.</p>
            </Section>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}
