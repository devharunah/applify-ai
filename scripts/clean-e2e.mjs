// Browser tests start from an empty database and file folder, so a second local run
// behaves exactly like CI. Only the throwaway e2e folders are removed.
import { rmSync } from "node:fs";

for (const folder of ["local-data/pglite-e2e", "local-data/files-e2e"]) {
  rmSync(folder, { recursive: true, force: true });
}
