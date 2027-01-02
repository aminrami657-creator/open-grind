import { SvelteSet } from "svelte/reactivity";

// Grindr has no request to make a conversation unread again, so the mark is
// kept on this device only.
const KEY = "marked-unread";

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

const marked = new SvelteSet<string>(load());

function store() {
	try {
		localStorage.setItem(KEY, JSON.stringify([...marked]));
	} catch (error) {
		console.error(error);
	}
}

export function isMarkedUnread(conversationId: string): boolean {
	return marked.has(conversationId);
}

export function markUnread(conversationIds: Iterable<string>) {
	for (const id of conversationIds) marked.add(id);
	store();
}

export function clearMarkedUnread(conversationId: string) {
	if (marked.delete(conversationId)) store();
}
