"use client";

import dynamic from "next/dynamic";

export const DevBugTrackerDock = dynamic(
  () => import("./DevBugTrackerDock").then((m) => m.DevBugTrackerDock),
  { ssr: false }
);
