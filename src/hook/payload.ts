import { z } from "zod";

export const HookEventName = z.enum(["Stop", "PostToolUse"]);
export type HookEventName = z.infer<typeof HookEventName>;

export const HookPayload = z
  .object({
    session_id: z.string().min(1),
    transcript_path: z.string().min(1),
    hook_event_name: HookEventName,
  })
  .passthrough();

export type HookPayload = z.infer<typeof HookPayload>;

export const StopHookPayload = HookPayload;
export type StopHookPayload = HookPayload;
