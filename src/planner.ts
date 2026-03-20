import { OpenAI } from "openai";
import { Task } from "./orchestrator"

const client = new OpenAI({
    apiKey: process.env.OPENROUTER_API_KEY,
    baseURL: "https://openrouter.ai/api/v1",
    defaultHeaders: {
        "HTTP-Referer": "http://localhost:3000",
        "X-Title": "Mini Agent Orchestrator",
    }
});

const SYSTEM_PROMPT = `
You are a task planner for an order management system.
Given a user's natural language request, return ONLY a valid JSON object with a "tasks" array.

Each task must have:
- "tool": one of "cancel_order" or "send_email"
- "params": an object with the required parameters

Tool signatures:
- cancel_order: { "order_id": string }
- send_email:   { "email": string, "message": string }

Rules:
- If the request asks to cancel and notify, produce both tasks in order.
- The send_email message should summarise what happened.
- Return ONLY raw JSON. No markdown, no explanation.

Example output:
{
  "tasks": [
    { "tool": "cancel_order", "params": { "order_id": "9921" } },
    { "tool": "send_email",   "params": { "email": "user@example.com", "message": "Your order #9921 has been cancelled." } }
  ]
}
`;

export async function plan(userRequest: string): Promise<Task[]>{
    const response = await client.chat.completions.create({
        model: "openai/gpt-oss-120b:free",
        messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user",   content: userRequest },
        ],
    })
    
    const raw = response.choices[0].message.content;
    if(!raw) throw new Error("LLM returned empty response");

    // Strip markdown fences if the model wraps output in ```json
    const cleaned = raw.replace(/```json\n|```/g,"").trim();

    const parsed = JSON.parse(cleaned);
    const tasks: Task[] = Array.isArray(parsed) ? parsed:parsed.tasks;

    if(!Array.isArray(tasks)){
        throw new Error(`Unexpected LLM output: ${raw}`)
    }

    return tasks;
}