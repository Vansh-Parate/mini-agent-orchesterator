import { ToolResult } from "./types";

export async function cancel_order(order_id: string): Promise<ToolResult> {
  // Simulate async DB call
  await new Promise((res) => setTimeout(res, 500));

  // 20% random failure rate
  if (Math.random() < 0.2) {
    return {
      success: false,
      error: `Order ${order_id} could not be cancelled. It may already be shipped.`,
    };
  }

  return {
    success: true,
    message: `Order ${order_id} was successfully cancelled.`,
  };
}

export async function send_email(
  email: string,
  message: string
): Promise<ToolResult> {
  // Simulate 1-second email delivery delay
  await new Promise((res) => setTimeout(res, 1000));

  console.log(`[send_email] To: ${email} | Message: ${message}`);

  return {
    success: true,
    message: `Email successfully sent to ${email}.`,
  };
}


