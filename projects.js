// Single source of truth for the portfolio. Edit this file to update the site.
// Loaded as a classic script (not fetch/ES module) so index.html also works when opened via file://.

window.PROFILE = {
  name: "Toby Bryan",
  tagline: "I design and ship applied AI systems — retrieval, agents, and LLM gateways — end to end.",
  github: "https://github.com/tcbryan17",
  linkedin: "https://www.linkedin.com/in/toby-bryan/",
  email: "tobycbryan@gmail.com",
  repo: "https://github.com/tcbryan17/tcbryan17.github.io",
};

// status: "live" | "in-progress" | "planned"
window.PROJECTS = [
  {
    id: "rag",
    number: "01",
    title: "Multimodal Document Q&A",
    subtitle: "RAG over SEC 10-Ks and the FAA Pilot's Handbook, including answers that live in charts and tables",
    status: "in-progress",
    problem:
      "Long documents hide answers in tables, charts and diagrams that text-only search never sees. This assistant answers plain-English questions over SEC 10-K filings and the 500-page FAA Pilot's Handbook, reads the figure when that's where the answer is, and cites the exact printed page.",
    demonstrates: [
      "Parsing HTML filings and a figure-heavy PDF while keeping printed page labels",
      "A vision model describes ~500 figures so charts and tables become searchable",
      "Hybrid search (pgvector + Postgres full-text, fused with RRF) and a reranker",
      "Grounded answers with validated page citations; figure images go to the model",
      "Zero-data-retention model routing and hard spending caps",
      "Eval harness: 105 reviewed dev questions (reviewed by Claude for this demo; ADR 0020), held-out split, LLM judge to be calibrated against human grades (results coming)",
    ],
    stack: ["Python", "FastAPI", "Postgres + pgvector", "PyMuPDF", "OpenRouter (zero retention)", "Claude Haiku 5.5", "Qwen3 embeddings + reranker"],
    pipeline: ["10-K HTML + FAA PDF", "Parse + describe figures", "Chunk + embed", "Hybrid search + rerank", "Answer + page citations"],
    links: { demo: "", api: "", code: "https://github.com/tcbryan17/multimodal-doc-rag", graph: "assets/code-graph/multimodal-doc-rag.html", writeup: "" },
    replay: {
      label: "Sample Q&A (recorded run)",
      // From multimodal-doc-rag: scripts/save_replay.py, then scripts/export_site_replay.py.
      // Timings are the real pipeline's; the answer was read from the table images shown.
      events: [
        { t: 0, who: "user", text: "What is the standard temperature at 5,000 feet?" },
        { t: 1300, who: "retriever", text: "Hybrid search (vector + keyword, fused with RRF): 30 candidates" },
        { t: 2381, who: "reranker", text: "Cross-encoder rerank: kept 5 of 30" },
        { t: 2386, who: "figures", text: "Figure images sent to the model: 2 images" },
        { t: 5506, who: "assistant", text: "The standard temperature at 5,000 feet is 5.1 °C (41.2 °F) [1][2]." },
        { t: 5856, who: "source", text: "[1] FAA-H-8083-25C, Ch. 4: Principles of Flight, p. 4-3", image: "assets/replays/rag-1.png" },
        { t: 6206, who: "source", text: "[2] FAA-H-8083-25C, Ch. 11: Aircraft Performance, p. 11-3", image: "assets/replays/rag-2.png" },
      ],
    },
    // Live Q&A. Empty links.api = the card shows an honest "opens later" note and no input.
    // Set links.api to the deployed API base URL (https, no trailing slash) to switch the ask UI on.
    ask: {
      examples: [
        { q: "What is the standard temperature at 5,000 feet?", corpus: "faa" },
        { q: "How does a stall differ from a spin?", corpus: "faa" },
        { q: "What risk factors does the company describe in its 10-K?", corpus: "10k" },
      ],
    },
    disclaimer: "Answers are AI-generated. Public documents only. Not financial, legal, or flight-training advice.",
  },
  {
    id: "agents",
    number: "02",
    title: "Agent Orchestration Console",
    subtitle: "A supervisor coordinating specialist agents, fully observable",
    status: "in-progress",
    problem:
      "Multi-step business tasks (research → analyze → draft → review) don't fit one prompt. A supervisor agent breaks the job down, delegates to specialists, and every step is visible: tool calls, tokens, cost, and timing.",
    demonstrates: [
      "Supervisor / worker agent pattern",
      "Tool use and structured handoffs",
      "Live event streaming (SSE) to a timeline UI",
      "Per-agent tracing: tokens, latency, cost",
    ],
    stack: ["Python", "OpenRouter", "FastAPI + SSE", "Postgres"],
    pipeline: ["Task", "Supervisor", "Researcher · Analyst · Writer", "Reviewer", "Result + trace"],
    links: { demo: "", api: "", code: "https://github.com/tcbryan17/agent-orchestration", graph: "assets/code-graph/viewer.html?project=agent-orchestration", writeup: "" },
    replay: {
      label: "Recorded SEC filing comparison",
      filings: [
        { cik: "1883685", form: "10-K", filed: "2026-02-13", accn: "0001883685-26-000013" },
        { cik: "1635327", form: "10-K", filed: "2026-02-26", accn: "0001635327-26-000005" },
      ],
      events: [
        { t: 0, who: "user", text: "Started the public preset run" },
        { t: 4451, who: "system", text: "Delegated to researcher" },
        { t: 15756, who: "system", text: "Delegated to analyst" },
        { t: 33445, who: "system", text: "Delegated to writer" },
        { t: 45364, who: "system", text: "Reviewed the draft" },
        { t: 55947, who: "system", text: "Reviewed the draft" },
        { t: 55947, who: "system", text: "Approval step" },
        { t: 55947, who: "system", text: "**Flutter Entertainment reported higher fiscal 2025 revenue than DraftKings, but the two figures use different tax bases, so the gap is a raw reported difference rather than a like-for-like comparison.**\n\n**Comparison**\n\n| Company | Period end | Revenue (USD) | Currency | XBRL tag | SEC form | Filing date |\n|---|---|---|---|---|---|---|\n| DraftKings Inc. | 2025-12-31 | 6,054,525,000 | USD | us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax | 10-K | 2026-02-13 |\n| Flutter Entertainment plc | 2025-12-31 | 16,383,000,000 | USD | us-gaap:RevenueFromContractWithCustomerIncludingAssessedTax | 10-K | 2026-02-26 |\n\nSource for both rows: edgar_company_facts, metric \"revenue,\" FY2025. Values are as returned by the data tool in whole US dollars.\n\n**The calculation**\n\nBoth companies have a fiscal period end of 2025-12-31 and report in US dollars, so the periods and currency match. Flutter's FY2025 revenue of 16,383,000,000 USD (10-K filed 2026-02-26) minus DraftKings' FY2025 revenue of 6,054,525,000 USD (10-K filed 2026-02-13) gives a difference of 10,328,475,000 USD. That difference is 170.6% of DraftKings' revenue.\n\n**Limits of this data**\n\n- The two revenue lines use different XBRL tags. DraftKings' tag (RevenueFromContractWithCustomerExcludingAssessedTax) excludes assessed taxes, while Flutter's tag (RevenueFromContractWithCustomerIncludingAssessedTax) includes them. No tax-basis adjustment has been made, so the 10,328,475,000 USD difference is a raw reported difference. This briefing does not estimate how large any tax effect is.\n- The filings' own wording on excise and gaming taxes was not available to this review, so the tax treatment rests on the tag names alone.\n- The data tool returns whole dollars. The filings' own presentation (for example, thousands or millions) could not be confirmed.\n- This covers one fiscal year. It says nothing about future results, and it does not measure operating scale, profitability, or market position. · 15 model calls · 66.3k tokens · $0.0113 · 56s", summary: "Read the approved report" },
      ],
    },
  },
  {
    id: "gateway",
    number: "03",
    title: "LLM Gateway",
    subtitle: "One governed API in front of every model call: limits, redaction, injection guards and an audit trail",
    status: "in-progress",
    problem:
      "Every app that calls a model ends up rebuilding keys, limits, redaction and logs. This project is one HTTP API that sits in front of the other two projects. It checks who is asking, keeps within a budget, hides personal data, checks for prompt injection, picks a provider with fallback, and records what happened.",
    demonstrates: [
      "Routing with provider fallback",
      "Budget reserved before a call and settled after, with real cost and latency accounting",
      "PII redaction and prompt-injection guards on input, retrieved text, tool results and output",
      "Audit trail and eval gates, mapped to NIST AI RMF, the EU AI Act, ISO 42001 and GDPR (a mapping, not a compliance claim)",
    ],
    stack: ["Python 3.12", "FastAPI", "httpx2", "Pydantic", "pytest"],
    pipeline: ["App request", "Auth + budget", "Redact PII", "Injection check", "Route + fallback", "Output guard", "Cost + audit"],
    links: { demo: "", code: "", writeup: "" }, // repo private for now: https://github.com/tcbryan17/llm-gateway
    benchmarks: {
      note: "Phase 0: scaffold and stubs. Each concept is written by hand next. Nothing is measured yet.",
      columns: ["Concept (written by hand)", "Status"],
      rows: [
        ["K1 Routing and fallback", "Stub"],
        ["K2 Spend limits", "Stub"],
        ["K3 Cost and latency", "Stub"],
        ["K4 PII redaction", "Stub"],
        ["K5 Injection guards", "Stub"],
        ["K6 Audit log", "Stub"],
        ["K7 Eval gates", "Stub"],
        ["K8 MCP tools (stretch)", "Stub"],
      ],
    },
  },
];
