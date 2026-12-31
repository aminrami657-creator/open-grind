<script lang="ts">
	import { t } from "#lib/i18n/index.ts";

	const KEY = "quick-replies";
	const LIMIT = 12;

	let { text = $bindable() }: { text: string } = $props();

	function load(): string[] {
		try {
			const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
			return Array.isArray(stored)
				? stored.filter((item) => typeof item === "string")
				: [];
		} catch {
			return [];
		}
	}

	let replies = $state(load());
	const draft = $derived(text.trim());
	const canSave = $derived(
		draft !== "" && replies.length < LIMIT && !replies.includes(draft),
	);

	function store(next: string[]) {
		replies = next;
		try {
			localStorage.setItem(KEY, JSON.stringify(next));
		} catch (error) {
			console.error(error);
		}
	}
</script>

{#if replies.length > 0 || canSave}
	<div class="flex gap-1 overflow-x-auto">
		{#if canSave}
			<button
				type="button"
				class="shrink-0 rounded-3xl bg-popover px-3 py-1 text-sm"
				onclick={() => store([...replies, draft])}
			>
				+ {t("chat.quickReplies.save")}
			</button>
		{/if}
		{#each replies as reply (reply)}
			<div class="flex shrink-0 items-center rounded-3xl bg-popover text-sm">
				<button
					type="button"
					class="max-w-48 truncate py-1 ps-3 pe-1"
					onclick={() => (text = reply)}
				>
					{reply}
				</button>
				<button
					type="button"
					class="py-1 ps-1 pe-3 text-muted-foreground"
					aria-label={t("chat.quickReplies.remove")}
					onclick={() => store(replies.filter((item) => item !== reply))}
				>
					×
				</button>
			</div>
		{/each}
	</div>
{/if}
