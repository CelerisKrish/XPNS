import { DownloadPanel } from "@/components/download-panel";
import { PageHeader } from "@/components/ui/card";

export default function DownloadsPage() {
  return (
    <div>
      <PageHeader eyebrow="Workspace" title="Downloads" description="Your reimbursement form and your expense data." />
      <DownloadPanel />
    </div>
  );
}
