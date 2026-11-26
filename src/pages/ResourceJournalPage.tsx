import { useEffect, useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowDown, ArrowUp, ChevronLeft, ChevronRight, History, Loader2, RefreshCw, RotateCcw, Wrench } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Resource, Unit } from "@/hooks/useResources";
import { RESOURCE_TYPES } from "@/hooks/useResources";
import { REGION_NAME_MAP } from "@/components/UkraineMap";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ALL_JOURNAL, matchingResourceIds, journalRange, journalSince, journalDate, JOURNAL_STATUSES } from "@/lib/resource-journal";

async function loadUnits(): Promise<Unit[]> {
  const rows: Unit[] = [];
  for (let start = 0; ; start += 1000) {
    const { data, error } = await supabase.from("units").select("*").order("id").range(start, start + 999);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) return rows;
  }
}

async function loadResources(): Promise<Resource[]> {
  const rows: Resource[] = [];
  for (let start = 0; ; start += 1000) {
    const { data, error } = await supabase.from("resources").select("*").order("id").range(start, start + 999);
    if (error) throw error;
    rows.push(...((data ?? []) as Resource[]));
    if (!data || data.length < 1000) return rows;
  }
}

function JournalSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: { value: string; label: string }[] }) {
  return <div className="space-y-1.5 min-w-0"><Label>{label}</Label><Select value={value} onValueChange={onChange}><SelectTrigger aria-label={label}><SelectValue /></SelectTrigger><SelectContent>{options.map(option => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent></Select></div>;
}

export default function ResourceJournalPage() {
  const [params, setParams] = useSearchParams();
  const region = params.get("region") || ALL_JOURNAL;
  const service = params.get("service") || ALL_JOURNAL;
  const type = params.get("type") || ALL_JOURNAL;
  const rawAction = params.get("action");
  const action = rawAction === "send_to_pto" || rawAction === "return_from_pto" ? rawAction : ALL_JOURNAL;
  const rawPeriod = params.get("period");
  const period = rawPeriod && ["day", "week", "month"].includes(rawPeriod) ? rawPeriod : ALL_JOURNAL;
  const rawSort = params.get("sort");
  const sort = rawSort && ["created_at_desc", "created_at_asc", "action_asc", "action_desc"].includes(rawSort) ? rawSort : "created_at_desc";
  const size = [10, 25, 50].includes(Number(params.get("size"))) ? Number(params.get("size")) : 25;
  const requestedPage = Number(params.get("page"));
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const update = (key: string, value: string) => setParams(current => {
    const next = new URLSearchParams(current);
    if (value === ALL_JOURNAL) next.delete(key); else next.set(key, value);
    if (key !== "page") next.delete("page");
    return next;
  });

  const metadata = useQuery({ queryKey: ["resource-journal-metadata"], queryFn: async () => {
    const [units, resources] = await Promise.all([loadUnits(), loadResources()]);
    return { units, resources };
  }});
  const units = metadata.data?.units ?? [];
  const resources = metadata.data?.resources ?? [];
  const unitMap = useMemo(() => new Map(units.map(unit => [unit.id, unit])), [units]);
  const resourceMap = useMemo(() => new Map(resources.map(resource => [resource.id, resource])), [resources]);
  const hasCategory = region !== ALL_JOURNAL || service !== ALL_JOURNAL || type !== ALL_JOURNAL;
  const ids = useMemo(() => matchingResourceIds(resources, units, region, service, type), [resources, units, region, service, type]);
  const journal = useQuery({
    queryKey: ["resource-journal", region, service, type, action, period, sort, page, size, metadata.dataUpdatedAt],
    enabled: metadata.isSuccess,
    queryFn: async () => {
      if (hasCategory && ids.length === 0) return { rows: [], count: 0, names: new Map<string, string>() };
      const field = sort.startsWith("action") ? "action" : "created_at";
      let query = supabase.from("resource_status_log").select("*", { count: "exact" }).in("action", ["send_to_pto", "return_from_pto"]);
      if (hasCategory) query = query.in("resource_id", ids);
      if (action !== ALL_JOURNAL) query = query.eq("action", action);
      const since = journalSince(period);
      if (since) query = query.gte("created_at", since);
      const { from, to } = journalRange(page, size);
      query = query.order(field, { ascending: sort.endsWith("_asc") });
      if (field !== "created_at") query = query.order("created_at", { ascending: false });
      const { data, error, count } = await query.order("id", { ascending: true }).range(from, to);
      if (error) throw error;
      const userIds = [...new Set((data ?? []).map(row => row.user_id))];
      const names = new Map<string, string>();
      if (userIds.length) {
        const profiles = await supabase.from("profiles").select("id, full_name").in("id", userIds);
        if (profiles.error) throw profiles.error;
        profiles.data?.forEach(profile => names.set(profile.id, profile.full_name));
      }
      return { rows: data ?? [], count: count ?? 0, names };
    },
  });
  const count = journal.data?.count ?? 0;
  const pages = Math.max(1, Math.ceil(count / size));
  useEffect(() => {
    if (journal.isSuccess && page > pages) setParams(current => { const next = new URLSearchParams(current); next.set("page", String(pages)); return next; }, { replace: true });
  }, [journal.isSuccess, page, pages, setParams]);
  const loading = metadata.isPending || journal.isPending;
  const error = metadata.error || journal.error;
  const activeFilters = hasCategory || action !== ALL_JOURNAL || period !== ALL_JOURNAL;
  const refresh = async () => { await metadata.refetch(); await journal.refetch(); };
  const services = [...new Set(["ДСНС", "Поліція", "Нацгвардія", "Швидка допомога", ...units.map(unit => unit.service)])];
  const types = [...new Set([...RESOURCE_TYPES, ...resources.map(resource => resource.type)])];

  return <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-6">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0"><h1 className="text-2xl md:text-3xl font-bold flex items-center gap-2"><History className="h-7 w-7 text-primary shrink-0" />Журнал направлень і повернень</h1><p className="text-muted-foreground mt-1">Технічне обслуговування ресурсів · ПТО</p></div>
      <div className="flex gap-2"><Button variant="outline" asChild><Link to="/resources"><ArrowLeft className="h-4 w-4 mr-2" />Ресурси</Link></Button><Button variant="outline" size="icon" aria-label="Оновити журнал" title="Оновити журнал" disabled={metadata.isFetching || journal.isFetching} onClick={refresh}><RefreshCw className="h-4 w-4" /></Button></div>
    </header>

    <section className="space-y-4 border-y py-4" aria-label="Фільтри журналу">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Дія">
        {[{ value: ALL_JOURNAL, label: "Усі дії", icon: History }, { value: "send_to_pto", label: "Направлення на ПТО", icon: Wrench }, { value: "return_from_pto", label: "Повернення з ПТО", icon: RotateCcw }].map(item => <Button key={item.value} size="sm" variant={action === item.value ? "default" : "outline"} aria-pressed={action === item.value} onClick={() => update("action", item.value)}><item.icon className="h-4 w-4 mr-2" />{item.label}</Button>)}
      </div>
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <JournalSelect label="Область" value={region} onChange={value => update("region", value)} options={[{ value: ALL_JOURNAL, label: "Усі області" }, ...Object.entries(REGION_NAME_MAP).map(([value, label]) => ({ value, label }))]} />
        <JournalSelect label="Служба" value={service} onChange={value => update("service", value)} options={[{ value: ALL_JOURNAL, label: "Усі служби" }, ...services.map(value => ({ value, label: value }))]} />
        <JournalSelect label="Тип ресурсу" value={type} onChange={value => update("type", value)} options={[{ value: ALL_JOURNAL, label: "Усі типи" }, ...types.map(value => ({ value, label: value }))]} />
        <JournalSelect label="Період" value={period} onChange={value => update("period", value)} options={[{ value: ALL_JOURNAL, label: "За весь час" }, { value: "day", label: "Останні 24 години" }, { value: "week", label: "Останні 7 днів" }, { value: "month", label: "Останні 30 днів" }]} />
      </div>
      {activeFilters && <Button size="sm" variant="ghost" onClick={() => setParams(current => { const next = new URLSearchParams(current); ["region", "service", "type", "action", "period", "page"].forEach(key => next.delete(key)); return next; })}><RotateCcw className="h-4 w-4 mr-2" />Скинути фільтри</Button>}
    </section>

    <div className="flex flex-wrap items-end justify-between gap-3"><span className="text-sm text-muted-foreground" role="status">{loading ? "Завантаження…" : error ? "Журнал недоступний" : `Знайдено записів: ${count}`}</span><div className="w-full sm:w-60"><JournalSelect label="Сортування" value={sort} onChange={value => update("sort", value)} options={[{ value: "created_at_desc", label: "Спочатку новіші" }, { value: "created_at_asc", label: "Спочатку старіші" }, { value: "action_asc", label: "Спочатку повернення" }, { value: "action_desc", label: "Спочатку направлення" }]} /></div></div>

    {error ? <div className="py-10 text-center space-y-3" role="alert"><p className="text-destructive">Не вдалося завантажити журнал. Спробуйте ще раз.</p><Button variant="outline" onClick={refresh}>Повторити</Button></div> : loading ? <div className="py-16 flex justify-center"><Loader2 className="h-6 w-6 animate-spin text-primary" aria-label="Завантаження журналу" /></div> : !journal.data?.rows.length ? <div className="py-16 text-center text-muted-foreground">{activeFilters ? "Немає записів за обраними фільтрами." : "Направлень і повернень на ПТО ще немає."}</div> : <Table>
      <TableHeader><TableRow><TableHead aria-sort={sort.startsWith("created_at") ? sort.endsWith("_asc") ? "ascending" : "descending" : "none"}><Button variant="ghost" size="sm" onClick={() => update("sort", sort === "created_at_desc" ? "created_at_asc" : "created_at_desc")}>Дата й час{sort === "created_at_asc" ? <ArrowUp className="ml-2 h-3 w-3" /> : <ArrowDown className="ml-2 h-3 w-3" />}</Button></TableHead><TableHead>Дія</TableHead><TableHead>Ресурс / підрозділ</TableHead><TableHead>Область / служба</TableHead><TableHead>Зміна статусу</TableHead><TableHead>Виконавець</TableHead><TableHead>Примітка</TableHead></TableRow></TableHeader>
      <TableBody>{journal.data.rows.map(row => {
        const resource = resourceMap.get(row.resource_id);
        const unit = resource ? unitMap.get(resource.unit_id) : undefined;
        const sending = row.action === "send_to_pto";
        return <TableRow key={row.id}><TableCell className="whitespace-nowrap text-xs tabular-nums">{journalDate(row.created_at)}</TableCell><TableCell><Badge variant={sending ? "secondary" : "outline"} className="whitespace-nowrap gap-1">{sending ? <Wrench className="h-3 w-3" /> : <RotateCcw className="h-3 w-3" />}{sending ? "Направлено на ПТО" : "Повернено з ПТО"}</Badge></TableCell><TableCell className="min-w-44"><div className="font-medium">{resource?.type ?? "Ресурс видалено"}</div><div className="text-xs text-muted-foreground">{unit ? `${unit.name} · ${unit.city}` : "—"}</div></TableCell><TableCell className="min-w-40"><div>{unit?.region_name ?? "—"}</div><div className="text-xs text-muted-foreground">{unit?.service ?? "—"}</div></TableCell><TableCell className="whitespace-nowrap text-xs">{JOURNAL_STATUSES[row.from_status] ?? "Невідомо"} → {JOURNAL_STATUSES[row.to_status] ?? "Невідомо"}</TableCell><TableCell>{journal.data.names.get(row.user_id) || "Користувач (ПІБ недоступне)"}</TableCell><TableCell className="min-w-36 max-w-xs break-words">{row.note || "—"}</TableCell></TableRow>;
      })}</TableBody>
    </Table>}

    {!error && <footer className="border-t pt-4 flex flex-wrap items-center justify-between gap-4"><div className="flex items-end gap-3"><div className="w-28"><JournalSelect label="На сторінці" value={String(size)} onChange={value => update("size", value)} options={[10, 25, 50].map(value => ({ value: String(value), label: String(value) }))} /></div><span className="text-xs text-muted-foreground pb-3">{count ? `${(page - 1) * size + 1}–${Math.min(page * size, count)} з ${count}` : "0 записів"}</span></div><nav aria-label="Сторінки журналу" className="flex items-center gap-3"><Button size="icon" variant="outline" aria-label="Попередня сторінка" title="Попередня сторінка" disabled={loading || page <= 1} onClick={() => update("page", String(page - 1))}><ChevronLeft className="h-4 w-4" /></Button><span className="text-sm tabular-nums">Сторінка {page} з {pages}</span><Button size="icon" variant="outline" aria-label="Наступна сторінка" title="Наступна сторінка" disabled={loading || page >= pages} onClick={() => update("page", String(page + 1))}><ChevronRight className="h-4 w-4" /></Button></nav></footer>}
  </div>;
}