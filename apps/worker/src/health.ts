import { runtime } from "./runtime";

export function liveness(): { status: string } {
  return { status: "ok" };
}

export function readiness(): { status: string } {
  return { status: runtime.ready ? "ready" : "starting" };
}
