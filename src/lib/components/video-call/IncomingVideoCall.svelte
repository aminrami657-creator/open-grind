<script lang="ts">
	import { onMount } from "svelte";

	import { getProfile } from "#lib/api/users/profiles.ts";
	import { createAgoraMedia } from "#lib/call/agora-media.ts";
	import { callPresence } from "#lib/call/call-presence.ts";
	import {
		INCOMING_CALL_EVENT,
		type IncomingCall,
		incomingCallEventSchema,
	} from "#lib/call/incoming-call.ts";
	import { videoCallApi } from "#lib/call/video-call-api.ts";
	import { startIncomingCall } from "#lib/call/video-call.ts";
	import { Button } from "#lib/components/ui/button/index.ts";
	import * as Dialog from "#lib/components/ui/dialog/index.ts";
	import { playHaptic } from "#lib/haptics.ts";
	import { t } from "#lib/i18n/index.ts";
	import { currentPlatform } from "#lib/platform/os.ts";
	import { ws } from "#lib/ws.svelte.ts";
	import CallSession from "./CallSession.svelte";

	const RING_MS = 45_000;
	const BUZZ_MS = 2_000;

	let { ourProfileId }: { ourProfileId: number } = $props();

	let incoming = $state<IncomingCall>();
	let answered = $state(false);
	let name = $state<string | null>(null);
	let buzz: ReturnType<typeof setInterval> | undefined;
	let timeout: ReturnType<typeof setTimeout> | undefined;

	function quiet() {
		clearInterval(buzz);
		clearTimeout(timeout);
	}

	function leave(channelId: string) {
		videoCallApi
			.leave(channelId)
			.catch((error: unknown) => console.error(error));
	}

	function reset() {
		quiet();
		if (incoming) callPresence.busy = false;
		incoming = undefined;
		answered = false;
		name = null;
	}

	function decline() {
		if (incoming && !answered) leave(incoming.channelId);
		reset();
	}

	function answer() {
		quiet();
		answered = true;
	}

	function ring(call: IncomingCall) {
		if (call.channelId === incoming?.channelId) return;
		if (callPresence.busy) return leave(call.channelId);
		callPresence.busy = true;
		incoming = call;
		playHaptic("longPress");
		buzz = setInterval(() => playHaptic("longPress"), BUZZ_MS);
		timeout = setTimeout(decline, RING_MS);
		getProfile(call.senderId).then(
			(profile) => {
				if (incoming?.channelId === call.channelId)
					name = profile.displayName;
			},
			(error: unknown) => console.error(error),
		);
	}

	onMount(() => {
		// Only the iOS build declares the camera permission.
		if (!["ios", "android"].includes(currentPlatform())) return;
		const listening = ws.on(
			INCOMING_CALL_EVENT,
			incomingCallEventSchema,
			(event) => ring(event.payload),
		);
		return () => {
			listening.then((unlisten) => unlisten()).catch(console.error);
			decline();
		};
	});
</script>

<Dialog.Root
	bind:open={() => incoming !== undefined, (value) => value || decline()}
>
	<Dialog.Content
		interactOutsideBehavior="ignore"
		class={answered
			? "flex top-0 left-0 h-dvh max-h-dvh w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none bg-black p-0 text-white ring-0 sm:max-w-none"
			: "flex min-h-[70dvh] flex-col"}
	>
		<Dialog.Header
			class={answered ? "px-4 pt-[calc(var(--safe-area-top)+0.75rem)] pb-2" : ""}
		>
			<Dialog.Title>{name ?? t("chat.videoCall.title")}</Dialog.Title>
			<Dialog.Description>{t("chat.videoCall.incoming")}</Dialog.Description>
		</Dialog.Header>
		{#if incoming && answered}
			{@const { channelId } = incoming}
			<CallSession
				begin={(views, onStatus, onStep, onRemoteVideo) =>
					startIncomingCall({
						channelId,
						ourProfileId,
						api: videoCallApi,
						createMedia: createAgoraMedia,
						views,
						onStatus,
						onStep,
						onRemoteVideo,
					})}
				onclose={reset}
			/>
		{:else}
			<div class="mt-auto flex justify-center gap-4">
				<Button variant="destructive" onclick={decline}>
					{t("chat.videoCall.decline")}
				</Button>
				<Button onclick={answer}>{t("chat.videoCall.answer")}</Button>
			</div>
		{/if}
	</Dialog.Content>
</Dialog.Root>
