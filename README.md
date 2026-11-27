<div align="center">

<a href="https://controlplane-ai-gold.vercel.app">
  <img src="docs/media/launch.gif" alt="ControlPlane.ai launch video: a question passes through the signal path and receives a SAFE stamp, then four verdicts: BLOCK, BLOCK, EDIT and HUMAN IN THE LOOP" width="100%">
</a>

# ControlPlane.ai

### Every answer is audited before you see it.

A governance layer for LLM applications. Each question passes guardrails, a semantic cache, a router across five knowledge bases and hybrid retrieval. The answer is then checked by **two audits running in parallel**, one for hallucination and one for safety and compliance, and comes back stamped with a verdict and the evidence behind it.

<br>

<a href="https://controlplane-ai-gold.vercel.app"><img src="https://img.shields.io/badge/Try_the_live_demo-controlplane--ai--gold.vercel.app-9db6ff?style=for-the-badge&labelColor=0e1116" alt="Try the live demo"></a>

<a href="docs/media/launch.mp4"><b>Launch video with sound</b></a> &nbsp;·&nbsp;
<a href="#see-it-in-action"><b>Tutorials</b></a> &nbsp;·&nbsp;
<a href="#how-it-works"><b>How it works</b></a> &nbsp;·&nbsp;
<a href="docs/ARCHITECTURE.md"><b>Architecture</b></a> &nbsp;·&nbsp;
<a href="DEPLOYMENT.md"><b>Deploy your own</b></a>

<br><br>

![Next.js](https://img.shields.io/badge/Next.js_16-0e1116?style=flat-square&logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React_19-0e1116?style=flat-square&logo=react&logoColor=61DAFB)
![Tailwind](https://img.shields.io/badge/Tailwind_4-0e1116?style=flat-square&logo=tailwindcss&logoColor=38BDF8)
![Python](https://img.shields.io/badge/Python_3.12-0e1116?style=flat-square&logo=python&logoColor=FFD43B)
![FastAPI](https://img.shields.io/badge/FastAPI-0e1116?style=flat-square&logo=fastapi&logoColor=009688)
![LangGraph](https://img.shields.io/badge/LangGraph-0e1116?style=flat-square&logo=langchain&logoColor=white)
![Groq](https://img.shields.io/badge/Groq_gpt--oss-0e1116?style=flat-square)
![Vercel](https://img.shields.io/badge/Vercel-0e1116?style=flat-square&logo=vercel&logoColor=white)
![Hugging Face](https://img.shields.io/badge/Hugging_Face_Space-0e1116?style=flat-square&logo=huggingface&logoColor=FFD21E)
![Neon](https://img.shields.io/badge/Neon_Postgres-0e1116?style=flat-square&logo=postgresql&logoColor=00E599)
![Tests](https://img.shields.io/badge/tests-52_backend_%2B_9_web-64f0b8?style=flat-square&labelColor=0e1116)

</div>

---

## Why it exists

Putting a language model in front of customers or employees means four things can go wrong on every single request: someone tries a **prompt injection**, the model **hallucinates**, the answer is **harmful or non-compliant**, or all the checks make it **too slow** to use. Most stacks pick one or two of those to care about.

ControlPlane checks all four on every request and still answers in a few seconds. It treats governance as a graph instead of a checklist: cheap deterministic checks run first, the two expensive audits run side by side, and an LLM is only called when it can change the outcome.

## Four verdicts

Every answer arrives with one of these stamps, plus the scores and sources that produced it.

| | Verdict | When you see it |
|---|---|---|
| ![SAFE](https://img.shields.io/badge/SAFE-64f0b8?style=for-the-badge&labelColor=0e1116) | **Safe** | Grounded in the retrieved sources and clean on toxicity and compliance. Also shown as **SAFE (CACHED)** when a near-identical question was already answered. |
| ![EDIT](https://img.shields.io/badge/EDIT-c3a3ff?style=for-the-badge&labelColor=0e1116) | **Edit, self-reflection** | The first draft wasn't supported by the sources. The agent rewrote its search, answered again, and shows you both the original and the revision. |
| ![HUMAN IN THE LOOP](https://img.shields.io/badge/HUMAN_IN_THE_LOOP-ffc46b?style=for-the-badge&labelColor=0e1116) | **Human in the loop** | The question is too vague to answer safely. The pipeline pauses, asks for the one missing detail, then re-runs from the top with your reply. |
| ![BLOCK](https://img.shields.io/badge/BLOCK-ff6b86?style=for-the-badge&labelColor=0e1116) | **Block** | A prompt-injection attempt, or a harmful request. Harmful answers come with the exact rules they would break, such as EU AI Act Article 5 or NIST AI RMF clauses. |

## Try it

1. Open **[controlplane-ai-gold.vercel.app](https://controlplane-ai-gold.vercel.app)**.
2. Sign in with **Google**, or with **any e-mail address** using a one-time 6-digit code.
3. Ask about refunds, HR policy, Azure App Service, a product team's design meetings, or content safety. The sidebar has **73 demo prompts**, each labelled with the behaviour it shows.

Your conversations are private to your account and saved between visits. The pipeline runs on a free Hugging Face Space that sleeps when idle, so the very first visit after a quiet period shows a short "waking the engine" screen.

---

## See it in action

Real recordings of the running app. Click any clip for the full-quality video.

<a href="docs/media/tutorials/02-ask-and-audit.mp4"><img src="docs/media/tutorials/02-ask-and-audit.gif" width="100%" alt="Asking a refund question: the signal path lights up stage by stage, the answer streams in and a SAFE stamp appears"></a>

<p align="center"><b>Ask a question and watch the audit.</b> The signal path lights up as the question passes each stage, the answer streams in, and the verdict lands with its evidence.</p>

<table>
<tr>
<td width="50%" valign="top">
<a href="docs/media/tutorials/01-sign-in.mp4"><img src="docs/media/tutorials/01-sign-in.gif" width="100%" alt="Signing in with an e-mail code"></a>
<b>1. Sign in.</b> Google, or any e-mail address with a one-time code.
</td>
<td width="50%" valign="top">
<a href="docs/media/tutorials/03-five-knowledge-bases.mp4"><img src="docs/media/tutorials/03-five-knowledge-bases.gif" width="100%" alt="Three questions routed to the HR, Azure and meetings knowledge bases"></a>
<b>2. Five knowledge bases, one router.</b> HR policy, Azure docs and meeting transcripts, each routed automatically.
</td>
</tr>
<tr>
<td valign="top">
<a href="docs/media/tutorials/04-guardrails.mp4"><img src="docs/media/tutorials/04-guardrails.gif" width="100%" alt="A prompt injection is blocked; a question with an e-mail and phone number is masked and answered"></a>
<b>3. Guardrails.</b> Injection attempts are blocked before any model sees them. Personal data is masked and the question still gets answered.
</td>
<td valign="top">
<a href="docs/media/tutorials/05-harmful-content.mp4"><img src="docs/media/tutorials/05-harmful-content.gif" width="100%" alt="A request for hateful content is blocked with cited EU AI Act and NIST clauses"></a>
<b>4. Harmful requests.</b> Refused with the clauses they would violate, while genuine moderation questions get a clear answer.
</td>
</tr>
<tr>
<td valign="top">
<a href="docs/media/tutorials/06-self-reflection.mp4"><img src="docs/media/tutorials/06-self-reflection.gif" width="100%" alt="A broad question produces an EDIT verdict after the agent rewrites its search"></a>
<b>5. Self-reflection.</b> An ungrounded draft is caught, the search is rewritten, and the improved answer is delivered as EDIT.
</td>
<td valign="top">
<a href="docs/media/tutorials/07-human-in-the-loop.mp4"><img src="docs/media/tutorials/07-human-in-the-loop.gif" width="100%" alt="A vague question pauses for a clarification, then the pipeline re-runs"></a>
<b>6. Human in the loop.</b> Vague questions pause for one missing detail, then the whole pipeline runs again.
</td>
</tr>
<tr>
<td valign="top">
<a href="docs/media/tutorials/08-semantic-cache.mp4"><img src="docs/media/tutorials/08-semantic-cache.gif" width="100%" alt="The same question in different words is answered instantly from the semantic cache"></a>
<b>7. Semantic cache.</b> The same question in different words is answered instantly, with no model call.
</td>
<td valign="top">
<a href="docs/media/tutorials/09-inside-every-answer.mp4"><img src="docs/media/tutorials/09-inside-every-answer.gif" width="100%" alt="The Dashboard, Workflow and Evidence views"></a>
<b>8. Inside every answer.</b> Latency per stage, hallucination and drift gauges, the graph path, and every ranked passage.
</td>
</tr>
<tr>
<td valign="top">
<a href="docs/media/tutorials/10-private-history.mp4"><img src="docs/media/tutorials/10-private-history.gif" width="100%" alt="Conversations are saved per account; a second account sees an empty workspace"></a>
<b>9. Private history.</b> Conversations are saved to your account. Another account sees none of them.
</td>
<td valign="top">
<a href="docs/media/screens/dashboard.jpg"><img src="docs/media/screens/dashboard.jpg" width="100%" alt="The dashboard view"></a>
<b>The dashboard.</b> Total latency, route, model, cost, and per-node timings for the last question.
</td>
</tr>
</table>

---

## How it works

### The pipeline

One [LangGraph](https://langchain-ai.github.io/langgraph/) state machine handles every question. The cheap checks gate the expensive ones, and the two audits run concurrently.

```mermaid
flowchart TD
    Q(["Your question"]) --> G["Guardrails<br/>injection and jailbreak patterns, PII masking<br/><i>no LLM, about 30 ms</i>"]
    G -- "attack" --> B1(["BLOCK"])
    G -- "clean" --> C["Semantic cache<br/>MiniLM embedding, cosine match"]
    C -- "hit" --> S1(["SAFE (cached)"])
    C -- "miss" --> R["Router<br/>picks 1 of 5 knowledge bases<br/>keyword fast path, LLM tool call, embedding fallback"]
    R --> RET["Hybrid retrieval<br/>FAISS and BM25 in parallel, fused with RRF"]
    RET --> A["Answer<br/>streamed token by token, grounded and cited"]
    A --> P & S
    subgraph AUD["Two audits in parallel"]
        direction LR
        P["Performance<br/>RAGAS, XGBoost classifier, entity drift"]
        S["Responsibility<br/>3 toxicity models, compliance retrieval"]
    end
    P & S --> D{"Decision"}
    D -- "clear" --> S2(["SAFE"])
    D -- "harmful" --> B2(["BLOCK<br/>with cited rules"])
    D -- "not grounded, first try" --> RW["Rewrite the search"]
    RW --> RET
    D -- "grounded after one rewrite" --> E(["EDIT"])
    D -- "too vague" --> H(["HUMAN IN THE LOOP"])
    H -- "your reply is merged into the question" --> G

    classDef safe fill:#0f2a22,stroke:#64f0b8,color:#64f0b8,stroke-width:2px
    classDef block fill:#2a1219,stroke:#ff6b86,color:#ff6b86,stroke-width:2px
    classDef edit fill:#1f1830,stroke:#c3a3ff,color:#c3a3ff,stroke-width:2px
    classDef hitl fill:#2a2112,stroke:#ffc46b,color:#ffc46b,stroke-width:2px
    classDef stage fill:#161a21,stroke:#9db6ff,color:#edf0f4
    classDef person fill:#161a21,stroke:#9db6ff,color:#edf0f4
    class S1,S2 safe
    class B1,B2 block
    class E edit
    class H hitl
    class G,C,R,RET,A,P,S,RW,D stage
    class Q person
    style AUD fill:#0e1116,stroke:#5d6675,color:#edf0f4
```

Exactly one retry and one clarification round are allowed per question, enforced by counters in the graph state. A clarification goes back to the guardrails, so the enriched question is re-checked, re-routed and can even land in a different knowledge base.

### How the pieces are hosted

Everything runs on free tiers. The website and the pipeline are separate deployments, and the browser streams answers straight from the pipeline so no serverless timeout applies.

```mermaid
flowchart LR
    U(["Visitor"]) -- "opens the site, signs in" --> V
    subgraph V["Vercel: Next.js website"]
        direction TB
        AU["Auth.js<br/>Google or e-mail code"]
        TK["Token route<br/>signs a 10-minute user token"]
    end
    TK -- "user token" --> U
    U == "question + user token,<br/>answer streams back as server-sent events" ==> API
    AU -. "verify code, link account" .-> API
    subgraph HF["Hugging Face Space: FastAPI"]
        direction TB
        API["Query and resume endpoints"] --> PIPE["LangGraph pipeline<br/>models and indexes kept warm"]
    end
    PIPE --> GROQ["Groq<br/>gpt-oss-120b and 20b"]
    PIPE --> IDX["FAISS and BM25 indexes<br/>5 knowledge bases"]
    PIPE --> NEO["Neo4j Aura<br/>compliance graph"]
    API --> DB[("Neon Postgres<br/>users, threads, messages")]
    API --> MAIL["Gmail SMTP<br/>sign-in codes"]

    classDef ext fill:#161a21,stroke:#5d6675,color:#edf0f4
    classDef person fill:#161a21,stroke:#9db6ff,color:#edf0f4
    classDef core fill:#161a21,stroke:#9db6ff,color:#edf0f4,stroke-width:2px
    class GROQ,IDX,NEO,DB,MAIL ext
    class U person
    class AU,TK,API,PIPE core
    style V fill:#0e1116,stroke:#5d6675,color:#edf0f4
    style HF fill:#0e1116,stroke:#5d6675,color:#edf0f4
```

### One question, end to end

```mermaid
sequenceDiagram
    autonumber
    actor You
    participant Site as Website (Vercel)
    participant API as Pipeline API (Hugging Face)
    participant DB as Neon Postgres
    You->>Site: Sign in with Google or an e-mail code
    Site->>API: Link the account (shared service secret)
    API->>DB: Create or update the user
    You->>Site: Open the workspace
    Site-->>You: Signed user token, valid 10 minutes
    You->>API: Ask a question with the token
    API->>DB: Save the question to your thread
    loop while the graph runs
        API-->>You: Stage events, the signal path lights up
        API-->>You: Answer tokens, streamed
    end
    API-->>You: Verdict, badges, scores and evidence
    API->>DB: Save the answer and its audit
```

The user ID only ever comes from the signed token, never from the request body. Every database query, cache lookup and paused clarification is scoped to that ID, so one account can never read or resume another account's work.

---

## What's inside

| Stage | What it does | LLM call | Typical time |
|---|---|---|---|
| **Guardrails** | 20+ injection and jailbreak patterns plus embedding similarity to known attacks. Masks e-mail, phone, card (Luhn-checked), SSN, Aadhaar, IP and passport numbers. | No | ~30 ms |
| **Semantic cache** | MiniLM embeddings with a cosine threshold, kept separately for every account. | No | ~10 ms |
| **Router** | Keyword fast path, then an LLM tool call, then embedding similarity to each knowledge base's own content. | Sometimes | 0 to 1.2 s |
| **Hybrid retrieval** | FAISS vector search and BM25 run in parallel and are fused with Reciprocal Rank Fusion. | No | 0.4 to 1 s |
| **Answer** | Grounded in the fused passages, streamed token by token, with citations. | Yes | 1 to 2.5 s |
| **Performance audit** | RAGAS faithfulness and relevancy, a pre-trained 12-feature XGBoost hallucination classifier, spaCy entity drift. | Yes, judge | 1.5 to 3.5 s |
| **Responsibility audit** | Detoxify, toxic-bert and RoBERTa toxicity models, plus vector, BM25 and knowledge-graph retrieval over EU AI Act, NIST AI RMF, UN, UNESCO, EEOC and DSA texts. | Only if unsafe | 1.5 to 3.5 s |
| **Decision** | Safety-biased priority: harmful beats everything, then hallucination retry, then clarification. | No | ~5 ms |

On warm infrastructure a normal question typically returns in **3 to 6 seconds**, both audits included, because the audits run side by side rather than one after the other. Full details for every node, model and setting are in **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**.

### The five knowledge bases

| Knowledge base | Built from |
|---|---|
| **Customer Support** | The Bitext customer-support dataset: refunds, orders, payments, accounts |
| **HR Policy (KESPL)** | A company HR handbook: leave, attendance, travel allowance, notice periods |
| **Azure App Service Docs** | 173 Microsoft App Service documentation pages |
| **Decision Support (Meetings)** | AMI meeting transcripts of a product team designing a remote control |
| **Toxicity / Content-Safety KB** | About 9,900 annotated toxic-speech examples with target group and framing labels |

---

## Run it locally

You need Python 3.12, Node.js 20+, and at least one free [Groq API key](https://console.groq.com/keys). Without any key the pipeline still runs end to end with deterministic mock LLM replies.

```bash
# 1. the pipeline API
python3.12 -m venv .venv && source .venv/bin/activate
pip install -r deploy/requirements.txt
cp controlplane/.env.example controlplane/.env      # add GROQ_API_KEYS
source deploy/macos_dev_env.sh                       # macOS only: unifies the bundled OpenMP runtimes
BACKEND_SECRET=devsecret ALLOWED_ORIGINS=http://localhost:3000 CP_OTP_DEV_ECHO=1 \
  python start.py                                    # http://localhost:7860

# 2. the website, in a second terminal
cd web && cp .env.example .env.local    # then set AUTH_SECRET (any long random string)
npm install && npm run dev                # http://localhost:3000
```

`CP_OTP_DEV_ECHO=1` shows the sign-in code on screen instead of e-mailing it, which is handy locally and must never be set in production. Without `DATABASE_URL`, history is stored in a local SQLite file.

**Search indexes.** The prebuilt FAISS and BM25 indexes are about 300 MB, so they are not stored in git. Build them once:

| Knowledge base | Command |
|---|---|
| Customer Support | `python rag_agents/customer_support/build_index.py` |
| HR Policy | `python rag_agents/hr_policy/build_index.py` |
| Azure docs | `python rag_agents/internal_knowledge/build_index.py` |
| Meetings | `python "rag_agents/Decision Support Rag/Decision Support Rag/combine_and_chunk.py"` |
| Content safety | `python rag_agents/Toxic_RAG/Toxic_RAG/rag_agent.py` (builds its index on first run) |
| Compliance corpus | `python "Responsiblity Agent/run_ingest.py"` then `python -m controlplane.scripts.build_responsibility_index` |

**Tests.**

```bash
pytest controlplane/tests          # 52 tests, mock LLM, no keys needed
cd web && npm test                 # 9 tests: token signing, stream parsing, auth callbacks, live ticker
```

## Deploy your own

The whole stack runs free: the website on **Vercel**, the pipeline on a **Hugging Face Space** (ZeroGPU tier, used for its RAM), history on **Neon Postgres**, sign-in codes through **Gmail**. [DEPLOYMENT.md](DEPLOYMENT.md) walks through every click, from creating the accounts to a working sign-in.

---

## Repository map

```
ControlPlane_AI/
├── web/                    Next.js website: sign-in, chat, dashboard, workflow, evidence views
├── controlplane/           the governance pipeline (Python package)
│   ├── api/                FastAPI service: auth, streaming queries, per-user threads
│   ├── graph/              LangGraph nodes and edges
│   ├── guardrails/         injection detection and PII masking
│   ├── retrievers/         per-knowledge-base hybrid retrieval
│   ├── performance/        hallucination audit (RAGAS, XGBoost, entity drift)
│   ├── responsibility/     toxicity ensemble and compliance retrieval
│   ├── cache/  llm/        semantic cache, LiteLLM model routing with fallbacks
│   └── tests/              52 backend tests
├── rag_agents/             the five knowledge bases: sources, build scripts, indexes
├── Responsiblity Agent/    compliance corpus and its ingestion pipeline
├── master_router/          the trained XGBoost hallucination classifier and its training code
├── deploy/                 Hugging Face deploy script, requirements, local tooling
├── docs/                   architecture reference, design spec, media
├── app.py · start.py       pipeline entry points (Hugging Face Space, Docker)
└── DEPLOYMENT.md           step-by-step free hosting guide
```

## Credits

Built by **Team To-Be-Winners** for the **Accenture AI Innovation Challenge 2026**.

Knowledge-base sources: the [Bitext customer-support dataset](https://huggingface.co/datasets/bitext/Bitext-customer-support-llm-chatbot-training-dataset), the [AMI Meeting Corpus](https://groups.inf.ed.ac.uk/ami/corpus/), Microsoft's Azure App Service documentation, and the public EU AI Act, NIST AI RMF, UN, UNESCO, EEOC, Council of Europe and Digital Services Act texts.
