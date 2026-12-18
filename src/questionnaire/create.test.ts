import { beforeEach, describe, expect, it, vi } from "vitest";

const { create } = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("../lib/api", () => ({ pages: { create } }));

import { createCharacterPage } from "./create";
import { buildCharacterPage } from "./page";

describe("creating a Character page", () => {
  beforeEach(() => {
    create.mockReset();
  });

  it("makes a new draft Character page with the reviewed infobox and body", async () => {
    const draft = buildCharacterPage({
      name: ["Aria Vale"],
      role: ["Protagonist"],
      species: ["Human"],
      biography: ["She grew up at the gate."],
    });
    create.mockResolvedValue({ id: "p-new", title: "Aria Vale" });
    const outcome = await createCharacterPage(draft, []);
    expect(outcome).toEqual({
      kind: "created",
      page: { id: "p-new", title: "Aria Vale" },
    });
    expect(create).toHaveBeenCalledTimes(1);
    const input = create.mock.calls[0]![0];
    expect(input).toMatchObject({
      title: "Aria Vale",
      pageType: "character",
      status: "draft",
      summary: "Protagonist",
    });
    expect(
      input.infobox.fields.find((field: { key: string }) => field.key === "species").value,
    ).toBe("Human");
    expect(JSON.stringify(input.content)).toContain("She grew up at the gate.");
  });

  it("does not overwrite an existing page with the same title", async () => {
    const draft = buildCharacterPage({ name: ["Aria Vale"] });
    const entries = [{ id: "p-old", title: "Aria Vale", aliases: [] }];
    const outcome = await createCharacterPage(draft, entries);
    expect(outcome).toEqual({
      kind: "exists",
      pageId: "p-old",
      title: "Aria Vale",
      viaAlias: false,
    });
    expect(create).not.toHaveBeenCalled();
  });

  it("does not overwrite a page when the title is one of its other names", async () => {
    const draft = buildCharacterPage({ name: ["Aria"] });
    const entries = [{ id: "p-old", title: "Aria Vale", aliases: ["Aria"] }];
    const outcome = await createCharacterPage(draft, entries);
    expect(outcome).toEqual({
      kind: "exists",
      pageId: "p-old",
      title: "Aria Vale",
      viaAlias: true,
    });
    expect(create).not.toHaveBeenCalled();
  });

  it("makes nothing without a title", async () => {
    const draft = buildCharacterPage({ name: ["   "] });
    expect(await createCharacterPage(draft, [])).toEqual({ kind: "empty" });
    expect(create).not.toHaveBeenCalled();
  });
});
