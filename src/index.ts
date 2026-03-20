import "dotenv/config";
import express, { Request, Response } from "express";
import { plan } from "./planner";
import { execute } from "./orchestrator";
import { ProcessRequest } from "./types";

const app = express();
app.use(express.json());

app.post("/process",async(req: Request, res: Response) => {
    const {message} = req.body as ProcessRequest;

    if (!message || typeof message !== "string") {
        return res.status(400).json({ error: "message field is required" });
    }

    try{
        console.log(`\n[agent] Received: "${message}"`);

        // Step 1: LLM parses the request into tasks
        const tasks = await plan(message);
        console.log(`[planner] Tasks:`, JSON.stringify(tasks, null, 2));

        // Step 2: Orchestrator executes tasks with guardrails
        const result = await execute(tasks);
        console.log(`[orchestrator] Result:`, JSON.stringify(result, null, 2));

        const httpStatus = result.status === "success" ? 200 : 422;
        return res.status(httpStatus).json(result);
    }catch(err){
        console.error("[error]", err);
        return res.status(500).json({
            status: "error",
            detail: err instanceof Error ? err.message : "Unexpected error",
        });
    }
})

const PORT = process.env.PORT ?? 3000;
app.listen(PORT, () => {
  console.log(`Mini Agent running on http://localhost:${PORT}`);
});
