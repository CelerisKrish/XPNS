import { NotificationsPanel } from "@/components/notifications";
import { Card, PageHeader } from "@/components/ui/card";

/** Every note about your bills, on its own screen: the Alerts tab on phones. */
export default function AlertsPage() {
    return (<div className="mx-auto max-w-2xl">
      <PageHeader title="Alerts"/>
      <Card className="overflow-hidden">
        <NotificationsPanel />
      </Card>
    </div>);
}
