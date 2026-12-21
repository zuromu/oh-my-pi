import { describe, expect, test } from "bun:test";
import { CredentialSources } from "../src/auth/sources";
import type { SourcedCredential } from "../src/auth/types";

const expires = Date.now() + 3_600_000;

function login(key: string, access: string): SourcedCredential {
	return { key, credential: { access, expires, email: `${key}@example.com` } };
}

describe("CredentialSources", () => {
	test("keeps lent logins when a provider's source is cleared and re-registered in one turn", async () => {
		const sources = new CredentialSources();
		sources.set("anthropic", { list: async () => [login("a", "token-a")], fetch: async () => null });
		await sources.sync();
		expect(sources.active("anthropic").map(row => row.key)).toEqual(["a"]);

		// Session setup clears the active extension sources and re-registers them
		// in the same turn, before the new source's listing can settle.
		sources.remove("anthropic");
		const pending = Promise.withResolvers<SourcedCredential[]>();
		sources.set("anthropic", { list: () => pending.promise, fetch: async () => null });
		expect(sources.active("anthropic").map(row => row.key)).toEqual(["a"]);

		// The new listing reconciles the carried rows.
		pending.resolve([login("a", "token-a2"), login("b", "token-b")]);
		await sources.sync();
		expect(sources.active("anthropic").map(row => row.key)).toEqual(["a", "b"]);
		expect(sources.active("anthropic")[0]?.credential.access).toBe("token-a2");
		sources.close();
	});

	test("drops lent logins when a source is removed without being re-registered", async () => {
		const sources = new CredentialSources();
		sources.set("anthropic", { list: async () => [login("a", "token-a")], fetch: async () => null });
		await sources.sync();
		expect(sources.active("anthropic").map(row => row.key)).toEqual(["a"]);

		let changes = 0;
		sources.onChange(() => changes++);
		sources.remove("anthropic");
		await Bun.sleep(0);
		expect(sources.active("anthropic")).toEqual([]);
		expect(changes).toBe(1);
		sources.close();
	});
});
