// Les journaux se taisent pendant les tests ; `journal.test.ts` les capte.
import { capterLeJournal } from "../src/journal.js";
capterLeJournal(() => undefined);
