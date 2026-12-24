# Decisions

## 1. Add keyword search and send six passages instead of four

December 25, 2026

### Why it had to be done

In the first round of 12 questions, two answers were wrong (see `error-log.csv`). Both misses started in the search: the passages the model needed ranked too low to reach it.

| Question | Passage it needed | Rank out of 58 | Sent to the model (top 4) |
| --- | --- | ---: | --- |
| How long do we keep attendance sheets? | How to write a donor report > File the evidence | 14 | No |
| driving my own car to a 2 day workshop, what do i get back | Travel guide > Booking transport | 6 | No |

Better instructions can't fix this, because the model can't use a passage it never sees.

The search only compared meaning. The passage with the five-year rule is mostly about filing donor reports, so its meaning looked far from the question, even though it has the exact words "attendance sheets".

### What changed

- The app also ranks passages by the words they share with the question (BM25), then combines that rank with the meaning rank (reciprocal rank fusion).
- It ignores filler words like "how", "for" and "when".
- It sends six passages (`TOP_K` in `lib/config.ts`).

### What I compared

I ran 23 questions through the search: the 9 from the test set that have an answer in the docs, 4 from the older automated tests, and 10 new ones. A question passes when every passage it needs reaches the model.

| Version | Questions with every needed passage sent |
| --- | ---: |
| Meaning only, 4 passages (before) | 21 of 23 |
| Meaning only, 6 passages | 22 of 23 |
| With keywords, counting filler words, 5 passages | 22 of 23 |
| With keywords, ignoring filler words, 5 passages | 22 of 23 |
| With keywords, ignoring filler words, 6 passages (chosen) | 23 of 23 |

The first plan was five passages. Counting filler words got both missing passages to the model, but it pushed the right passage for "a reporter called me what do i say" from 1st to 7th. Ignoring them fixed that, but left the five-year rule in 6th.

### What it costs

- Each prompt is longer, with two more passages than before.
- The extra passages can be off topic, so the model has more to ignore.
- Some correct passages moved down slightly, such as "how much for food when im traveling" from 1st to 2nd. They still reach the model.
- The five-year rule is the last of the six, so a small change to the docs could push it out again. A test in `tests/search.test.ts` checks for that.

### What happened after

I asked all 12 questions again the same day, with the same model and the same instructions, and logged no misses.

- The attendance answer now gives both rules, two years and five years, each with its source. It doesn't say outright that they conflict.
- The driving answer now gives the $0.40 per kilometer rate and the meal allowance.

### What this doesn't prove

- I used these questions to fix the search, so passing them again is a weak test. New questions would be a fairer one.
- The model can answer differently each time, so one good round doesn't guarantee the next.
- I suspected that the instructions also contributed to the driving miss, because the model had the meal allowance and still said "I don't know". It answered correctly once it also had the rate, so I left the instructions unchanged. I haven't tested how it responds when the passages contain only part of an answer.
