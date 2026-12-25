# Grounded assistant

A small RAG app that answers staff questions from 62 handbook docs, shows where each answer came from, and logs its mistakes. RAG stands for retrieval-augmented generation: the app searches the docs first, then a language model answers from what the search found.

I built it with Claude Code to find out exactly how an assistant like this breaks. Sandpiper Commons, the nonprofit in the docs, is fictional, and all the docs were written for this project with help from Claude. They contradict each other in 10 places on purpose, because real company docs do.

The app uses two models with different jobs:

| | Embedding model | Language model |
| --- | --- | --- |
| Which one | all-MiniLM-L6-v2 | Gemini or Claude |
| Job | Helps the search find passages by turning text into numbers | Reads those passages and writes the answer |
| Can write text | No | Yes |

## How it breaks

I tested the app with 80 questions, with the right answers written down first. They cover plain questions, topics where the docs contradict each other, topics the docs don't cover, messy questions phrased the way people type, and questions that need two passages. I used 32 of them (the dev set) to improve the app and only scored the other 48 (the test set).

| Right answers | First run | After two changes | After sending 20 passages |
| --- | ---: | ---: | ---: |
| Dev set | 24 of 32 | 30 of 32 | 31 of 32 |
| Test set | 40 of 48 | 40 of 48 | 45 of 48 |

The first two changes helped the questions I tuned on, and the test score didn't move. With one set of questions, I would have reported 30 of 32 and believed it. The third change raised the limit from six passages to 20, and it was the first to raise the test score.

### What I found

- The search decides the result. In the first run, the automatic check passed 70 of the 72 questions where the needed passages reached the language model, and none of the eight where they didn't.
- A fix that worked on 10 docs failed on 62. My first round had 12 questions and two misses. Keyword search fixed both, and both came back when the handbook grew.
- The worst answers cite a real source. Asked whether a 16-year-old can volunteer, the app said yes and quoted the 2024 handbook. The rule changed to 18 in 2025, but that passage never reached the language model.
- The newest doc isn't always right. After the first two changes, the app led with the current rule on eight of nine contradictions, up from three. It got the ninth wrong because the newest doc was a pilot that had already ended.
- It rarely makes things up. The first run said "I don't know" to all 16 questions the docs don't cover. After I asked for partial answers, one of them got the limit for the wrong card. With 20 passages it said "I don't know" to all 16 again.
- Lists needed more passages than I expected. On 24 new questions that ask for a full list, six passages gave 61 of the 111 facts and 20 gave 92.

### A second test on someone else's questions

I wrote the handbook and its questions with Claude, so I also tested the app on the [Single-Topic RAG Evaluation Dataset](https://www.kaggle.com/datasets/samuelmatsuoharris/single-topic-rag-evaluation-dataset) from Kaggle (MIT license, by Samuel Matsuo Harris). It has 120 questions about 20 real web pages and papers, and each question searches one document. I changed the first paragraph of the instructions, because it mentions a handbook, and kept the rules.

| Kaggle questions | Right | Partly right | Wrong |
| --- | ---: | ---: | ---: |
| Answer is in one passage | 34 of 39 | 0 | 5 |
| Answer needs several passages | 23 of 39 | 15 | 1 |
| Answer isn't in the document | 40 of 40 | 0 | 0 |

- The app never made up an answer to the 40 questions that have none.
- Lists are still the weakest part. Sending 20 passages instead of six raised the fully right answers from 44 to 51 of 78, and most of the gain came from questions that need several passages.
- Passages used to lose their heading when a long section was split, so the app named the wrong software version. Each one now keeps the nearest heading, and the fully right answers went from 51 to 57 of 78.
- Some answers are still never sent. With 20 passages, the search missed the name of the space station in a script and the year a game is set.

I left out two questions because their document doesn't contain the dataset's answer. The table shows the app as it is now, with the splitter from [decision 4](decisions.md), the limit from [decision 5](decisions.md), and the headings from [decision 6](decisions.md). Five of the 20 documents have fewer than 20 passages, so the app sends those whole. Claude graded every answer against the dataset's, and each grade is in [evals/kaggle-grades.csv](evals/kaggle-grades.csv).

### What still breaks

- Purchases over $750. The search sends the old rule on quotes without the memo that replaced it, so the app says one quote is enough.
- Questions that need two passages, when one of them ranks just past the limit. Asked what you get back for driving to a two-day workshop, the app gives the mileage rate and misses the meal allowance.
- Questions that ask for a full list, because the list can be spread over more passages than the app sends.
- Long pages without clear headings. The splitter has to guess which lines are headings, and in a TV script it picked lines of dialogue.
- Anything that depends on today's date, because the language model isn't told it.

Every miss is in [error-log.csv](error-log.csv), and [decisions.md](decisions.md) explains each change and what I compared. Claude wrote the questions and graded these runs against the right answers, so another person could score some of them differently.

## Why use RAG

A language model hasn't read your handbook. If you ask about your expense rules, it can only guess or say it doesn't know. RAG finds the relevant passages and puts them in the prompt, so the language model has something to answer from.

Answers are also easier to check. The app knows which passages the language model saw, so it can link an answer to the sentence behind it.

When a rule changes, you edit the doc and rebuild the index. Neither model needs retraining. Each question also sends 20 passages instead of every doc, which costs less when you pay by the token.

RAG lowers the risk of made-up answers, but it doesn't remove it. The language model can still misread a passage, and it can't use one the search missed.

These 62 docs total about 8,500 words, so they would still fit in one prompt. RAG matters more when a collection is too large for that. I kept this set small enough to trace every mistake by hand.

## How the RAG works

```mermaid
flowchart TB
  subgraph index["Before any question: npm run ingest"]
    docs["62 Markdown docs"] --> chunk["<b>Split</b><br/>at each ## heading<br/>into 336 passages"]
    chunk --> embedDocs["<b>Embed</b><br/>with the embedding model"]
    embedDocs --> store[("data/index.json<br/>336 vectors x 384 numbers")]
  end

  subgraph ask["For each question"]
    question(["Question"]) --> embedQuestion["<b>Embed</b><br/>with the embedding model<br/>1 vector x 384 numbers"]
    embedQuestion --> score["<b>Retrieve</b><br/>rank all 336 passages by<br/>meaning and by keywords,<br/>keep the top 20"]
    score --> prompt["<b>Augment</b><br/>prompt = instructions<br/>+ 20 passages + question"]
    question --> prompt
    prompt --> llm["<b>Generate</b><br/>the language model<br/>writes the answer"]
    llm --> cite["<b>Cite</b><br/>match each quote to its<br/>position in the doc"]
    cite --> answer(["Answer with citations"])
  end

  store --> score
```

### What "embed" means

To embed text is to turn it into a list of numbers that captures its meaning. That list is called a vector, or an embedding. Texts with similar meanings get vectors that point in similar directions, even when they share few words. That's how the app can search by meaning.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/embeddings-dark.svg">
  <img src="assets/embeddings-light.svg" alt="Five texts compared with the question &quot;How do I get my money back?&quot; Similarity scores: &quot;When will I be paid back for a purchase?&quot; 0.57, &quot;Submitting a reimbursement claim&quot; 0.34, &quot;How do I connect to the wifi?&quot; 0.15, &quot;How many vacation days do I get?&quot; 0.09, &quot;Office wifi password&quot; 0.09.">
</picture>

Each small block is one number from the vector. Blue is positive, red is negative, and gray is close to zero. You can't read the meaning from the blocks, but you can compare two whole vectors and get a score. Here, the two texts about getting paid back score highest, and the one about vacation days scores 0.09.

These scores come from the app's embedding model. To redraw the picture, run `npm run draw`.

### The embedding model

[all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) is a small, open-source neural network. It takes in text and returns 384 numbers. It can't write an answer, so the app uses it only for the search. A language model, Gemini or Claude, does the writing.

| Part of the name | What it means |
| --- | --- |
| all | Trained on a mix of datasets, more than a billion sentence pairs in total |
| MiniLM | A family of small transformer models from Microsoft, trained to imitate a larger one |
| L6 | Six transformer layers |
| v2 | Version 2 |

### How vectors capture similar meaning

Nobody programs in what words mean. The embedding model learns it from pairs of texts that belong together, such as a question and its answer. For each batch of pairs, training repeats these steps:

1. Embed every text.
2. Score each text against all the possible partners in the batch.
3. Compare the scores with the real pairs.
4. Adjust the embedding model's weights so real partners score higher and the rest score lower.

This is called contrastive learning. It also works on sentences the embedding model has never seen, because it learns general patterns instead of memorizing pairs.

Context counts too. The transformer layers use attention to update each token's vector based on the tokens around it, so "bank" gets a different vector in "river bank" than in "bank account".

The angle between two vectors then tells you how similar the texts are. Here's a toy example with two made-up numbers per vector instead of 384:

| Text | Vector | Cosine similarity to "refund" |
| --- | --- | ---: |
| refund | (0.9, 0.1) | 1.00 |
| reimbursement | (0.8, 0.3) | 0.97 |
| wifi | (0.1, 0.9) | 0.22 |

"Refund" and "reimbursement" point almost the same way, so their score is close to 1. In this example, the first number could stand for money and the second for internet. In the real embedding model, meaning is spread across all 384 numbers, and a single one rarely has a clear label.

"Similar" means two texts are about the same topic. They can still disagree. These are real scores from the app's embedding model:

| Text A | Text B | Score |
| --- | --- | ---: |
| Submit claims within 30 days. | Submit claims within 14 days. | 0.96 |
| refund | reimbursement | 0.56 |
| refund | wifi | 0.16 |

The two claim rules contradict each other, yet they score highest. The search can find both, but its scores can't show that they conflict. The language model has to notice that, so `instructions/v2.md` tells it to say so and lead with the newer rule.

### Index

`lib/chunk.ts` splits each doc at its `##` headings and keeps the character position of every passage, so the app can highlight a quote later. If a section is longer than 900 characters, it splits again between paragraphs, then at line breaks, sentences, and spaces if a piece is still too long. Each of those pieces keeps the nearest heading above it, even when the page has headings without `##`.

`lib/embed.ts` turns each passage, with its doc title and heading, into a vector:

1. A tokenizer cuts the text into word pieces. The passages here are 14 to 101 tokens long, and the embedding model accepts up to 512.
2. A transformer with six layers and 12 attention heads outputs one 384-number vector per token.
3. Mean pooling averages the token vectors into one vector for the passage.
4. L2 normalization scales that vector to length 1.

The embedding model is quantized to 8-bit weights and runs on your computer. `npm run ingest` saves the vectors to `data/index.json`, and `npm run dev` runs it for you each time.

### What "retrieve" means

To retrieve is to find the passages most likely to answer a question and pull them out of the full set. It's the "R" in RAG. In this app, retrieval ranks all 336 passages and keeps the top 20. It doesn't write or summarize anything, so the passages come out exactly as they appear in the docs.

For "How long do we keep attendance sheets?", it returns passages such as "How long we keep records" from the privacy policy and "File the evidence" from the donor report guide. The language model then answers from those passages.

Retrieval always returns 20 passages, even when none of them answers the question. A high rank means a passage is a closer match than the others, which doesn't guarantee that it's relevant.

### How retrieval ranks passages

The question goes through the same embedding model, so you can compare its vector with the passages. `lib/search.ts` scores every passage in two ways. The first is meaning, using cosine similarity. Both vectors have length 1, so this is a dot product:

```math
\text{score}(q, p) = \frac{q \cdot p}{\lVert q \rVert \, \lVert p \rVert} = \sum_{i=1}^{384} q_i \, p_i
```

This is an exact search. It costs O(N × d), or 336 × 384 = 129,024 multiplications per question. With millions of passages, you'd use a vector database with an approximate index such as HNSW, which is faster but can miss a close match.

The second is keywords. `lib/keywords.ts` uses BM25, which scores a passage by the words it shares with the question. Rare words count more, and filler words like "how" and "for" don't count at all. This catches passages that use your exact words but are mostly about something else.

The two scores use different scales, so the app compares ranks instead. It takes turns: the best passage by meaning, then the best by keywords, then the second by meaning, and so on, skipping repeats, until it has 20.

An earlier version added the ranks up with reciprocal rank fusion:

```math
\text{combined}(p) = \frac{1}{60 + \text{meaning rank}} + \frac{1}{60 + \text{keyword rank}}
```

That favored passages that were average in both lists over one that was the best in a single list. [decisions.md](decisions.md) has the comparison.

### What "augment" means

To augment is to add the retrieved passages to the prompt, so the language model has the facts it needs. It's the "A" in RAG. Only the prompt changes. The language model isn't trained on the docs, and it keeps nothing from one question to the next.

`lib/gemini.ts` or `lib/claude.ts` puts three things in the prompt:

1. The instructions, which tell the language model to answer only from the passages.
2. The 20 passages, each with its doc title, section, and effective date.
3. The question.

The language model can't see the other 330 passages, so anything retrieval missed is also missing from the prompt.

### What "generate" means

To generate is to write new text. It's the "G" in RAG, and the only step where the language model works. It reads the prompt and writes an answer in its own words, one token at a time.

Generation is also where made-up facts can appear, so each cited claim comes with a quote. Claude's API returns the exact position of each quote. Gemini writes its own quotes, so `lib/cite.ts` checks that each one is really in the passage and flags any that isn't. The check proves that the quote is real. It doesn't prove that the answer reads the quote correctly.

### Where it can go wrong

Either half can fail. The search can miss the right passage, or the language model can have the passage and still get the answer wrong. The app lists the 20 passages under every answer so you can tell which one happened.

This search miss comes from the first version, which had 10 docs, ranked only by meaning, and sent the top 4. The docs have two rules for "how long do we keep attendance sheets":

| Rank | Score | Passage | What it says |
| ---: | ---: | --- | --- |
| 1 | 0.573 | Program data standards > When records are due | When to upload records |
| 2 | 0.539 | Participant privacy policy > How long we keep records | Delete after two years |
| 3 | 0.533 | Program data standards > Data quality checks | Monthly review |
| 4 | 0.532 | How to record event attendance > Upload the records | Where to upload |
| 14 | 0.327 | How to write a donor report > File the evidence | Keep for five years |

The five-year rule ranked 14th, so the language model never saw it and couldn't report that the docs disagree. Better instructions wouldn't have fixed that. Keyword search brought the rule back, because it contains the exact words "attendance sheets". A test checks that it still reaches the language model.

## Run the app

You need Node.js 20.9 or later.

1. Run `npm install`.
2. Connect a language model, as described in the next section.
3. Run `npm run dev`. The first run downloads the embedding model, which is about 23 MB.
4. Open http://localhost:3020.

## Connect a language model

The search works without an account. To get written answers, connect Gemini, Claude, or both.

### Gemini

Gemini 3.8 Flash has a free tier with a daily limit on requests. Google uses free-tier content to improve its products, so don't add private documents.

1. Create a key in [Google AI Studio](https://aistudio.google.com/api-keys).
2. Copy `.env.example` to `.env.local`, unless you already have a `.env.local` file.
3. Paste the key after `GEMINI_API_KEY=` in `.env.local`.

### Claude

The Claude API charges for each question. Sign in with the `ant` CLI, or paste an API key after `ANTHROPIC_API_KEY=` in `.env.local`:

```bash
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
```

### Choose which language model answers

The app uses Gemini when there's a Gemini key, and Claude when there isn't. To choose one yourself, set `ANSWER_WITH` to `gemini` or `claude` in `.env.local`. You'll see the language model's name under each answer and in the error log.

Never commit `.env.local`. Git ignores it.

## Test it

`evals/questions.csv` holds the questions, the right answers, the passages each one needs, and the key facts an answer has to include.

To score the search, without a language model:

```bash
npm run eval
```

This compares four ranking methods at several cutoffs, with 95% intervals and mean reciprocal rank (MRR). It lists the dev misses and only counts the test misses.

To ask every question through the web app, start the app in one terminal, then run this in another:

```bash
npm run eval:answers -- my-run
```

It saves each answer in `evals/runs/my-run.json`. If you hit a rate limit, run the same command again later and it continues where it stopped. Add `dev` or `test` at the end to ask only one set.

The automatic check only looks for key facts, so read the answers too. In the first run it passed 70 of 80, and reading them brought that down to 64. `evals/close-reading.csv` lists every answer I marked as a miss.

You can also click Log a miss under any answer in the app, which adds a row to `error-log.csv`.

To see what the search finds for one question:

```bash
npm run search -- "how long do we keep attendance sheets"
```

To compare how many passages to send, choose a set and some limits. Without `--answer` it only scores the search, which costs nothing. With it, every question goes to the language model once per limit.

```bash
npm run eval:limit -- dev 6 12 20 30 --answer
```

This uses `evals/questions.csv` and the 24 list questions in `evals/list-questions.csv`.

To run the Kaggle test, download the dataset, put its four CSV files in `data/kaggle/`, and choose a name for the run. It sends 120 questions to the language model.

```bash
npm run eval:kaggle -- my-run
```

Git ignores `data/`, so the web pages and papers in the dataset aren't copied into this repo.

## Change the docs or the search

The docs are Markdown files in `docs/`. Each one starts with a title, an owner, and an effective date. Restart the app after you change a doc, so it rebuilds the index.

`lib/config.ts` sets the number of passages (`TOP_K`), the longest passage length, and both kinds of model.

## Known limits

- The app doesn't remember earlier questions.
- The search always returns 20 passages, even when nothing in the docs is relevant.
- The language model isn't told today's date, so it can treat an expired rule as current.
- It only runs on your computer, because it has no sign-in and saves the log to a local file.
