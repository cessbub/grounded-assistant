import { expect, test } from "vitest";
import { keywordScores } from "../lib/keywords";
import { rank, search } from "../lib/search";

async function sent(question: string): Promise<string[]> {
  return (await search(question)).map((passage) => `${passage.docId} > ${passage.section}`);
}

// Each passage has to be among the ones sent to the model. The order doesn't matter to the model.
test.each([
  ["who approves a $700 claim", "expense-reimbursement-policy > Approval limits"],
  ["when is the july donor report due", "donor-report-calendar > Quarterly reports"],
  ["lost my laptop on the bus help", "new-staff-faq > Who do I ask about my laptop?"],
  ["how much for food when im traveling", "travel-guide > Meals on the road"],
  ["How long do we keep attendance sheets?", "participant-privacy-policy > How long we keep records"],
  // Lost when the handbook grew from 10 docs to 62, and found again by taking turns between the two rankings.
  ["a reporter called me what do i say", "new-staff-faq > Who can talk to journalists?"],
  ["How long do we keep attendance sheets?", "donor-report-howto > File the evidence"],
  // Lost at 62 docs with six passages, and found again with 20. See decision 5 in decisions.md.
  ["driving my own car to a 2 day workshop, what do i get back", "travel-guide > Booking transport"],
  ["how many sandwiches for 40 signups", "catering-guide > Ordering"],
])("%s: finds %s", async (question, passage) => {
  expect(await sent(question)).toContain(passage);
});

// Known miss, just past the limit. `fails` means the suite turns red once the search finds it, so it can move to the list above.
test.fails("known miss: the meal allowance for a trip in your own car", async () => {
  expect(await sent("driving my own car to a 2 day workshop, what do i get back")).toContain("travel-guide > Meals on the road");
});

test("keyword scores favor rare shared words and ignore filler words", () => {
  const [rare, common, , fillerOnly] = keywordScores("the grant office", ["grant closes", "office closes", "office laptop", "the laptop"]);
  expect(rare).toBeGreaterThan(common);
  expect(common).toBeGreaterThan(0);
  expect(fillerOnly).toBe(0);
});

test("taking turns keeps a passage that only one ranking likes", () => {
  const chunk = (id: string, text: string, vector: number[]) => ({ id, docId: id, docTitle: "", effective: "", section: "", text, start: 0, end: 0, vector });
  const chunks = [
    chunk("meaning", "journalists", [1, 0]),
    chunk("both", "reporter phone", [0.5, 0]),
    chunk("keywords", "reporter reporter", [0, 1]),
  ];
  const ids = (method: "alternate" | "fusion") => rank("reporter", [1, 0], chunks, 2, method).map(({ id }) => id);
  expect(ids("alternate")).toEqual(["meaning", "keywords"]);
  expect(ids("fusion")).not.toContain("meaning");
});
