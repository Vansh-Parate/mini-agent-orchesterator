# Mini Agent Orchestrator

> **Stack:** TypeScript · Express · OpenRouter (Llama 3.3 70B) · Node.js async/await

A lightweight, event-driven order processing agent that exposes a single REST endpoint. A natural language request is parsed by an LLM into a structured task list, which is then executed sequentially by an async orchestrator with built-in guardrail logic.

**Example input:**
```
"Cancel my order #9921 and email me the confirmation at user@example.com"
```

---

## Table of Contents

- [How It Works](#how-it-works)
- [Project Structure](#project-structure)
- [State Management](#state-management)
- [Async Task Execution](#async-task-execution)
- [Guardrails & Error Handling](#guardrails--error-handling)
- [Handling LLM Unreliability](#handling-llm-unreliability)
- [Architectural Decisions Summary](#architectural-decisions-summary)
- [Running the Project](#running-the-project)

---

## How It Works

Every request passes through four layers in sequence:

| Step | Layer | Responsibility |
|------|-------|---------------|
| 1 | **HTTP Endpoint** `index.ts` | Express receives `POST /process` with `{ message: string }`, validates input, delegates to Planner |
| 2 | **Planner** `planner.ts` | Sends raw message to LLM via OpenRouter, parses JSON response into typed `Task[]` array |
| 3 | **Orchestrator** `orchestrator.ts` | Iterates over tasks, calls each tool function, applies guardrail logic after `cancel_order` |
| 4 | **Tools** `tools.ts` | `cancel_order()` and `send_email()` — async mock functions with simulated delay and 20% failure rate |

---

## Project Structure

```
mini-agent/
├── src/
│   ├── index.ts          # Express server — single POST /process endpoint
│   ├── planner.ts        # LLM call → Task[] with fallback chain
│   ├── orchestrator.ts   # Sequential executor with guardrail logic
│   └── tools.ts          # cancel_order() and send_email() mock tools
├── .env                  # OPENROUTER_API_KEY, PORT
├── package.json
├── tsconfig.json
└── README.md
```

---

## State Management

### Stateless by design

Each HTTP request is fully self-contained. There is no shared mutable state, no database, and no session store. The orchestrator accumulates results in a local `results[]` array that lives only for the duration of that request and is returned in the response body.

```typescript
const results: { tool: string; result: ToolResult }[] = [];

for (const task of tasks) {
  const result = await fn(...Object.values(task.params));
  // guardrail check here
  results.push({ tool, result });   // appended only on success
}

return { status: "success", results };
```

> **Why:** For a single-agent demo, per-request in-memory state is the right tradeoff. It eliminates infrastructure dependencies, makes the code trivially testable, and avoids concurrency bugs entirely. A production system would persist tasks to a database (e.g. Postgres) to support retries and audit logging.

---

## Async Task Execution

### Sequential async/await

Tasks execute one after the other using `async/await` inside a `for...of` loop. This is intentional — the workflow has a strict dependency: `send_email` must not run if `cancel_order` fails. Parallel execution (`Promise.all`) would remove the ability to short-circuit.

```typescript
for (const task of tasks) {
  const { tool, params } = task;
  const fn = TOOL_MAP[tool];

  const result = await fn(...Object.values(params));

  // guardrail: stop here if cancel_order failed
  if (tool === "cancel_order" && !result.success) {
    return { status: "failed", step: tool, detail: result.error, results };
  }

  results.push({ tool, result });
}
```

### Non-blocking tools

Tools are still non-blocking. The 1-second `send_email` delay and the 0.5-second `cancel_order` delay use `setTimeout` inside Promises, so the Node.js event loop remains free to handle other incoming requests concurrently.

```typescript
async function send_email(email: string, message: string): Promise<ToolResult> {
  await new Promise(res => setTimeout(res, 1000));   // non-blocking 1s delay
  return { success: true, message: `Email sent to ${email}` };
}
```

### Express async handler

The Express route handler is declared `async` and all `await` calls are wrapped in `try/catch`. Unhandled promise rejections are caught and returned as structured 500 responses — the server never crashes on a bad LLM response.

---

## Guardrails & Error Handling

### The cancel_order guardrail

This is the most critical logic in the orchestrator. After `cancel_order` resolves, its result is inspected before proceeding:

```typescript
if (tool === "cancel_order" && !result.success) {
  return {
    status: "failed",
    step: tool,
    detail: result.error,
    results,    // contains whatever succeeded before this point
  };
}
```

If `cancel_order` returns `success: false` (20% of the time), the function returns immediately. `send_email` is **never called**. The user receives a clear failure payload with the exact error message.

### Unknown tool guard

If the LLM hallucinates a tool name that doesn't exist in `TOOL_MAP`, the orchestrator returns an error immediately rather than throwing a runtime exception:

```typescript
const fn = TOOL_MAP[tool];
if (!fn) return { status: "error", detail: `Unknown tool: "${tool}"` };
```

---

## Handling LLM Unreliability

Free-tier LLM endpoints are inherently unreliable — rate limits, cold starts, and model deprecations are common. Three layers of defence are in place:

### 1. Strict system prompt

The prompt instructs the LLM to return **only raw JSON** with no markdown, no preamble. The schema and both tool signatures are explicitly defined in the prompt, leaving no room for ambiguity.

### 2. Markdown fence stripping

Free models sometimes wrap output in ` ```json ... ``` `. The planner strips these before parsing:

```typescript
const cleaned = raw.replace(/```json\n?|```/g, "").trim();
const parsed = JSON.parse(cleaned);
```


> **Why:** A fallback chain costs nothing and makes the agent resilient without any external retry library. `openrouter/free` as the last entry ensures there is always a working model available.

---

## Architectural Decisions Summary

| Concern | Decision | Why |
|---------|----------|-----|
| State | In-memory per request | No infra needed; fully testable; zero concurrency bugs for demo scope |
| Async model | Sequential `async/await` | Enables guardrail — cancel must succeed before email fires |
| LLM parsing | JSON system prompt + fence strip | Forces structured output; handles markdown-wrapping models |
| Resilience | Model fallback chain | Survives 429s, 404s, deprecated model IDs automatically |
| Error shape | Typed `OrchestratorResult` | All outcomes — success, failed, error — return the same schema |
| Framework | Express (no LangChain) | Minimal footprint; all agent logic is hand-written and transparent |

---

## Running the Project

### Install and start

```bash
npm install
cp .env.example .env    # add your OPENROUTER_API_KEY
npm run dev             # ts-node-dev with hot reload
```

### Environment variables

```env
OPENROUTER_API_KEY=sk-or-v1-xxxxxxxxxxxxxxxx
PORT=3000
```

### Test with curl

```bash
curl -X POST http://localhost:3000/process \
  -H "Content-Type: application/json" \
  -d '{"message": "Cancel my order #9921 and email me at user@example.com"}'
```

### Expected responses

**Success (80% of runs):**
```json
{
  "status": "success",
  "results": [
    { "tool": "cancel_order", "result": { "success": true, "message": "Order 9921 cancelled." }},
    { "tool": "send_email",   "result": { "success": true, "message": "Email sent to user@example.com." }}
  ]
}
```

**Failure (20% of runs — guardrail fires, email never sent):**
```json
{
  "status": "failed",
  "step": "cancel_order",
  "detail": "Order 9921 could not be cancelled. It may already be shipped.",
  "results": []
}
```