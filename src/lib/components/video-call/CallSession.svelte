<script lang="ts">
	import MicrophoneIcon from "phosphor-svelte/lib/MicrophoneIcon";
	import MicrophoneSlashIcon from "phosphor-svelte/lib/MicrophoneSlashIcon";
	import PhoneDisconnectIcon from "phosphor-svelte/lib/PhoneDisconnectIcon";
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
		) => OutgoingCall;
		onclose: () => void;
	} = $props();

	let status = $state<CallStatus>("calling");
	let step = $state("");
	let microphone = $state(true);
	let camera = $state(true);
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
		);
	});

	onDestroy(() => {
		if (!call) return;
		call.hangUp();
		callPresence.busy = false;
	});
</script>

<p class="text-muted-foreground" aria-live="polite">
	{t(`chat.videoCall.status.${status}`)}
</p>
<p class="text-muted-foreground text-xs" dir="ltr">{step}</p>
<div class="relative min-h-72 flex-1 overflow-hidden rounded-2xl bg-black">
	<div bind:this={remote} class="absolute inset-0"></div>
	<div
		bind:this={local}
		class="absolute end-2 top-2 h-32 w-24 overflow-hidden rounded-lg"
	></div>
</div>
<div class="mt-auto flex justify-center gap-4">
	{#if live}
		<Button
			variant="secondary"
			size="icon"
			aria-label={t("chat.videoCall.microphone")}
			aria-pressed={microphone}
			onclick={() => call?.setMicrophone((microphone = !microphone))}
		>
			{#if microphone}<MicrophoneIcon />{:else}<MicrophoneSlashIcon />{/if}
		</Button>
		<Button
			variant="secondary"
			size="icon"
			aria-label={t("chat.videoCall.camera")}
			aria-pressed={camera}
			onclick={() => call?.setCamera((camera = !camera))}
		>
			{#if camera}<VideoCameraIcon />{:else}<VideoCameraSlashIcon />{/if}
		</Button>
		<Button
			variant="destructive"
			size="icon"
			aria-label={t("chat.videoCall.hangUp")}
			onclick={() => call?.hangUp()}
		>
			<PhoneDisconnectIcon />
		</Button>
	{:else}
		<Button variant="secondary" onclick={onclose}>
			{t("common.actions.close")}
		</Button>
	{/if}
</div>
