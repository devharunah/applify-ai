import type { ParkReason } from "@/lib/apply/types";

/** Thrown when a page cannot be filled safely. The job is parked with this reason; it is not a crash. */
export class ParkError extends Error {
  constructor(
    readonly reason: ParkReason,
    readonly detail: string,
  ) {
    super(`${reason}: ${detail}`);
    this.name = "ParkError";
  }
}
