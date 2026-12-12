import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { ArrowDown, ArrowUp, ArrowUpDown, Database, Pencil, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { z } from "zod";
import { ConfirmDialog } from "@/client/components/ConfirmDialog";
import { EmptyState } from "@/client/components/EmptyState";
import { ProjectFrame, ProjectNotFound } from "@/client/components/ProjectFrame";
import { RecordDialog } from "@/client/components/RecordDialog";
import { TableDialog, TYPE_LABELS } from "@/client/components/TableDialog";
import { Alert, AlertDescription } from "@/client/components/ui/alert";
import { Button } from "@/client/components/ui/button";
import { Input } from "@/client/components/ui/input";
import { Label } from "@/client/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/client/components/ui/select";
import { Switch } from "@/client/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/client/components/ui/table";
import { messageOf } from "@/client/lib/errors";
import { formatDate } from "@/client/lib/format";
import { displayValue, searchText, type FileValue, type RecordData } from "@/server/fields";
import type { StoredRecord } from "@/server/data";
import { createTable, deleteRecord, deleteTable, getData, saveRecord, setPermissions } from "@/serverFunctions/app";

export const Route = createFileRoute("/projects/$projectId/data")({
  validateSearch: z.object({ table: z.string().max(64).optional() }),
  loaderDeps: ({ search }) => ({ table: search.table }),
  loader: ({ params, deps }) => getData({ data: { projectId: params.projectId, table: deps.table } }),
  head: () => ({ meta: [{ title: "Data" }] }),
  component: DataPage,
});

const ANY = "__any";
type Sort = { key: string; dir: "asc" | "desc" } | null;

function DataPage() {
  const page = Route.useLoaderData();
  const { projectId } = Route.useParams();
  const router = useRouter();
  const navigate = useNavigate({ from: Route.fullPath });
  const [search, setSearch] = useState("");
  const [filterField, setFilterField] = useState<string>(ANY);
  const [filterValue, setFilterValue] = useState("");
  const [sort, setSort] = useState<Sort>(null);
  const [editing, setEditing] = useState<StoredRecord | "new" | null>(null);
  const [deleting, setDeleting] = useState<StoredRecord | null>(null);
  const [deletingTable, setDeletingTable] = useState(false);
  const [creatingTable, setCreatingTable] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const table = page?.tables.find((t) => t.name === page.selected) ?? null;

  const shown = useMemo(() => {
    if (!page || !table) return [];
    const q = search.trim().toLowerCase();
    const fv = filterValue.trim().toLowerCase();
    let rows = page.records.filter((r) => {
      if (q && !searchText(r.data).includes(q) && !(r.createdBy ?? "").includes(q)) return false;
      if (filterField !== ANY && fv && !displayValue(r.data[filterField]).toLowerCase().includes(fv)) return false;
      return true;
    });
    if (sort) {
      const value = (r: StoredRecord) =>
        sort.key === "created_at" ? r.createdAt : sort.key === "updated_at" ? r.updatedAt : r.data[sort.key];
      rows = [...rows].sort((a, b) => {
        const x = value(a);
        const y = value(b);
        const order =
          typeof x === "number" && typeof y === "number"
            ? x - y
            : displayValue(x).localeCompare(displayValue(y), undefined, { numeric: true, sensitivity: "base" });
        return sort.dir === "asc" ? order : -order;
      });
    }
    return rows;
  }, [page, table, search, filterField, filterValue, sort]);

  if (!page) return <ProjectNotFound />;

  async function run(work: () => Promise<unknown>) {
    setPending(true);
    setError(null);
    try {
      await work();
      await router.invalidate();
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setPending(false);
    }
  }

  function toggleSort(key: string) {
    setSort((s) => (s?.key !== key ? { key, dir: "asc" } : s.dir === "asc" ? { key, dir: "desc" } : null));
  }

  function selectTable(name: string) {
    setSearch("");
    setFilterField(ANY);
    setFilterValue("");
    setSort(null);
    void navigate({ search: { table: name } });
  }

  const filterItems = [{ value: ANY, label: "Any field" }, ...(table?.fields.map((f) => ({ value: f.name, label: f.name })) ?? [])];

  return (
    <ProjectFrame
      projectId={projectId}
      name="Data"
      tab="data"
      wide
      actions={
        <Button variant="outline" data-testid="new-table" onClick={() => setCreatingTable(true)}>
          <Plus aria-hidden />
          New table
        </Button>
      }
    >
      {error ? (
        <Alert variant="destructive" data-testid="action-error">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      {page.tables.length === 0 ? (
        <EmptyState icon={Database} title="No tables yet" description="The AI adds the tables an app needs, or create one here." />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1">
            {page.tables.map((t) => (
              <Button
                key={t.id}
                size="sm"
                variant={t.name === page.selected ? "secondary" : "ghost"}
                data-testid="table-tab"
                onClick={() => selectTable(t.name)}
              >
                {t.name}
              </Button>
            ))}
          </div>
          {table ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border bg-card px-4 py-3">
                <div className="flex flex-wrap items-center gap-6">
                  <div className="flex items-center gap-2">
                    <Switch
                      id="perm-read"
                      data-testid="perm-read"
                      checked={table.publicRead}
                      disabled={pending}
                      onCheckedChange={(on) => run(() => setPermissions({ data: { projectId, tableId: table.id, publicRead: on } }))}
                    />
                    <Label htmlFor="perm-read">Visitors can read</Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <Switch
                      id="perm-create"
                      data-testid="perm-create"
                      checked={table.publicCreate}
                      disabled={pending}
                      onCheckedChange={(on) => run(() => setPermissions({ data: { projectId, tableId: table.id, publicCreate: on } }))}
                    />
                    <Label htmlFor="perm-create">Visitors can add records</Label>
                  </div>
                </div>
                <Button size="sm" variant="ghost" onClick={() => setDeletingTable(true)}>
                  <Trash2 aria-hidden />
                  Delete table
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Input
                  data-testid="record-search"
                  aria-label="Search records"
                  placeholder="Search"
                  className="w-48"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <Select items={filterItems} value={filterField} onValueChange={(v) => setFilterField(v ?? ANY)}>
                  <SelectTrigger data-testid="filter-field" aria-label="Filter by field" className="w-36">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {filterItems.map((f) => (
                      <SelectItem key={f.value} value={f.value}>
                        {f.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input
                  data-testid="filter-value"
                  aria-label="Filter value"
                  placeholder="contains…"
                  className="w-40"
                  disabled={filterField === ANY}
                  value={filterValue}
                  onChange={(e) => setFilterValue(e.target.value)}
                />
                <span className="text-sm text-muted-foreground">
                  {shown.length} of {page.records.length}
                </span>
                <Button className="ml-auto" data-testid="add-record" onClick={() => setEditing("new")}>
                  <Plus aria-hidden />
                  Add record
                </Button>
              </div>

              {page.records.length === 0 ? (
                <EmptyState title="No records yet" />
              ) : (
                <div className="overflow-x-auto rounded-lg border border-border bg-card">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        {table.fields.map((f) => (
                          <TableHead key={f.name}>
                            <SortButton label={f.name} hint={TYPE_LABELS[f.type]} testId={`sort-${f.name}`} sort={sort} sortKey={f.name} onClick={toggleSort} />
                          </TableHead>
                        ))}
                        <TableHead>Created by</TableHead>
                        <TableHead>
                          <SortButton label="Created" testId="sort-created_at" sort={sort} sortKey="created_at" onClick={toggleSort} />
                        </TableHead>
                        <TableHead>
                          <SortButton label="Updated" testId="sort-updated_at" sort={sort} sortKey="updated_at" onClick={toggleSort} />
                        </TableHead>
                        <TableHead className="w-20" />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {shown.map((r) => (
                        <TableRow key={r.id} data-testid="record-row">
                          {table.fields.map((f) => (
                            <TableCell key={f.name} className="max-w-64 truncate">
                              <Value type={f.type} value={r.data[f.name]} refs={f.ref ? page.refs[f.ref] : undefined} />
                            </TableCell>
                          ))}
                          <TableCell className="text-muted-foreground">{r.createdBy ?? "Visitor"}</TableCell>
                          <TableCell className="whitespace-nowrap text-muted-foreground">{formatDate(r.createdAt)}</TableCell>
                          <TableCell className="whitespace-nowrap text-muted-foreground">{formatDate(r.updatedAt)}</TableCell>
                          <TableCell>
                            <div className="flex justify-end gap-1">
                              <Button size="icon-sm" variant="ghost" aria-label="Edit" data-testid="record-edit" onClick={() => setEditing(r)}>
                                <Pencil aria-hidden />
                              </Button>
                              <Button size="icon-sm" variant="ghost" aria-label="Delete" data-testid="record-delete" onClick={() => setDeleting(r)}>
                                <Trash2 aria-hidden />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  {shown.length === 0 ? <EmptyState kind="filtered" variant="plain" size="sm" title="No records match" /> : null}
                </div>
              )}
            </>
          ) : null}
        </div>
      )}

      {creatingTable ? (
        <TableDialog
          tableNames={page.tables.map((t) => t.name)}
          onClose={() => setCreatingTable(false)}
          onCreate={async (input) => {
            const { name } = await createTable({ data: { projectId, ...input } });
            setCreatingTable(false);
            selectTable(name);
            await router.invalidate();
          }}
        />
      ) : null}
      {editing && table ? (
        <RecordDialog
          projectId={projectId}
          tableName={table.name}
          fields={table.fields}
          initial={editing === "new" ? null : editing.data}
          refs={page.refs}
          onClose={() => setEditing(null)}
          onSave={async (data: RecordData) => {
            await saveRecord({
              data: { projectId, tableId: table.id, recordId: editing === "new" ? undefined : editing.id, data },
            });
            setEditing(null);
            await router.invalidate();
          }}
        />
      ) : null}
      {deleting && table ? (
        <ConfirmDialog
          title="Delete this record?"
          confirmLabel="Delete"
          destructive
          pending={pending}
          onClose={() => setDeleting(null)}
          onConfirm={() =>
            run(async () => {
              await deleteRecord({ data: { projectId, tableId: table.id, recordId: deleting.id } });
              setDeleting(null);
            })
          }
        />
      ) : null}
      {deletingTable && table ? (
        <ConfirmDialog
          title={`Delete ${table.name}?`}
          confirmLabel="Delete table"
          destructive
          pending={pending}
          onClose={() => setDeletingTable(false)}
          onConfirm={() =>
            run(async () => {
              await deleteTable({ data: { projectId, tableId: table.id } });
              setDeletingTable(false);
              void navigate({ search: {} });
            })
          }
        >
          Its {page.records.length} records are deleted too.
        </ConfirmDialog>
      ) : null}
    </ProjectFrame>
  );
}

function SortButton({
  label,
  hint,
  testId,
  sort,
  sortKey,
  onClick,
}: {
  label: string;
  hint?: string;
  testId: string;
  sort: Sort;
  sortKey: string;
  onClick: (key: string) => void;
}) {
  const Icon = sort?.key !== sortKey ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <button
      type="button"
      data-testid={testId}
      title={hint}
      onClick={() => onClick(sortKey)}
      className="inline-flex items-center gap-1 font-medium text-foreground hover:text-primary"
    >
      {label}
      <Icon className="size-3 text-muted-foreground" aria-hidden />
    </button>
  );
}

function Value({ type, value, refs }: { type: string; value: unknown; refs?: Array<{ id: string; label: string }> }) {
  if (value === null || value === undefined) return <span className="text-muted-foreground">—</span>;
  if (type === "file") {
    const file = value as FileValue;
    return (
      <a data-testid="file-link" href={`/api/files/${encodeURIComponent(file.id)}`} target="_blank" rel="noreferrer" className="text-primary underline-offset-4 hover:underline">
        {file.name}
      </a>
    );
  }
  if (type === "reference") return <>{refs?.find((r) => r.id === value)?.label ?? String(value)}</>;
  return <>{displayValue(value)}</>;
}
