import { Workspace } from "@/components/workspace";
import { loadDocs } from "@/lib/docs";

export const dynamic = "force-dynamic";

export default async function Page() {
  return <Workspace docs={await loadDocs()} />;
}
