import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AiProfile } from "../lib/settings";
import type { ContentBlock, StoredMessage } from "./types";
import { composeHistory, summaryAllowance } from "./compaction";

const asked: { prompt?: string; system?: string }[] = [];
let answer = "They settled on the ferry, and asked for the next scene.";
let failing = false;
let failAt = 0;

vi.mock("./client", async (importOriginal) => {
  const original = await importOriginal<typeof import("./client")>();
  return {
    ...original,
    allProfiles: () => [],
    complete: async (request: { prompt?: string; system?: string }) => {
      asked.push({ prompt: request.prompt, system: request.system });
      if (failing || asked.length === failAt) throw new Error("down");
      return { text: answer };
    },
  };
});

let id = 0;
function stored(role: "user" | "assistant", content: ContentBlock[]): StoredMessage {
  id += 1;
  return {
    id: String(id),
    conversationId: "c",
    role,
    content,
    profileId: null,
    model: null,
    inputTokens: null,
    outputTokens: null,
    createdAt: "",
  };
}

const text = (said: string): ContentBlock => ({ type: "text", text: said });
const long = "word ".repeat(120);
const profile = (isCloud: boolean) => ({ id: "p", isCloud }) as AiProfile;

/** Turns of about 150 tokens a message. */
function chat(turns = 6): StoredMessage[] {
  const list: StoredMessage[] = [];
  for (let turn = 1; turn <= turns; turn += 1) {
    list.push(stored("user", [text(`question ${turn}: ${long}`)]));
    list.push(stored("assistant", [text(`answer ${turn}: ${long}`)]));
  }
  return list;
}

beforeEach(() => {
  asked.length = 0;
  failing = false;
  failAt = 0;
  answer = "They settled on the ferry, and asked for the next scene.";
});

describe("summaryAllowance", () => {
  it("grows with the chat, within a floor and a share of the budget", () => {
    expect(summaryAllowance(8_000, 2_000)).toBe(200);
    expect(summaryAllowance(8_000, 20_000)).toBe(2_000);
    expect(summaryAllowance(8_000, 400_000)).toBe(2_000);
    expect(summaryAllowance(400, 400_000)).toBe(200);
  });
});

describe("composeHistory", () => {
  it("sends a chat that fits as it was, and asks nothing", async () => {
    const list = chat();
    const composed = await composeHistory(list, 10_000, {
      profile: profile(false),
      compact: true,
    });
    expect(composed.trimmed).toBe(false);
    expect(composed.compaction).toBeNull();
    expect(asked).toHaveLength(0);
    expect(composed.messages).toHaveLength(list.length);
  });

  it("replaces the oldest turns with one summary of them", async () => {
    const list = chat();
    const composed = await composeHistory(list, 400, { profile: profile(false), compact: true });
    expect(asked).toHaveLength(1);
    expect(asked[0]!.prompt).toContain("Writer: question 1");
    expect(composed.compaction).not.toBeNull();
    expect(composed.compaction!.text).toBe(answer);
    expect(composed.messages[0]!.content[0]).toMatchObject({ hidden: true });
    expect(composed.messages[0]!.content[0]).toMatchObject({
      text: expect.stringContaining(answer),
    });
    expect(composed.messages[composed.messages.length - 1]!.content[0]).toEqual(
      list[list.length - 1]!.content[0],
    );
    const firstKept = list.findIndex(
      (message) => message.content === composed.messages[1]!.content,
    );
    expect(composed.compaction!.throughId).toBe(list[firstKept - 1]!.id);
  });

  it("reads a drop too long for one request in stages, keeping its middle", async () => {
    const list = chat(30);
    const composed = await composeHistory(list, 400, { profile: profile(false), compact: true });
    expect(asked.length).toBeGreaterThan(1);
    for (const ask of asked) expect(ask.prompt).not.toContain("The middle is left out");
    expect(asked[0]!.prompt).toContain("Writer: question 1");
    expect(asked[asked.length - 1]!.prompt).toContain("Writer: question 29");
    expect(asked[1]!.prompt).toContain("Notes made earlier in this conversation");
    expect(composed.compaction).not.toBeNull();
  });

  it("leaves out the middle of a single message too long for one request", async () => {
    const huge = stored("user", [text("word ".repeat(6_000))]);
    const composed = await composeHistory([huge, ...chat()], 400, {
      profile: profile(false),
      compact: true,
    });
    expect(asked[0]!.prompt).toContain("The middle is left out");
    expect(composed.compaction).not.toBeNull();
  });

  it("keeps the notes made before a stage fails, and picks up from there", async () => {
    const list = chat(30);
    failAt = 2;
    const composed = await composeHistory(list, 400, { profile: profile(false), compact: true });
    expect(asked).toHaveLength(2);
    expect(composed.compaction).not.toBeNull();
    expect(composed.compaction!.text).toBe(answer);
    const through = list.findIndex((message) => message.id === composed.compaction!.throughId);
    expect(through).toBeGreaterThan(0);
    expect(through).toBeLessThan(list.length - 2);
    expect(list[through + 1]!.role).toBe("user");
    expect(composed.messages[0]!.content[0]).toMatchObject({ hidden: true });

    asked.length = 0;
    failAt = 0;
    await composeHistory(list, 400, {
      profile: profile(false),
      previous: composed.compaction!,
      compact: true,
    });
    expect(asked.length).toBeGreaterThan(0);
    expect(asked[0]!.prompt).toContain("Notes made earlier in this conversation");
    expect(asked[0]!.prompt).toContain("Writer: question 13");
  });

  it("keeps the summary with the conversation and does not make it again", async () => {
    const list = chat();
    const previous = { text: "They settled on the ferry.", throughId: list[7]!.id, tokens: 10 };
    const composed = await composeHistory(list, 3_000, {
      profile: profile(false),
      previous,
      compact: true,
    });
    expect(asked).toHaveLength(0);
    expect(composed.compaction).toBe(previous);
    expect(composed.trimmed).toBe(false);
    expect(composed.messages[0]!.content[0]).toMatchObject({
      text: expect.stringContaining("They settled on the ferry."),
    });
  });

  it("spends nothing for the context preview", async () => {
    const composed = await composeHistory(chat(), 400, {
      profile: profile(false),
      compact: false,
    });
    expect(asked).toHaveLength(0);
    expect(composed.trimmed).toBe(true);
    expect(composed.compaction).toBeNull();
  });

  it("leaves a summary made from local-only material at home on a cloud profile", async () => {
    const list = chat();
    const previous = { text: "Local notes.", throughId: list[5]!.id, tokens: 10, localOnly: true };
    const composed = await composeHistory(list, 10_000, {
      profile: profile(true),
      previous,
      compact: false,
    });
    expect(composed.messages.flatMap((m) => m.content)).not.toContainEqual(
      expect.objectContaining({ text: expect.stringContaining("Local notes.") }),
    );
    expect(composed.compaction).toBeNull();
  });

  it("still sends when the summary cannot be made", async () => {
    failing = true;
    const composed = await composeHistory(chat(), 400, {
      profile: profile(false),
      compact: true,
    });
    expect(composed.compaction).toBeNull();
    expect(composed.trimmed).toBe(true);
    expect(composed.messages.length).toBeGreaterThan(0);
  });
});
