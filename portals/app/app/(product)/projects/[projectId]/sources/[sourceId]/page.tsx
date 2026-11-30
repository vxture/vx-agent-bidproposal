import { WorkbenchApplication } from "../../../../../workbench/application";
export default async function OriginalPage({
  params,
}: {
  params: Promise<{ projectId: string; sourceId: string }>;
}) {
  const { projectId, sourceId } = await params;
  return <WorkbenchApplication reader={{ pid: projectId, id: sourceId }} />;
}
