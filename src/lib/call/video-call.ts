import { readAgoraToken } from "./agora-token.ts";
import type { CallMedia, CallMediaFactory } from "./agora-media.ts";
import type { CallSession, VideoCallApi } from "./video-call-api.ts";

export type CallStatus =
	| "calling"
	| "ringing"
	| "talking"
	| "ended"
	| "noAnswer"
	| "offline"
	| "outOfTime"
	| "failed";

const RING_TIMEOUT_MS = 45_000;

export type OutgoingCall = {
	hangUp(): void;
	setMicrophone(enabled: boolean): void;
	setCamera(enabled: boolean): void;
	switchCamera(facingMode: "user" | "environment"): void;
	setSpeaker(enabled: boolean): void;
};

type CallOptions = {
	ourProfileId: number;
	api: VideoCallApi;
	createMedia: CallMediaFactory;
	views: { local: HTMLElement; remote: HTMLElement };
	onStatus: (status: CallStatus) => void;
	onStep?: (step: string) => void;
	onRemoteVideo?: (on: boolean) => void;
};

export function startOutgoingCall({
	targetProfileId,
	...options
}: CallOptions & { targetProfileId: number }): OutgoingCall {
	return runCall({
		...options,
		open: () => options.api.create(targetProfileId),
	});
}

export function startIncomingCall({
	channelId,
	...options
}: CallOptions & { channelId: string }): OutgoingCall {
	return runCall({
		...options,
		channelId,
		open: () => options.api.join(channelId),
	});
}

function runCall({
	channelId,
	open,
	ourProfileId,
	api,
	createMedia,
	views,
	onStatus,
	onStep,
	onRemoteVideo,
}: CallOptions & {
	/** Known before joining for an incoming call: hanging up declines it. */
	channelId?: string;
	open: () => Promise<CallSession>;
}): OutgoingCall {
	let over = false;
	let channel = channelId;
	let ringTimer: ReturnType<typeof setTimeout> | undefined;
	let limitTimer: ReturnType<typeof setTimeout> | undefined;
	let maxSeconds: number | null | undefined;
	let media: CallMedia | undefined;

	const leave = (channelId: string) => {
		api.leave(channelId).catch((error: unknown) => console.error(error));
	};

	const finish = (status: CallStatus) => {
		if (over) return;
		over = true;
		clearTimeout(ringTimer);
		clearTimeout(limitTimer);
		if (channel !== undefined) leave(channel);
		void media?.close();
		onStatus(status);
	};

	const run = async () => {
		onStatus("calling");
		media = createMedia(views, {
			remoteJoined() {
				if (over) return;
				clearTimeout(ringTimer);
				clearTimeout(limitTimer);
				if (maxSeconds && maxSeconds > 0) {
					limitTimer = setTimeout(() => finish("outOfTime"), maxSeconds * 1000);
				}
				onStatus("talking");
			},
			remoteLeft: () => finish("ended"),
			tokenExpiring() {
				api.renew().then(
					(fresh) => (over ? undefined : media?.renewToken(fresh.token)),
					(error: unknown) => console.error(error),
				);
			},
			failed: () => finish("failed"),
			step: (name) => onStep?.(name),
			remoteVideo: (on) => onRemoteVideo?.(on),
		});
		// Camera and microphone first: a refusal must not ring the other person.
		await media.prepare();
		if (over) return;
		onStep?.("3 grindr server");
		const session = await open();
		// Hung up while Grindr was answering: the channel still has to be left.
		if (over) {
			if (session.channelId && session.channelId !== channel)
				leave(session.channelId);
			return;
		}
		channel = session.channelId || channel;
		if (channel === undefined) return finish("failed");
		maxSeconds = session.maxSeconds;
		const token = await readAgoraToken(session.token);
		if (over) return;
		if (token === null) return finish("failed");

		ringTimer = setTimeout(() => finish("noAnswer"), RING_TIMEOUT_MS);
		onStatus("ringing");
		const uids = [token.uid, ourProfileId].filter((uid) => uid !== null);
		await media?.join({
			appId: token.appId,
			channel,
			token: session.token,
			uids: [...new Set(uids)],
		});
	};

	run().catch((error: unknown) => {
		console.error("[video-call]", error);
		const { name, message } = error as { name?: string; message?: string };
		// Test build: which request Grindr refused, and what it answered.
		const { request, response } = error as {
			request?: { method: string; path: string };
			response?: { status: number; body: string } | null;
		};
		onStep?.(
			(request
				? `error ${response?.status}: ${request.method} ${request.path} ${response?.body ?? ""}`
				: `error: ${name}: ${message}`
			).slice(0, 300),
		);
		// Grindr answers 400 when the person can't be called: offline.
		const status = response?.status;
		finish(status === 400 && channel === undefined ? "offline" : "failed");
	});

	return {
		hangUp: () => finish("ended"),
		setMicrophone: (enabled) => void media?.setMicrophone(enabled),
		setCamera: (enabled) => void media?.setCamera(enabled),
		setSpeaker: (enabled) => media?.setSpeaker(enabled),
		switchCamera: (facingMode) =>
			void media
				?.switchCamera(facingMode)
				.catch((error: unknown) => console.error(error)),
	};
}
