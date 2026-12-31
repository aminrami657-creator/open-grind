import { deflateSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { readAgoraToken } from "./agora-token.ts";
import { incomingCallEventSchema } from "./incoming-call.ts";
import { startIncomingCall, startOutgoingCall } from "./video-call.ts";
import type { CallMedia, MediaEvents } from "./agora-media.ts";
import type { CallSession, VideoCallApi } from "./video-call-api.ts";

const APP_ID = "a".repeat(32);

function token007(uid: string) {
	const bytes: number[] = [];
	const u16 = (n: number) => bytes.push(n & 255, n >> 8);
	const text = (s: string) => {
		u16(s.length);
		bytes.push(...new TextEncoder().encode(s));
	};
	text("signature");
	text(APP_ID);
	bytes.push(...new Array<number>(12).fill(0));
	u16(1); // services
	u16(1); // RTC
	u16(1); // privileges
	bytes.push(1, 0, 0, 0, 0, 0);
	text("channel-1");
	text(uid);
	return "007" + deflateSync(new Uint8Array(bytes)).toString("base64");
}

describe("readAgoraToken", () => {
	it("reads the app and user number of a 007 token", async () => {
		expect(await readAgoraToken(token007("42"))).toEqual({
			appId: APP_ID,
			uid: 42,
		});
	});
	it("reads the app of a 006 token", async () => {
		expect(await readAgoraToken(`006${APP_ID}rest`)).toEqual({
			appId: APP_ID,
			uid: null,
		});
	});
	it("refuses anything else", async () => {
		expect(await readAgoraToken("007not-a-token")).toBeNull();
		expect(await readAgoraToken("xyz")).toBeNull();
	});
});

function setup(
	create: () => Promise<CallSession>,
	prepare: () => Promise<void> = async () => {},
) {
	const api = {
		remainingSeconds: vi.fn(async () => null),
		create: vi.fn(create),
		join: vi.fn(create),
		renew: vi.fn(),
		leave: vi.fn(async () => {}),
	} satisfies VideoCallApi;
	const media = {
		prepare: vi.fn(prepare),
		join: vi.fn<CallMedia["join"]>(async () => {}),
		renewToken: vi.fn(async () => {}),
		setMicrophone: vi.fn(async () => {}),
		setCamera: vi.fn(async () => {}),
		switchCamera: vi.fn(async () => {}),
		setSpeaker: vi.fn(),
		close: vi.fn(async () => {}),
	};
	const statuses: string[] = [];
	let events!: MediaEvents;
	const call = startOutgoingCall({
		targetProfileId: 7,
		ourProfileId: 42,
		api,
		createMedia: (_views, e) => {
			events = e;
			return media;
		},
		views: {
			local: document.createElement("div"),
			remote: document.createElement("div"),
		},
		onStatus: (s) => statuses.push(s),
	});
	return { api, media, statuses, call, events: () => events };
}

const session = async (): Promise<CallSession> => ({
	channelId: "channel-1",
	token: token007("42"),
	maxSeconds: 60,
});

describe("startOutgoingCall", () => {
	beforeEach(
		() => void vi.spyOn(console, "error").mockImplementation(() => {}),
	);
	afterEach(() => {
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	it("creates the call, joins, and leaves when the peer hangs up", async () => {
		const t = setup(session);
		await vi.waitFor(() => expect(t.media.join).toHaveBeenCalled());
		expect(t.media.join).toHaveBeenCalledWith(
			expect.objectContaining({
				appId: APP_ID,
				channel: "channel-1",
				uids: [42],
			}),
		);
		t.events().remoteJoined();
		t.events().remoteLeft();
		expect(t.statuses).toEqual(["calling", "ringing", "talking", "ended"]);
		expect(t.api.leave).toHaveBeenCalledExactlyOnceWith("channel-1");
		expect(t.media.close).toHaveBeenCalled();
	});

	it("leaves a channel that arrives after hanging up", async () => {
		let resolve!: (s: CallSession) => void;
		const t = setup(() => new Promise((r) => (resolve = r)));
		await vi.waitFor(() => expect(t.api.create).toHaveBeenCalled());
		t.call.hangUp();
		resolve(await session());
		await vi.waitFor(() =>
			expect(t.api.leave).toHaveBeenCalledWith("channel-1"),
		);
		expect(t.media.join).not.toHaveBeenCalled();
	});

	it("rings nobody when the camera is refused", async () => {
		const t = setup(session, async () => {
			throw new Error("NotAllowedError");
		});
		await vi.waitFor(() => expect(t.statuses).toContain("failed"));
		expect(t.api.create).not.toHaveBeenCalled();
	});

	it("reports an offline person on a 400", async () => {
		const t = setup(async () => {
			throw Object.assign(new Error("400"), { response: { status: 400 } });
		});
		await vi.waitFor(() => expect(t.statuses).toContain("offline"));
		expect(t.api.leave).not.toHaveBeenCalled();
	});

	it("stops at the time limit Grindr gave", async () => {
		vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
		const t = setup(session);
		await vi.waitFor(() => expect(t.media.join).toHaveBeenCalled());
		t.events().remoteJoined();
		vi.advanceTimersByTime(60_000);
		expect(t.statuses.at(-1)).toBe("outOfTime");
	});

	it("gives up when nobody answers", async () => {
		vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
		const t = setup(session);
		await vi.waitFor(() => expect(t.media.join).toHaveBeenCalled());
		vi.advanceTimersByTime(45_000);
		expect(t.statuses.at(-1)).toBe("noAnswer");
	});
});

describe("incoming call", () => {
	const answer = (join: () => Promise<CallSession>) => {
		const api = {
			remainingSeconds: vi.fn(async () => null),
			create: vi.fn(),
			join: vi.fn(join),
			renew: vi.fn(),
			leave: vi.fn(async () => {}),
		} satisfies VideoCallApi;
		const media = {
			prepare: vi.fn(async () => {}),
			join: vi.fn<CallMedia["join"]>(async () => {}),
			renewToken: vi.fn(async () => {}),
			setMicrophone: vi.fn(async () => {}),
			setCamera: vi.fn(async () => {}),
			switchCamera: vi.fn(async () => {}),
			setSpeaker: vi.fn(),
			close: vi.fn(async () => {}),
		};
		const call = startIncomingCall({
			channelId: "channel-9",
			ourProfileId: 42,
			api,
			createMedia: () => media,
			views: {
				local: document.createElement("div"),
				remote: document.createElement("div"),
			},
			onStatus: () => {},
		});
		return { api, media, call };
	};

	it("joins the ringing channel without creating a call", async () => {
		const t = answer(async () => ({ token: token007("42") }));
		await vi.waitFor(() => expect(t.media.join).toHaveBeenCalled());
		expect(t.api.join).toHaveBeenCalledWith("channel-9");
		expect(t.api.create).not.toHaveBeenCalled();
		expect(t.media.join).toHaveBeenCalledWith(
			expect.objectContaining({ channel: "channel-9" }),
		);
		t.call.hangUp();
		expect(t.api.leave).toHaveBeenCalledExactlyOnceWith("channel-9");
	});

	it("reads the incoming call event", () => {
		const parsed = incomingCallEventSchema.parse({
			type: "videocall.v1.incoming_call",
			payload: { senderId: "7", channelId: "c" },
		});
		expect(parsed.payload).toEqual({ senderId: 7, channelId: "c" });
	});
});
