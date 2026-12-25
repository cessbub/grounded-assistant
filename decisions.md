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

## 2. Take turns between the two rankings instead of adding them up

December 25, 2026

### Why it had to be done

I grew the handbook from 10 docs to 62, which took it from 58 passages to 336. Both misses from decision 1 came back.

A third question showed the cause. For "a reporter called me what do i say", the right passage ranked 1st by meaning but 13th after fusion, because it shares no words with the question. Reciprocal rank fusion adds the two ranks up, so a passage that is average in both lists beats one that is the best in a single list.

### What changed

The search now takes the best passage by meaning, then the best by keywords, then the second by meaning, and so on, until it has six.

### What I compared

I split 80 questions into a dev set for tuning and a test set that I only score. Of those, 25 dev and 39 test questions have an answer in the docs. The table shows how often every needed passage reached the top six.

| Method | Dev | Test |
| --- | ---: | ---: |
| Meaning only | 21 of 25 | 34 of 39 |
| Keywords only | 20 of 25 | 31 of 39 |
| Fusion, from decision 1 | 22 of 25 | 34 of 39 |
| Taking turns (chosen) | 23 of 25 | 34 of 39 |

I also tried two changes on the dev set and dropped both. Matching word forms, such as "sheet" and "sheets", didn't add any questions. Sending 10 passages instead of six gained two dev questions with fusion, but none on the test set.

### What this doesn't prove

On the test set, taking turns does no better than fusion, or than meaning alone. I kept it because it fixes a flaw I can explain, and it stopped the worst answer in the first run: that a 16-year-old can volunteer. It also broke one test question that fusion got right.

## 3. Tell the language model what to do with conflicts and partial answers

December 25, 2026

### Why it had to be done

With `instructions/v1.md`, the app often listed two conflicting rules without saying which one is current. It also said "I don't know" when it had part of an answer.

### What changed

`instructions/v2.md` tells the language model to lead with the rule that has the later effective date, and to give a partial answer and name the gap.

### What happened after

| | Baseline | After decisions 2 and 3 |
| --- | ---: | ---: |
| Dev, right after reading each answer | 24 of 32 | 30 of 32 |
| Test, right after reading each answer | 40 of 48 | 40 of 48 |
| Test, automatic check | 43 of 48 | 41 of 48 |

Nine contradiction questions have one current rule. The app led with it on three in the baseline, six after decision 2, and eight after decision 3.

The new instructions also caused new misses. Asked how many days people can work from home, the app led with a pilot that ended in June 2026, because it was the newest doc.

### What this doesn't prove

The changes helped the questions I tuned on, and the test score didn't move. The 80 questions and their grades came from Claude, so they need a second grader. I've now seen the test results, so the next change needs new test questions.

## 4. Keep splitting until every passage fits the limit

December 25, 2026

### Why it had to be done

The splitter only looked for headings and blank lines. The handbook has both, so the problem never showed. On the Kaggle documents, a 76,000-character paper with no blank lines became one passage, and one question sent 111,489 characters to the language model. The embedding model only reads the start of a passage that long, so the search couldn't see the rest.

### What changed

`lib/chunk.ts` now tries blank lines, then line breaks, then sentences, then spaces, and stops when every piece is 900 characters or less. The handbook index is byte for byte the same as before.

### What I compared

| 120 Kaggle questions | Old splitter | New splitter |
| --- | ---: | ---: |
| Longest passage | 75,993 characters | 900 characters |
| Average text sent per question | 11,282 characters | 4,135 characters |
| One passage, right | 32 of 39 | 31 of 39 |
| Several passages, right | 16 of 39 | 13 of 39 |
| No answer in the document, right | 40 of 40 | 40 of 40 |

The new splitter sends 63% less text and gets four fewer answers fully right. I kept it because the old one could send almost a whole document, which costs more and skips the search.

### What this doesn't prove

Four answers out of 78 could be chance, since I ran each version once. The smaller passages also needed a higher limit than six, which is decision 5.

## 5. Send 20 passages instead of six

December 25, 2026

### Why it had to be done

Most of the partly right answers were lists. "What are the four steps" needs four passages, and six slots shared with near misses often aren't enough.

### What changed

`TOP_K` is now 20. Nothing else in the search or the instructions changed.

### What I compared

I wrote 24 new questions that ask for a full list and put half in the dev set and half in the test set. I chose the limit on the dev set, before looking at any test result.

| Dev set | 6 | 12 | 20 | 30 |
| --- | ---: | ---: | ---: | ---: |
| Other questions, automatic check | 23 of 25 | 23 of 25 | 23 of 25 | 25 of 25 |
| Not in the docs, automatic check | 7 of 7 | 7 of 7 | 7 of 7 | 7 of 7 |
| Facts found in list answers | 31 of 56 | 40 of 56 | 47 of 56 | 51 of 56 |
| Average text sent, in characters | 760 | 1,492 | 2,433 | 3,619 |

I chose 20 because it gets most of the gain, and 30 sends about 50% more text.

My first run of this table was slightly wrong. The evaluation embedded all the questions in one batch, and padding shifted each vector a little, so 31 of 104 questions got different passages than the app would send at a limit of 20. A search test caught it. The evaluation now embeds one question at a time, like the app, and I asked every affected question again. In the first run, 20 matched 30 on the other questions, which helped me choose it. In the corrected run, 30 does better on two more questions. I kept 20 because I had already looked at its test results, and switching then would have made the test set part of the tuning.

### What happened after

| | 6 | 20 |
| --- | ---: | ---: |
| Handbook test questions, right after reading | 40 of 48 | 45 of 48 |
| Facts found in 12 new list questions, test set | 30 of 55 | 45 of 55 |
| Kaggle, fully right after reading | 44 of 78 | 51 of 78 |
| Kaggle, no answer in the document | 40 of 40 | 40 of 40 |

On Kaggle, nine answers became fully right and two stopped being fully right.

### What it costs

Each handbook question sends about three times as much text, from 736 to 2,429 characters on the test set. Kaggle questions went from 4,135 to 12,584. The list of passages under each answer is also longer to check.

### What this doesn't prove

I ran each limit once, and Claude wrote the handbook questions and graded the answers. I had also seen earlier results on the 48 test questions, although not on the 12 new lists. Twenty passages is a small share of this handbook, but it covers a short document completely, so the Kaggle gain is partly from sending more of the document. The Kaggle runs still embed questions in batches, the same way at both limits, so the comparison is fair but single answers could differ from the app.

## 6. Keep the nearest heading with every split passage

December 25, 2026

### Why it had to be done

The splitter only knew `##` headings, and pages copied from the web don't have them. A passage from the middle of a changelog arrived with no version number. Asked when UTF-8 support was added, the app named the wrong release, because the only version in the passage was the next one down.

### What changed

`lib/chunk.ts` now looks for plain lines that read like headings: short, starting with a capital letter or a number, without closing punctuation, and set apart from the text around them. It cuts a long section before each heading and adds the nearest one to the section name. A version number stays until the next one, so a passage can be labeled "1.4 > Balance changes". The label is embedded, searched, and sent to the language model with the passage.

The handbook has no section long enough to split, so its index is byte for byte the same and its results don't change.

### What I compared

| 120 Kaggle questions, 20 passages | Without headings | With headings |
| --- | ---: | ---: |
| One passage, right | 32 of 39 | 34 of 39 |
| Several passages, right | 19 of 39 | 23 of 39 |
| No answer in the document, right | 40 of 40 | 40 of 40 |
| Average text sent per question | 12,584 characters | 11,787 characters |

Eight answers became fully right and two stopped being fully right. I also checked the labels in the longest changelog against its version numbers, and all 299 matched. My first version of the rule skipped some version numbers there, so I fixed it and asked that document's six questions again.

### What still breaks

The app still can't say which patch added pet adoption. That passage now has the right label, 1.6.3, but the search doesn't rank it in the top 20. The two answers that got worse have the same cause: the new splits moved the right passage out of the 20.

The heading rule is a guess, and it can be wrong. In a TV script it treats lines of dialogue as headings, and in a research paper it picked up a title from the list of references.

### What this doesn't prove

I wrote the rule after reading the Kaggle misses and checked it on the same 20 documents, so this isn't an unseen test. Two of the eight gains are version questions that the headings clearly explain. The others could come from the new split points or from chance, since I ran each version once and Claude graded the answers.
