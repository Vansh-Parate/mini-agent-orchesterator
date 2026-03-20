export type ToolName = "cancel_order" | "send_email";

export interface Task {
  tool: ToolName;
  params: Record<string, string>;
}

export interface ToolResult {
  success: boolean;
  message?: string;
  error?: string;
}

export interface OrchestratorResult {
  status: "success" | "failed" | "error";
  results?: { tool: string; result: ToolResult }[];
  step?: string;
  detail?: string;
}

export interface ProcessRequest {
    message: string;
  }