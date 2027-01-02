import type {
	IAgoraRTCClient,
	ICameraVideoTrack,
	IMicrophoneAudioTrack,
	IRemoteAudioTrack,
} from "agora-rtc-sdk-ng";

export type MediaEvents = {
	remoteJoined(): void;
	remoteLeft(): void;
	tokenExpiring(): void;
	/** Whether the other side is currently sending picture. */
	remoteVideo?(on: boolean): void;
	failed(): void;
	/** Test build: names the step being waited on, to report a stuck call. */
	step?(name: string): void;
};

export type CallMedia = {
	/** Asks for the camera and microphone, before anyone is rung. */
	prepare(): Promise<void>;
	join(options: {
		appId: string;
		channel: string;
		token: string;
		uids: number[];
	}): Promise<void>;
	renewToken(token: string): Promise<void>;
	setMicrophone(enabled: boolean): Promise<void>;
	setCamera(enabled: boolean): Promise<void>;
	switchCamera(facingMode: "user" | "environment"): Promise<void>;
	/** Silences the other side on this phone only. */
	setSpeaker(enabled: boolean): void;
	close(): Promise<void>;
};

export type CallMediaFactory = (
	views: { local: HTMLElement; remote: HTMLElement },
	events: MediaEvents,
) => CallMedia;

export const createAgoraMedia: CallMediaFactory = (views, events) => {
	let client: IAgoraRTCClient | undefined;
	let microphone: IMicrophoneAudioTrack | undefined;
	let camera: ICameraVideoTrack | undefined;
	let closed = false;
	let speaker = true;
	let voice: IRemoteAudioTrack | undefined;

	const release = async () => {
		microphone?.close();
		camera?.close();
		microphone = camera = undefined;
		const active = client;
		client = undefined;
		await active?.leave().catch((error: unknown) => console.error(error));
	};

	const loadSdk = async () => (await import("agora-rtc-sdk-ng")).default;

	return {
		async prepare() {
			events.step?.("1 sdk");
			const AgoraRTC = await loadSdk();
			AgoraRTC.disableLogUpload();
			events.step?.("2 camera+mic");
			const [mic, cam] = await AgoraRTC.createMicrophoneAndCameraTracks(
				{},
				{ encoderConfig: "360p_7" },
			);
			microphone = mic;
			camera = cam;
			if (closed) return release();
			cam.play(views.local);
		},
		async join({ appId, channel, token, uids }) {
			const AgoraRTC = await loadSdk();
			const mic = microphone;
			const cam = camera;
			if (closed || !mic || !cam) return;

			const rtc = AgoraRTC.createClient({ mode: "rtc", codec: "h264" });
			client = rtc;
			rtc.on("user-joined", () => events.remoteJoined());
			rtc.on("user-left", () => events.remoteLeft());
			rtc.on("user-published", (user, kind) => {
				void rtc.subscribe(user, kind).then(() => {
					if (kind === "video") {
						user.videoTrack?.play(views.remote);
						events.remoteVideo?.(true);
					}
					else {
						voice = user.audioTrack;
						voice?.setVolume(speaker ? 100 : 0);
						voice?.play();
					}
				}, console.error);
			});
			rtc.on("user-unpublished", (_user, kind) => {
				if (kind === "video") events.remoteVideo?.(false);
			});
			rtc.on("user-info-updated", (_uid, message) => {
				if (message === "mute-video") events.remoteVideo?.(false);
				if (message === "unmute-video") events.remoteVideo?.(true);
			});
			rtc.on("token-privilege-will-expire", () => events.tokenExpiring());
			rtc.on("connection-state-change", (state, _previous, reason) => {
				if (state === "DISCONNECTED" && reason !== "LEAVE") events.failed();
			});

			// The user number must be the one the token was made for.
			let failure: unknown;
			for (const uid of uids) {
				try {
					events.step?.("4 agora join");
					await rtc.join(appId, channel, token, uid);
					if (closed) return release();
					events.step?.("5 publish");
					await rtc.publish([mic, cam]);
					events.step?.("6 waiting for peer");
					return;
				} catch (error) {
					failure = error;
					await rtc.leave().catch(() => {});
				}
			}
			throw failure;
		},
		async renewToken(token) {
			await client?.renewToken(token);
		},
		async setMicrophone(enabled) {
			await microphone?.setEnabled(enabled);
		},
		async setCamera(enabled) {
			await camera?.setEnabled(enabled);
		},
		async switchCamera(facingMode) {
			await camera?.setDevice({ facingMode });
		},
		setSpeaker(enabled) {
			speaker = enabled;
			voice?.setVolume(enabled ? 100 : 0);
		},
		async close() {
			closed = true;
			await release();
		},
	};
};
