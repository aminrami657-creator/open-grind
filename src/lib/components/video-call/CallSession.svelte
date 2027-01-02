<script lang="ts">
	import CameraRotateIcon from "phosphor-svelte/lib/CameraRotateIcon";
	import MicrophoneIcon from "phosphor-svelte/lib/MicrophoneIcon";
	import MicrophoneSlashIcon from "phosphor-svelte/lib/MicrophoneSlashIcon";
	import PhoneDisconnectIcon from "phosphor-svelte/lib/PhoneDisconnectIcon";
	import SpeakerHighIcon from "phosphor-svelte/lib/SpeakerHighIcon";
	import SpeakerSlashIcon from "phosphor-svelte/lib/SpeakerSlashIcon";
	import VideoCameraIcon from "phosphor-svelte/lib/VideoCameraIcon";
	import VideoCameraSlashIcon from "phosphor-svelte/lib/VideoCameraSlashIcon";
	import { onDestroy, onMount, untrack } from "svelte";

	import { callPresence } from "#lib/call/call-presence.ts";
	import type { CallStatus, OutgoingCall } from "#lib/call/video-call.ts";
	import { Button } from "#lib/components/ui/button/index.ts";
	import { t } from "#lib/i18n/index.ts";

	let {
		begin,
		onclose,
	}: {
		begin: (
			views: { local: HTMLElement; remote: HTMLElement },
			onStatus: (status: CallStatus) => void,
			onStep: (step: string) => void,
			onRemoteVideo: (on: boolean) => void,
		) => OutgoingCall;
		onclose: () => void;
	} = $props();

	let status = $state<CallStatus>("calling");
	let step = $state("");
	let microphone = $state(true);
	let camera = $state(true);
	let front = true;
	let speaker = $state(true);
	let seconds = $state(0);
	let remoteVideo = $state(false);
	let local: HTMLDivElement;
	let remote: HTMLDivElement;
	let call: OutgoingCall | undefined;

	const live = $derived(
		status === "calling" || status === "ringing" || status === "talking",
	);

	onMount(() => {
		callPresence.busy = true;
		call = untrack(() => begin)(
			{ local, remote },
			(next) => (status = next),
			(next) => (step = next),
			(on) => (remoteVideo = on),
		);
	});

	// Counts from the moment the other side is connected.
	$effect(() => {
		if (status !== "talking") return;
		const since = Date.now();
		const tick = setInterval(
			() => (seconds = Math.floor((Date.now() - since) / 1000)),
			500,
		);
		return () => clearInterval(tick);
	});

	const duration = $derived(
		`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`,
	);

	onDestroy(() => {
		if (!call) return;
		call.hangUp();
		callPresence.busy = false;
	});
</script>

<div class="relative min-h-0 flex-1 overflow-hidden bg-black text-white">
	<div bind:this={remote} class="absolute inset-0"></div>
	<div
		bind:this={local}
		class="absolute end-3 top-3 h-44 w-32 overflow-hidden rounded-2xl bg-neutral-800"
	></div>
	<!-- The first seconds are left for their picture to arrive. -->
	{#if status === "talking" && !remoteVideo && seconds >= 3}
		<p class="absolute inset-x-6 top-1/2 text-center text-lg">
			{t("chat.videoCall.remoteCameraOff")}
		</p>
	{/if}
	<div class="absolute start-4 top-3 max-w-[50%]">
		<p class="text-base font-medium drop-shadow" aria-live="polite">
			{t(`chat.videoCall.status.${status}`)}
		</p>
		{#if status === "talking" || seconds > 0}
			<p class="text-2xl font-semibold tabular-nums drop-shadow" dir="ltr">
				{duration}
			</p>
		{/if}
		<p class="text-xs opacity-70" dir="ltr">{step}</p>
	</div>
	<div
		class="absolute inset-x-0 bottom-0 flex justify-center gap-3 bg-linear-to-t from-black/70 to-transparent pt-10 pb-[calc(var(--safe-area-bottom)+1.5rem)]"
	>
		{#if live}
			<Button
				variant="secondary"
				class="size-14 rounded-full"
				aria-label={t("chat.videoCall.switchCamera")}
				onclick={() =>
					call?.switchCamera((front = !front) ? "user" : "environment")}
			>
				<CameraRotateIcon class="size-7" />
			</Button>
			<Button
				variant="secondary"
				class="size-14 rounded-full"
				aria-label={t("chat.videoCall.camera")}
				aria-pressed={camera}
				onclick={() => call?.setCamera((camera = !camera))}
			>
				{#if camera}
					<VideoCameraIcon class="size-7" />
				{:else}
					<VideoCameraSlashIcon class="size-7" />
				{/if}
			</Button>
			<Button
				variant="secondary"
				class="size-14 rounded-full"
				aria-label={t("chat.videoCall.microphone")}
				aria-pressed={microphone}
				onclick={() => call?.setMicrophone((microphone = !microphone))}
			>
				{#if microphone}
					<MicrophoneIcon class="size-7" />
				{:else}
					<MicrophoneSlashIcon class="size-7" />
				{/if}
			</Button>
			<Button
				variant="secondary"
				class="size-14 rounded-full"
				aria-label={t("chat.videoCall.speaker")}
				aria-pressed={speaker}
				onclick={() => call?.setSpeaker((speaker = !speaker))}
			>
				{#if speaker}
					<SpeakerHighIcon class="size-7" />
				{:else}
					<SpeakerSlashIcon class="size-7" />
				{/if}
			</Button>
			<Button
				class="size-14 rounded-full bg-red-600 text-white hover:bg-red-700"
				aria-label={t("chat.videoCall.hangUp")}
				onclick={() => call?.hangUp()}
			>
				<PhoneDisconnectIcon class="size-7" />
			</Button>
		{:else}
			<Button variant="secondary" onclick={onclose}>
				{t("common.actions.close")}
			</Button>
		{/if}
	</div>
</div>
