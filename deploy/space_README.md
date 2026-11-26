---
title: ControlPlane.ai API
emoji: 🛡️
colorFrom: indigo
colorTo: purple
sdk: docker
app_port: 7860
pinned: false
short_description: Pipeline API behind the ControlPlane.ai site
---

# ControlPlane.ai — pipeline API

This Space runs the governance pipeline (guardrails, semantic cache, LLM routing
across 5 knowledge bases, hybrid retrieval, RAGAS / XGBoost / entity-drift and
responsibility / toxicity audits, self-reflection retry, human-in-the-loop) as a
private API. It has no user interface of its own.

The website that uses it is hosted on Vercel; sign in there. Requests to this API
need a token issued by that site.

`GET /api/health` is the only public endpoint.
