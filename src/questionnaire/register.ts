import { registerCommands } from "../shell/commands";
import { subscribeLocale, t } from "../lib/i18n";
import { useNav } from "../state/nav";
import { useProject } from "../state/project";
import { registerQuestionnaireStore } from "./store";

const hasProject = () => useProject.getState().status.open;

export function openCharacterQuestionnaire() {
  useNav.getState().go({ view: "questionnaire" });
}

function registerQuestionnaireCommands() {
  registerCommands([
    {
      id: "questionnaire.open",
      title: t("Character questionnaire…"),
      menu: "File",
      submenu: t("Create"),
      order: 11.5,
      when: hasProject,
      keywords: "character questions wizard create page new person profile sheet interview",
      run: openCharacterQuestionnaire,
    },
  ]);
}

export function registerQuestionnaire() {
  registerQuestionnaireStore();
  registerQuestionnaireCommands();
  subscribeLocale(registerQuestionnaireCommands);
}
