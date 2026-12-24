# Grounded assistant

A small RAG app that answers staff questions from 10 handbook docs, shows where each answer came from, and logs its mistakes. RAG stands for retrieval-augmented generation: the app searches the docs first, then a language model answers from what the search found.

I built it with Claude Code to find out exactly how an assistant like this breaks. Sandpiper Commons, the nonprofit in the docs, is fictional, and all the docs were written for this project with help from Claude. They contradict each other in three places on purpose, because real company docs do.

The app uses two models with different jobs:

| | Embedding model | Language model |
| --- | --- | --- |
| Which one | all-MiniLM-L6-v2 | Gemini or Claude |
| Job | Helps the search find passages by turning text into numbers | Reads those passages and writes the answer |
| Can write text | No | Yes |

## How it breaks

I tested the app with 12 questions, with the right answers written down first. They covered plain questions, topics where the docs contradict each other, topics the docs don't cover, and messy questions phrased the way people type. The app got 10 right. Both misses started in the search.

| Question | Answer | What went wrong |
| --- | --- | --- |
| How long do we keep attendance sheets? | Two years | Another doc says five years. That passage ranked 14th of 58, and only the top 4 went to the language model. |
| driving my own car to a 2 day workshop, what do i get back | "I don't know" | The passage with the $0.40 per kilometer rate ranked 6th, just below the cutoff. |

The first miss is the more serious one. The answer sounded confident, and the two-year rule is real, so a reader would have no reason to doubt it. I first logged it as "didn't mention that docs disagree", which pointed to the language model. The list of passages it received showed the real cause: the five-year rule wasn't among them.

I changed the search and left the instructions as they were. The search now matches keywords as well as meaning, and sends six passages instead of four. An earlier version of the fix got both missing passages to the language model but pushed out the right one for a different question, because it counted words like "how" and "for" as matches.

I asked the same 12 questions again and logged no misses. That doesn't prove the app is reliable, because I used those questions to fix the search. Three weaknesses remain:

- The attendance answer now gives both rules, but it doesn't say that they conflict.
- The five-year rule is the last of the six passages, so a small change to the docs could push it out again.
- I haven't tested how the app responds when the passages contain only part of an answer.

Every miss is in [error-log.csv](error-log.csv). [decisions.md](decisions.md) explains the search change and the options I compared.

## Why use RAG

A language model hasn't read your handbook. If you ask about your expense rules, it can only guess or say it doesn't know. RAG finds the relevant passages and puts them in the prompt, so the language model has something to answer from.

Answers are also easier to check. The app knows which passages the language model saw, so it can link an answer to the sentence behind it.

When a rule changes, you edit the doc and rebuild the index. Neither model needs retraining. Each question also sends six passages instead of every doc, which costs less when you pay by the token.

RAG lowers the risk of made-up answers, but it doesn't remove it. The language model can still misread a passage, and it can't use one the search missed.

These 10 docs total only about 2,000 words, so they would all fit in one prompt. RAG matters more when a collection is too large for a prompt. I kept this set small so that mistakes are easier to trace.

## How the RAG works

```mermaid
flowchart TB
  subgraph index["Before any question: npm run ingest"]
    docs["10 Markdown docs"] --> chunk["<b>Split</b><br/>at each ## heading<br/>into 58 passages"]
    chunk --> embedDocs["<b>Embed</b><br/>with the embedding model"]
    embedDocs --> store[("data/index.json<br/>58 vectors x 384 numbers")]
  end

  subgraph ask["For each question"]
    question(["Question"]) --> embedQuestion["<b>Embed</b><br/>with the embedding model<br/>1 vector x 384 numbers"]
    embedQuestion --> score["<b>Retrieve</b><br/>rank all 58 passages by<br/>meaning and by keywords,<br/>keep the top 6"]
    score --> prompt["<b>Augment</b><br/>prompt = instructions<br/>+ 6 passages + question"]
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

The two claim rules contradict each other, yet they score highest. The search can find both, but its scores can't show that they conflict. The language model has to notice that, and the first version of my instructions (`instructions/v1.md`) doesn't tell it to.

### Index

`lib/chunk.ts` splits each doc at its `##` headings and keeps the character position of every passage, so the app can highlight a quote later. If a section is longer than 900 characters, it splits again between paragraphs.

`lib/embed.ts` turns each passage, with its doc title and heading, into a vector:

1. A tokenizer cuts the text into word pieces. The passages here are 23 to 101 tokens long, and the embedding model accepts up to 512.
2. A transformer with six layers and 12 attention heads outputs one 384-number vector per token.
3. Mean pooling averages the token vectors into one vector for the passage.
4. L2 normalization scales that vector to length 1.

The embedding model is quantized to 8-bit weights and runs on your computer. `npm run ingest` saves the vectors to `data/index.json`, and `npm run dev` runs it for you each time.

### What "retrieve" means

To retrieve is to find the passages most likely to answer a question and pull them out of the full set. It's the "R" in RAG. In this app, retrieval ranks all 58 passages and keeps the top 6. It doesn't write or summarize anything, so the passages come out exactly as they appear in the docs.

For "How long do we keep attendance sheets?", it returns passages such as "How long we keep records" from the privacy policy and "File the evidence" from the donor report guide. The language model then answers from those passages.

Retrieval always returns six passages, even when none of them answers the question. A high rank means a passage is a closer match than the others, which doesn't guarantee that it's relevant.

### How retrieval ranks passages

The question goes through the same embedding model, so you can compare its vector with the passages. `lib/search.ts` scores every passage in two ways. The first is meaning, using cosine similarity. Both vectors have length 1, so this is a dot product:

```math
\text{score}(q, p) = \frac{q \cdot p}{\lVert q \rVert \, \lVert p \rVert} = \sum_{i=1}^{384} q_i \, p_i
```

This is an exact search. It costs O(N × d), or 58 × 384 = 22,272 multiplications per question. With millions of passages, you'd use a vector database with an approximate index such as HNSW, which is faster but can miss a close match.

The second is keywords. `lib/keywords.ts` uses BM25, which scores a passage by the words it shares with the question. Rare words count more, and filler words like "how" and "for" don't count at all. This catches passages that use your exact words but are mostly about something else.

The two scores use different scales, so the app combines the ranks instead, a method called reciprocal rank fusion:

```math
\text{combined}(p) = \frac{1}{60 + \text{meaning rank}} + \frac{1}{60 + \text{keyword rank}}
```

The six passages with the highest combined score go to the language model. The first version used only meaning and sent four. [decisions.md](decisions.md) explains the change.

### What "augment" means

To augment is to add the retrieved passages to the prompt, so the language model has the facts it needs. It's the "A" in RAG. Only the prompt changes. The language model isn't trained on the docs, and it keeps nothing from one question to the next.

`lib/gemini.ts` or `lib/claude.ts` puts three things in the prompt:

1. The instructions, which tell the language model to answer only from the passages.
2. The six passages, each with its doc title, section, and effective date.
3. The question.

The language model can't see the other 52 passages, so anything retrieval missed is also missing from the prompt.

### What "generate" means

To generate is to write new text. It's the "G" in RAG, and the only step where the language model works. It reads the prompt and writes an answer in its own words, one token at a time.

Generation is also where made-up facts can appear, so each cited claim comes with a quote. Claude's API returns the exact position of each quote. Gemini writes its own quotes, so `lib/cite.ts` checks that each one is really in the passage and flags any that isn't. The check proves that the quote is real. It doesn't prove that the answer reads the quote correctly.

### Where it can go wrong

Either half can fail. The search can miss the right passage, or the language model can have the passage and still get the answer wrong. The app lists the six passages under every answer so you can tell which one happened.

This search miss comes from the first version, which ranked only by meaning and sent the top 4. The docs have two rules for "how long do we keep attendance sheets":

| Rank | Score | Passage | What it says |
| ---: | ---: | --- | --- |
| 1 | 0.573 | Program data standards > When records are due | When to upload records |
| 2 | 0.539 | Participant privacy policy > How long we keep records | Delete after two years |
| 3 | 0.533 | Program data standards > Data quality checks | Monthly review |
| 4 | 0.532 | How to record event attendance > Upload the records | Where to upload |
| 14 | 0.327 | How to write a donor report > File the evidence | Keep for five years |

The five-year rule ranked 14th, so the language model never saw it and couldn't report that the docs disagree. Better instructions wouldn't have fixed that. With keyword search added, the rule ranks 6th and reaches the language model. Because it's the last passage sent, a test checks for it.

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

## Test it and log misses

1. Write 20 questions and their right answers in `evals/questions.csv` before you ask any of them. `evals/planted-conflicts.md` lists the contradictions.
2. Ask each question in the app.
3. For each wrong answer, click Log a miss. The app adds a row to `error-log.csv`.
4. Copy `instructions/v1.md` to `instructions/v2.md`, make your changes, and set `INSTRUCTIONS_VERSION` to `"v2"` in `lib/config.ts`.
5. Ask all 20 again. Fill in the `fix_tried` and `result_after_fix` columns by hand.

To check the search by itself, without a language model:

```bash
npm run search -- "how long do we keep attendance sheets"
```

## Change the docs or the search

The docs are Markdown files in `docs/`. Each one starts with a title, an owner, and an effective date. Restart the app after you change a doc, so it rebuilds the index.

`lib/config.ts` sets the number of passages (`TOP_K`), the longest passage length, and both kinds of model.

## Known limits

- The app doesn't remember earlier questions.
- The search always returns six passages, even when nothing in the docs is relevant.
- It only runs on your computer, because it has no sign-in and saves the log to a local file.
