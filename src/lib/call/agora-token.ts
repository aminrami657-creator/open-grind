// Grindr hands out an Agora token, which names the Agora application and the
// user number it was made for. "007" tokens are base64(zlib(binary)).

export type AgoraTokenInfo = { appId: string; uid: number | null };

async function inflate(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
	const stream = new DecompressionStream("deflate");
	const writer = stream.writable.getWriter();
	const written = writer.write(data).then(() => writer.close());
	const [buffer] = await Promise.all([
		new Response(stream.readable).arrayBuffer(),
		written,
	]);
	return new Uint8Array(buffer);
}

function reader(data: Uint8Array) {
	const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
	let at = 0;
	const u16 = () => {
		const value = view.getUint16(at, true);
		at += 2;
		return value;
	};
	return {
		u16,
		skip(bytes: number) {
			at += bytes;
		},
		text() {
			const length = u16();
			if (at + length > data.length) throw new RangeError("truncated");
			const value = new TextDecoder().decode(data.subarray(at, at + length));
			at += length;
			return value;
		},
	};
}

export async function readAgoraToken(
	token: string,
): Promise<AgoraTokenInfo | null> {
	if (token.startsWith("006")) {
		return token.length > 35 ? { appId: token.slice(3, 35), uid: null } : null;
	}
	if (!token.startsWith("007")) return null;
	let appId: string;
	let read: ReturnType<typeof reader>;
	try {
		const packed = Uint8Array.from(atob(token.slice(3)), (c) =>
			c.charCodeAt(0),
		);
		read = reader(await inflate(packed));
		read.text(); // signature
		appId = read.text();
	} catch {
		return null;
	}
	if (appId.length !== 32) return null;
	try {
		read.skip(12); // issued at, lifetime, salt
		const services = read.u16();
		const type = read.u16();
		if (services === 0 || type !== 1) return { appId, uid: null };
		read.skip(read.u16() * 6); // privileges
		read.text(); // channel
		const uid = Number(read.text());
		return { appId, uid: Number.isSafeInteger(uid) && uid > 0 ? uid : null };
	} catch {
		return { appId, uid: null };
	}
}
