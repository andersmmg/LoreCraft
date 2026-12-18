/** Creates a Character page from a reviewed draft. */

import * as api from "../lib/api";
import type { Page } from "../lib/types";
import { decideCreation, draftDocument, type CharacterPageDraft, type TitleLookup } from "./page";

export type CreateOutcome =
  | { kind: "created"; page: Page }
  | { kind: "exists"; pageId: string; title: string; viaAlias: boolean }
  | { kind: "empty" };

export async function createCharacterPage(
  draft: CharacterPageDraft,
  entries: TitleLookup[],
): Promise<CreateOutcome> {
  const decision = decideCreation(draft.title, entries);
  if (decision.kind === "empty") return { kind: "empty" };
  if (decision.kind === "exists") {
    return {
      kind: "exists",
      pageId: decision.conflict.id,
      title: decision.conflict.title,
      viaAlias: decision.conflict.viaAlias,
    };
  }
  const page = await api.pages.create({
    title: decision.title,
    pageType: "character",
    status: "draft",
    summary: draft.summary.trim(),
    content: draftDocument(draft),
    infobox: draft.infobox,
  });
  return { kind: "created", page };
}
