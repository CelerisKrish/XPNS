import { NotificationsPanel } from "@/components/notifications";
import { Card, PageHeader } from "@/components/ui/card";

/** Every note about your bills, on its own screen: the Alerts tab on phones. */
export default function AlertsPage() {
    return (<div>
      <PageHeader title="Alerts" description="New bills, approvals, payments and bills sent back."/>
      <Card className="overflow-hidden">
        <NotificationsPanel />
      </Card>
    </div>);
}
