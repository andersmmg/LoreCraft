import { create } from "zustand";

export type GraphMode = "graph" | "list" | "relationships";

/** Choices that should still be there after visiting a page and coming back. */
interface GraphUi {
  /** The main page links to everything, which only tangles the picture, so it starts hidden. */
  hiddenTypes: ReadonlySet<string>;
  category: string;
  mode: GraphMode;
  search: string;
  patch: (change: Partial<Omit<GraphUi, "patch" | "reset">>) => void;
  reset: () => void;
}

const initialUi = () => ({
  hiddenTypes: new Set(["home"]),
  category: "",
  mode: "graph" as GraphMode,
  search: "",
});

export const useGraphUi = create<GraphUi>((set) => ({
  ...initialUi(),
  patch: (change) => set(change),
  reset: () => set(initialUi()),
}));

/** Filters name things in one project, so they must not outlive it. */
export function resetGraphUi() {
  useGraphUi.getState().reset();
}
