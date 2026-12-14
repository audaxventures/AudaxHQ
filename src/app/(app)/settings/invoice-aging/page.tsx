import { Card } from "@/components/ui/Card";
import { SettingsPanelHeader } from "@/components/settings/SettingsPanelHeader";
import { InvoiceAgingForm } from "@/components/settings/InvoiceAgingForm";
import { ReadyToInvoiceNudgeForm } from "@/components/settings/ReadyToInvoiceNudgeForm";
import { requireOwner } from "@/lib/currentUser";

export default async function InvoiceAgingSettingsPage() {
  const user = await requireOwner();
  const settings = user.business;
  return (
    <div className="space-y-6">
      <Card className="p-6">
        <SettingsPanelHeader
          title="Ready to invoice reminder"
          description="How long a work item can sit in Ready to invoice before Verclara flags it on the Billing page and the dashboard."
        />
        <ReadyToInvoiceNudgeForm days={settings.readyToInvoiceNudgeDays} />
      </Card>
      <Card className="p-6">
        <SettingsPanelHeader
          title="Quote follow-up reminder"
          description="How long a sent quote can go without an answer before Verclara flags it for a follow-up."
        />
        <ReadyToInvoiceNudgeForm kind="quote" days={settings.quoteFollowUpDays} />
      </Card>
      <Card className="p-6">
        <SettingsPanelHeader
          title="Invoice Aging"
          description="The day-count thresholds that split the Invoice Aging view (Revenue report) into brackets, so urgency can be tuned without a code change."
        />
        <InvoiceAgingForm settings={settings} />
      </Card>
    </div>
  );
}
