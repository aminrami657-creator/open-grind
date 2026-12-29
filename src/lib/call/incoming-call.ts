import z from "zod";

import { notificationEventSchema } from "#lib/ws.svelte.ts";

export const INCOMING_CALL_EVENT = "videocall.v1.incoming_call";

export const incomingCallEventSchema = notificationEventSchema.safeExtend({
	payload: z.object({
		senderId: z.coerce.number().int().positive(),
		channelId: z.string().min(1),
	}),
});

export type IncomingCall = z.infer<typeof incomingCallEventSchema>["payload"];
