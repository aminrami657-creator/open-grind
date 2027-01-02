<script lang="ts">
	import VideoCameraIcon from "phosphor-svelte/lib/VideoCameraIcon";

	import { createAgoraMedia } from "#lib/call/agora-media.ts";
	import { videoCallApi } from "#lib/call/video-call-api.ts";
	import { startOutgoingCall } from "#lib/call/video-call.ts";
	import { Button } from "#lib/components/ui/button/index.ts";
	import * as Dialog from "#lib/components/ui/dialog/index.ts";
	import CallSession from "#lib/components/video-call/CallSession.svelte";
	import { t } from "#lib/i18n/index.ts";
	import { currentPlatform } from "#lib/platform/os.ts";

	let {
		targetProfileId,
		ourProfileId,
		name,
	}: {
		targetProfileId: number;
		ourProfileId: number;
		name: string | null;
	} = $props();

	let open = $state(false);
	let started = $state(false);
	let remaining = $state<number | null>(null);

	// Only the iOS build declares the camera permission.
	const supported = ["ios", "android"].includes(currentPlatform());

	async function prompt() {
		open = true;
		started = false;
		remaining = null;
		try {
			remaining = await videoCallApi.remainingSeconds();
		} catch (error) {
			console.error("[video-call] no allowance info", error);
		}
	}

	function close() {
		open = false;
		started = false;
	}
</script>

{#if supported}
	<Button
		variant="ghost"
		size="icon"
		class="me-2 self-center"
		aria-label={t("chat.videoCall.start")}
		onclick={prompt}
	>
		<VideoCameraIcon size={24} />
	</Button>
{/if}

<Dialog.Root bind:open={() => open, (value) => (value ? (open = true) : close())}>
	<Dialog.Content
		interactOutsideBehavior="ignore"
		class={started
			? "flex top-0 left-0 h-dvh max-h-dvh w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none bg-black p-0 text-white ring-0 sm:max-w-none"
			: "flex min-h-[70dvh] flex-col"}
	>
		<Dialog.Header
			class={started ? "px-4 pt-[calc(var(--safe-area-top)+0.75rem)] pb-2" : ""}
		>
			<Dialog.Title>{name ?? t("chat.videoCall.title")}</Dialog.Title>
			{#if !started}
				<Dialog.Description>
					{remaining !== null && remaining <= 0
						? t("chat.videoCall.status.outOfTime")
						: t("chat.videoCall.confirm")}
					{#if remaining !== null && remaining > 0}
						<span class="mt-2 block font-medium">
							{t("chat.videoCall.remaining", {
								time: `${Math.floor(remaining / 60)}:${String(Math.floor(remaining % 60)).padStart(2, "0")}`,
							})}
						</span>
					{/if}
				</Dialog.Description>
			{/if}
		</Dialog.Header>
		{#if started}
			<CallSession
				begin={(views, onStatus, onStep, onRemoteVideo) =>
					startOutgoingCall({
						targetProfileId,
						ourProfileId,
						api: videoCallApi,
						createMedia: createAgoraMedia,
						views,
						onStatus,
						onStep,
						onRemoteVideo,
					})}
				onclose={close}
			/>
		{:else}
			<div class="mt-auto flex justify-center gap-4">
				<Button variant="secondary" onclick={close}>
					{t("common.actions.close")}
				</Button>
				<Button
					disabled={remaining !== null && remaining <= 0}
					onclick={() => (started = true)}
				>
					{t("chat.videoCall.start")}
				</Button>
			</div>
		{/if}
	</Dialog.Content>
</Dialog.Root>
