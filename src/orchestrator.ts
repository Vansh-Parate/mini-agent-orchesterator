import { cancel_order, send_email } from "./tools";
import { OrchestratorResult, Task, ToolName, ToolResult } from "./types";

// Maps tool names to their actual async functions
const TOOL_MAP: Record<ToolName, (...args: string[]) => Promise<ToolResult>> = {
    cancel_order: (order_id) => cancel_order(order_id),
    send_email: (email,message) => send_email(email,message),
}

export async function execute(tasks: Task[]): Promise<OrchestratorResult> {
    const results: { tool:string; result:ToolResult}[]=[];

    for(const task of tasks){
        const {tool,params} = task;
        const fn = TOOL_MAP[tool];

        // Guard: unknown tool name
        if(!fn){
            return { status: "error", detail: `Unknown tool: "${tool}"` };
        }

        console.log(`[orchestrator] Running ${tool} with`, params);

        // Call the tool by spreading param values in order
        const result = await fn(...Object.values(params));

        // THE GUARDRAIL: if cancel_order fails, halt and do not send email
        if (tool === "cancel_order" && !result.success) {
            return {
            status: "failed",
            step: tool,
            detail: result.error,
            results,
            };
        }
  
        results.push({ tool, result });
    }
    return { status: "success", results };
}
export { Task };

