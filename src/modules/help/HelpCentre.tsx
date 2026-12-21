"use client";
/**
 * Help centre (/maker/help, /buyer/help): FAQ and the support chat
 * (thread "help"). Ported from the prototype's V.help.
 */
import { Chat, Page } from "@/ui";
import { useRoute } from "@/core/route";
import { WELCOME_BONUS } from "@/data/tokens";

/** [question, answer] */
const FAQ: [string, string][] = [
  [
    "What do the grey, turquoise and emerald colours mean?",
    "Grey factories have not confirmed capacity. Turquoise factories confirmed their questionnaire data. Emerald factories passed an independent B2Tex audit and carry the seal.",
  ],
  [
    "How does escrow work in Stock Place?",
    "The buyer pays into an escrow account. After the factory ships and the buyer uploads the signed acceptance act and photos, a moderator checks the documents and releases the money minus the 1% fee.",
  ],
  [
    "How much does a tender cost?",
    "1% of the order value, due only when you choose a supplier. Factories answer for free. You get proposals from factories whose capacity B2Tex has confirmed, and a ready brief template.",
  ],
  [
    "How do I get tokens?",
    `Every company gets ${WELCOME_BONUS} tokens when B2Tex approves it. A buyer can request a pack in Tokens: the tokens are added once B2Tex confirms the payment.`,
  ],
];

export default function HelpCentre() {
  const { role } = useRoute();
  return (
    <Page title="Help centre" sub="Answers to common questions, and a direct line to the B2Tex team.">
      <div className="g g-73">
        <div className="card">
          {FAQ.map((q) => (
            <details key={q[0]} className="faq">
              <summary>{q[0]}</summary>
              <p>{q[1]}</p>
            </details>
          ))}
        </div>
        <div className="card">
          <Chat thread="help" title="Support chat" role={role} />
        </div>
      </div>
    </Page>
  );
}
