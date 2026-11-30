import { notFound } from "next/navigation";
import { WRITING_STAGES, type WritingStage } from "../../../../../../workbench/workflow/routes";
import { WritingStagePage } from "../../../../../../workbench/workflow/stages";
export default async function StagePage({ params }: { params: Promise<{ stage: string }> }) {
  const { stage } = await params;
  if (!WRITING_STAGES.includes(stage as WritingStage)) notFound();
  return <WritingStagePage stage={stage} />;
}
