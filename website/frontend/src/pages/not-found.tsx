import { ButtonLink } from "@/components/ui/button";
import { Card, Empty } from "@/components/ui/card";

export default function NotFoundPage() {
  return (
    <Card className="mx-auto mt-6 max-w-xl">
      <Empty title="This page is not in the ledger" action={<ButtonLink to="/">Back to my expenses</ButtonLink>}>
        The link may be old, or the page was moved.
      </Empty>
    </Card>
  );
}
