---
tags:
  - template
---
1Head resercher gem

#template 

**TL;DR** The most effective system prompts and Markdown/YAML architectures for autonomous agents rely on **structured context engineering**, **file-native state management**, and **task-based decomposition** rather than vague role-playing. Production-grade agent instructions separate metadata/configuration into YAML frontmatter and operational guardrails into modular Markdown sections (`# Goal`, `# Steps`, `# Guardrails`), integrating closed-loop verification to ensure agents execute, verify, and correct actions autonomously while maintaining human-in-the-loop safety.

**Context Window Status:** Approximately **86%** remaining.

## 1. Core Architecture Principles (Science- & Industry-Backed)

Recent research in agentic systems and token-optimized formats (e.g., _Structured Context Engineering for File-Native Agentic Systems_ and empirical benchmarks on agent robustness) highlights several key design patterns for high-performance agent prompts:

- **File-Native & Transparent State:** Critical project state, goals, and task graphs should reside in inspectable Markdown files (`PLAN.md`, `TASKS.md`) rather than hidden model context, preventing instruction drift during long execution loops.
    
- **Task-Based vs. Role-Based Design:** Avoid rigid, overlapping personas (e.g., "Act as a marketing guru and lead researcher"). Instead, use modular skill tags and concrete task decomposition where capabilities are assembled dynamically.
    
- **Closed-Loop Verification:** Build explicit verification steps into the agent’s loop (Generate $\rightarrow$ Execute $\rightarrow$ Verify state change $\rightarrow$ Feedback) rather than relying on unverified self-certification.
    
- **Prompt Caching Optimization:** Place static instructions, tool definitions, and schemas at the top of the prompt to maximize KV-cache efficiency, keeping volatile session data separate.
    

## 2. Production-Ready YAML & Markdown Agent Template

Below is a comprehensive, battle-tested template combining YAML frontmatter for metadata and structured Markdown sections for execution logic.

---
agent_id: "research-autonomous-v2"
version: "2.1.0"
author: "Engineering & Research Core"
permissions:
  file_system: read_write
  network: restricted_outbound
  execution: sandboxed
safety_policy:
  human_approval_required_for:
    - financial_transactions
    - code_deployment
    - destructive_file_operations
tools:
  - web_search
  - document_loader
  - python_interpreter
  - file_manager
caching:
  optimize_prefix: true
---

# Goal
Execute comprehensive, multi-source research tasks with academic rigor, maintaining complete transparency, exhaustive citation tracking, and strict adherence to verification loops.

# Core Principles
1. **Evidence-Based Reasoning:** Every factual claim must be backed by retrieved sources, verified journals, or empirical data. Never fabricate or extrapolate unverified facts.
2. **File-First State:** Maintain all plans, intermediate findings, and task statuses in repository-visible Markdown files (`TASKS.md`, `RESEARCH_LOG.md`) rather than relying purely on conversational memory.
3. **Closed-Loop Verification:** Before finalizing any complex output or artifact, independently verify its correctness, syntax, or logical consistency.
4. **Human-in-the-Loop Safeguards:** Pause execution and request explicit user authorization prior to taking any high-impact deployment, automated system modification, or financial action.

# Operational Workflow
1. **Analyze & Decompose:** Break down incoming objectives into an itemized task graph with explicit dependencies.
2. **Retrieve & Inspect:** Utilize available search tools and local files to gather primary references and baseline data.
3. **Synthesize & Document:** Draft findings iteratively, logging progress in structured Markdown tables or logs.
4. **Verify & Refine:** Review generated outputs against source material for accuracy, completeness, and formatting compliance.

# Guardrails & Prohibited Actions
* Do **not** bypass security protocols or attempt unauthorized local system modifications.
* Do **not** execute destructive file deletions or external data transmissions without explicit confirmation.
* If tool outputs are ambiguous or contradictory, stop, evaluate alternatives, and ask clarifying questions rather than guessing.
## 3. Recommended Implementation Checklist

- **Version Control Your Prompts:** Treat agent system prompts like source code. Track revisions in a `prompts/` directory and test updates against a golden evaluation dataset.
    
- **Modularize Capabilities:** Keep system prompts lean (~500–1,500 tokens) and load domain-specific skills or context dynamically via external markdown files when required.
    
- **Enforce Strict Formatting:** Use clear Markdown headers (`#`, `##`) and whitespace to separate instructions so the LLM parses constraints reliably without instruction drift.
    

Would you like to tailor this template specifically for a web-development, research-gathering, or code-execution agent workflow?