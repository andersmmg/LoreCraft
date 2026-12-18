import { create } from "zustand";

import * as api from "../lib/api";
import { parseCustomTheme, type ThemeEntry } from "../lib/themes";

interface ThemesStore {
  custom: ThemeEntry[];
  loaded: boolean;
  load: () => Promise<void>;
}

export const useThemes = create<ThemesStore>((set) => ({
  custom: [],
  loaded: false,
  load: async () => {
    const result = await api.themes.list();
    const custom = result.files
      .map((file) => parseCustomTheme(file.file, file.text))
      .filter((entry): entry is ThemeEntry => entry !== null);
    set({ custom, loaded: true });
  },
}));
