"use client";

import { DownloadPanel } from "@/components/download-panel";
import { PageHeader } from "@/components/ui/card";

export default function DownloadsPage() {
  return (
    <div>
      <PageHeader title="Downloads" description="Your reimbursement form and your expense data." />
      <DownloadPanel />
    </div>
  );
}
