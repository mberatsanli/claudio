import { z } from "zod";

export const StopHookPayload = z
  .object({
    session_id: z.string().min(1),
    transcript_path: z.string().min(1),
    hook_event_name: z.literal("Stop"),
    stop_hook_active: z.boolean(),
  })
  .passthrough();

export type StopHookPayload = z.infer<typeof StopHookPayload>;
