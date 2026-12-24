import { expect, test } from "vitest";
import { keywordScores } from "../lib/keywords";
import { search } from "../lib/search";

// Each passage has to be among the ones sent to the model. The order doesn't matter to the model.
test.each([
  ["who approves a $700 claim", "expense-reimbursement-policy", "Approval limits"],
  ["when is the july donor report due", "donor-report-calendar", "Quarterly reports"],
  ["lost my laptop on the bus help", "new-staff-faq", "Who do I ask about my laptop?"],
  ["how much for food when im traveling", "travel-guide", "Meals on the road"],
  ["a reporter called me what do i say", "new-staff-faq", "Who can talk to journalists?"],
  // The two misses in error-log.csv, explained in decisions.md.
  ["How long do we keep attendance sheets?", "participant-privacy-policy", "How long we keep records"],
  ["How long do we keep attendance sheets?", "donor-report-howto", "File the evidence"],
  ["driving my own car to a 2 day workshop, what do i get back", "travel-guide", "Booking transport"],
  ["driving my own car to a 2 day workshop, what do i get back", "travel-guide", "Meals on the road"],
])("%s: finds %s > %s", async (question, docId, section) => {
  const found = (await search(question)).map((passage) => `${passage.docId} > ${passage.section}`);
  expect(found).toContain(`${docId} > ${section}`);
});

test("keyword scores favor rare shared words and ignore filler words", () => {
  const [rare, common, , fillerOnly] = keywordScores("the grant office", ["grant closes", "office closes", "office laptop", "the laptop"]);
  expect(rare).toBeGreaterThan(common);
  expect(common).toBeGreaterThan(0);
  expect(fillerOnly).toBe(0);
});
