import type { ReactNode } from "react";
import { WorkbenchApplication } from "../../../../../workbench/application";
export default async function VersionLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ projectId: string; versionId: string }>;
}) {
  const { projectId, versionId } = await params;
  return (
    <WorkbenchApplication writing={{ rootId: projectId, versionId }}>
      {children}
    </WorkbenchApplication>
  );
}
