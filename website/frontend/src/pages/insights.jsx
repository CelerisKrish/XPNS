import { useState } from "react";
import { AdminOnly } from "@/components/admin-only";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, Empty, PageHeader, Stat, StatRow } from "@/components/ui/card";
import { Select } from "@/components/ui/field";
import { AlertIcon, CheckCircleIcon, DownloadIcon, ReceiptIcon, SheetIcon } from "@/components/ui/icons";
import { Money } from "@/components/ui/money";
import { Notice } from "@/components/ui/notice";
import { ListSkeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { ApiError, download, query } from "@/lib/api";
import { formatDate, monthLabel } from "@/lib/format";
import { useApi } from "@/lib/use-api";

const THIS_YEAR = new Date().getFullYear();
const YEARS = ["", String(THIS_YEAR), String(THIS_YEAR - 1), String(THIS_YEAR - 2)];

export default function InsightsPage() {
    return (<AdminOnly>
      <Insights />
    </AdminOnly>);
}

function BreakdownCard({ title, description, rows, emptyText, labelOf, keyOf }) {
    const max = Math.max(1, ...rows.map((r) => Number(r.total_inr)));
    return (<Card className="overflow-hidden">
      <CardHeader title={title} description={description}/>
      {rows.length === 0 ? (<Empty title={emptyText}>Approved and paid bills appear here.</Empty>) : (<div className="divide-y divide-line">
          {rows.map((r) => {
            const pct = Math.max(4, Math.round((Number(r.total_inr) / max) * 100));
            return (<div key={keyOf(r)} className="px-5 py-3.5">
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="truncate font-medium text-foreground">{labelOf(r)}</span>
                  <span className="shrink-0 font-semibold tabular text-foreground">
                    <Money value={r.total_inr}/>
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-sunken">
                  <div className="h-full rounded-full bg-gradient-to-r from-[#2f6bff] to-[#00bfff]" style={{ width: `${pct}%` }}/>
                </div>
                <div className="mt-1.5 flex items-center justify-between text-xs text-muted tabular">
                  <span>{r.bills} {r.bills === 1 ? "bill" : "bills"}</span>
                  <span>GST <Money value={r.gst_inr}/></span>
                </div>
              </div>);
        })}
        </div>)}
    </Card>);
}

function Insights() {
    const toast = useToast();
    const [year, setYear] = useState(String(THIS_YEAR));
    const [downloading, setDownloading] = useState(false);
    const [error, setError] = useState(null);
    const { data, error: loadError } = useApi(`/exports/insights${query({ year: year || undefined })}`);

    async function downloadGstReport() {
        setDownloading(true);
        setError(null);
        try {
            await download(`/exports/gst-report${query({ year: year || undefined })}`, `XPNS-GST-Report-${year || "all"}.csv`);
            toast("Accountant GST report downloaded.");
        }
        catch (err) {
            setError(err instanceof ApiError ? err.message : "Download failed.");
        }
        finally {
            setDownloading(false);
        }
    }

    const totals = data?.totals;

    return (<div>
      <PageHeader title="Insights" description="Approved and paid spending by person, project and month, plus claimable GST for your accountant." actions={<div className="flex flex-wrap items-center gap-2">
            <Select aria-label="Filter year" value={year} onChange={(e) => { setYear(e.target.value); }} className="w-36">
              {YEARS.map((y) => (<option key={y || "all"} value={y}>
                  {y || "All years"}
                </option>))}
            </Select>
            <Button type="button" onClick={() => void downloadGstReport()} busy={downloading}>
              <DownloadIcon width={15} height={15}/>
              Download GST report (.csv)
            </Button>
          </div>}/>

      {loadError ? <div className="mb-4"><Notice tone="error">Could not load insights.</Notice></div> : null}
      {error ? <div className="mb-4"><Notice tone="error">{error}</Notice></div> : null}

      <StatRow>
        <Stat icon={ReceiptIcon} tone="blue" label="Approved & paid" sub={year || "All years"} value={totals ? <Money value={totals.total_inr} animate/> : "–"} foot={totals ? `${totals.bills_count} ${totals.bills_count === 1 ? "bill" : "bills"}` : "Loading…"}/>
        <Stat icon={CheckCircleIcon} tone="green" label="Claimable GST" sub="Valid GSTIN" value={totals ? <Money value={totals.claimable_gst_inr} animate/> : "–"} foot={totals ? `CGST ₹${totals.cgst_inr} · SGST ₹${totals.sgst_inr}` : "Input tax credit"}/>
        <Stat icon={SheetIcon} tone="violet" label="Total GST paid" sub="All GST bills" value={totals ? <Money value={totals.total_gst_inr} animate/> : "–"} foot={totals ? `${totals.gst_bills_count} ${totals.gst_bills_count === 1 ? "bill" : "bills"} · IGST ₹${totals.igst_inr}` : "—"}/>
        <Stat icon={AlertIcon} tone="amber" label="Missing GSTIN" sub="Cannot claim credit" value={totals ? String(totals.missing_gstin_count) : "–"} foot={totals?.missing_gstin_count ? "Check vendor GSTIN before filing" : "All GST bills have valid GSTIN"}/>
      </StatRow>

      {!data ? (<ListSkeleton />) : (<>
          <div className="mb-6 grid gap-6 lg:grid-cols-3">
            <BreakdownCard title="By month" description="Spending over time" rows={data.by_month} emptyText="No monthly data yet" keyOf={(r) => r.month} labelOf={(r) => monthLabel(r.month)}/>
            <BreakdownCard title="By person" description="Team spending" rows={data.by_person} emptyText="No employee data yet" keyOf={(r) => String(r.user_id)} labelOf={(r) => r.full_name}/>
            <BreakdownCard title="By project / client" description="Client & project totals" rows={data.by_project} emptyText="No project data yet" keyOf={(r) => r.project_client} labelOf={(r) => r.project_client}/>
          </div>

          <Card className="overflow-hidden">
            <CardHeader title="GST paid — Accountant report" description="Approved and paid bills with GST amounts or a vendor GSTIN."/>
            {data.gst_bills.length === 0 ? (<Empty title="No GST bills yet">Bills with CGST, SGST, IGST or a GSTIN appear here.</Empty>) : (<div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-line bg-sunken/50 text-xs uppercase tracking-wider text-muted">
                    <tr>
                      <th className="px-4 py-3 font-medium">Date</th>
                      <th className="px-4 py-3 font-medium">Employee</th>
                      <th className="px-4 py-3 font-medium">Vendor</th>
                      <th className="px-4 py-3 font-medium">Invoice</th>
                      <th className="px-4 py-3 font-medium">GSTIN</th>
                      <th className="px-4 py-3 text-right font-medium">CGST</th>
                      <th className="px-4 py-3 text-right font-medium">SGST</th>
                      <th className="px-4 py-3 text-right font-medium">IGST</th>
                      <th className="px-4 py-3 text-right font-medium">Total GST</th>
                      <th className="px-4 py-3 text-right font-medium">Bill Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {data.gst_bills.map((b) => (<tr key={b.id} className="hover:bg-sunken/30">
                        <td className="whitespace-nowrap px-4 py-3 text-muted">{formatDate(b.bill_date)}</td>
                        <td className="px-4 py-3">{b.owner_name}</td>
                        <td className="px-4 py-3 font-medium">{b.paid_to}</td>
                        <td className="px-4 py-3 font-mono text-xs text-muted">{b.invoice_number || "—"}</td>
                        <td className="px-4 py-3 font-mono text-xs">
                          {b.gstin ? (<span className={b.gstin_valid ? "text-success" : "text-warning"}>
                              {b.gstin} {b.gstin_valid ? "✓" : "!"}
                            </span>) : (<span className="text-danger">Missing</span>)}
                        </td>
                        <td className="px-4 py-3 text-right tabular"><Money value={b.cgst}/></td>
                        <td className="px-4 py-3 text-right tabular"><Money value={b.sgst}/></td>
                        <td className="px-4 py-3 text-right tabular"><Money value={b.igst}/></td>
                        <td className="px-4 py-3 text-right font-semibold tabular"><Money value={b.total_gst}/></td>
                        <td className="px-4 py-3 text-right tabular"><Money value={b.amount_inr}/></td>
                      </tr>))}
                  </tbody>
                </table>
              </div>)}
          </Card>
        </>)}
    </div>);
}
