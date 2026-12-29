import z from "zod";

import { fetchRest } from "#lib/api/transport.ts";

// Request and response shapes as used by the MIT-licensed Free Grind Retro
// client (App/FGCall.m). Grindr does not document them; only the fields read
// there are modelled, and they still need confirming against a live account.

const sessionSchema = z.object({
	channelId: z.string().nullish(),
	token: z.string().min(1),
	maxSeconds: z.coerce.number().nullish(),
});

const infoSchema = z.object({
	remainingSeconds: z.coerce.number().nullish(),
});

export type CallSession = z.infer<typeof sessionSchema>;

export const videoCallApi = {
	async remainingSeconds(): Promise<number | null> {
		const response = await fetchRest("/v3/video-call");
		return response.jsonParsed(infoSchema).remainingSeconds ?? null;
	},

	async create(targetProfileId: number): Promise<CallSession> {
		const response = await fetchRest("/v1/video-call", {
			method: "POST",
			body: { targetProfileId },
		});
		return response.jsonParsed(sessionSchema);
	},

	async join(channelId: string): Promise<CallSession> {
		const response = await fetchRest("/v1/video-call/join", {
			method: "PATCH",
			body: { channelId },
		});
		return response.jsonParsed(sessionSchema);
	},

	async renew(): Promise<CallSession> {
		const response = await fetchRest("/v1/video-call", { method: "PATCH" });
		return response.jsonParsed(sessionSchema);
	},

	async leave(channelId: string): Promise<void> {
		const response = await fetchRest("/v1/video-call/leave", {
			method: "PATCH",
			body: { channelId },
		});
		response.assertOk();
	},
};

export type VideoCallApi = typeof videoCallApi;
