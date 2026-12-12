import { useState } from "react";
import { Alert, AlertDescription } from "@/client/components/ui/alert";
import { Button } from "@/client/components/ui/button";
import { Checkbox } from "@/client/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/client/components/ui/dialog";
import { Input } from "@/client/components/ui/input";
import { Label } from "@/client/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/client/components/ui/select";
import { Textarea } from "@/client/components/ui/textarea";
import { messageOf } from "@/client/lib/errors";
import type { Field, FileValue, RecordData } from "@/server/fields";

type Draft = Record<string, string | boolean | File | FileValue | null>;

function toDraft(fields: Field[], data: RecordData): Draft {
  const draft: Draft = {};
  for (const f of fields) {
    const v = data[f.name];
    if (f.type === "boolean") draft[f.name] = v === true;
    else if (f.type === "file") draft[f.name] = (v as FileValue | null) ?? null;
    else if (f.type === "json") draft[f.name] = v === null || v === undefined ? "" : JSON.stringify(v, null, 2);
    else draft[f.name] = v === null || v === undefined ? "" : String(v);
  }
  return draft;
}

/** Adds or edits one record; file fields upload before the record saves. */
export function RecordDialog({
  projectId,
  tableName,
  fields,
  initial,
  refs,
  onSave,
  onClose,
}: {
  projectId: string;
  tableName: string;
  fields: Field[];
  initial: RecordData | null;
  refs: Record<string, Array<{ id: string; label: string }>>;
  onSave: (data: RecordData) => Promise<void>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(fields, initial ?? {}));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (name: string, value: Draft[string]) => setDraft((d) => ({ ...d, [name]: value }));

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const data: RecordData = {};
      for (const f of fields) {
        const v = draft[f.name];
        if (f.type === "file") {
          data[f.name] = (v instanceof File ? await upload(projectId, v) : (v ?? null)) as RecordData[string];
        } else if (f.type === "json") {
          const text = String(v ?? "").trim();
          try {
            data[f.name] = text ? JSON.parse(text) : null;
          } catch {
            throw new Error(`${f.name} isn't valid JSON`);
          }
        } else {
          data[f.name] = v as RecordData[string];
        }
      }
      await onSave(data);
    } catch (cause) {
      setError(messageOf(cause));
      setPending(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{initial ? "Edit record" : `New record in ${tableName}`}</DialogTitle>
        </DialogHeader>
        <form onSubmit={save} className="space-y-4">
          <div className="max-h-[60dvh] space-y-3 overflow-y-auto">
            {fields.map((f) => (
              <FieldInput key={f.name} field={f} value={draft[f.name] ?? null} options={f.ref ? (refs[f.ref] ?? []) : []} onChange={(v) => set(f.name, v)} />
            ))}
          </div>
          {error ? (
            <Alert variant="destructive" data-testid="record-error">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
          <DialogFooter>
            <Button type="submit" data-testid="record-save" pending={pending}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

async function upload(projectId: string, file: File): Promise<FileValue> {
  const form = new FormData();
  form.append("file", file);
  const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}/files`, { method: "POST", body: form });
  const body = (await response.json().catch(() => ({}))) as Partial<FileValue> & { error?: string };
  if (!response.ok || !body.id || !body.name) throw new Error(body.error ?? "The upload failed");
  return { id: body.id, name: body.name };
}

function FieldInput({
  field,
  value,
  options,
  onChange,
}: {
  field: Field;
  value: Draft[string];
  options: Array<{ id: string; label: string }>;
  onChange: (value: Draft[string]) => void;
}) {
  const id = `field-${field.name}`;
  if (field.type === "boolean") {
    return (
      <div className="flex items-center gap-2">
        <Checkbox id={id} data-testid={id} checked={value === true} onCheckedChange={(c) => onChange(c === true)} />
        <Label htmlFor={id}>{field.name}</Label>
      </div>
    );
  }
  let control;
  if (field.type === "file") {
    const current = value && !(value instanceof File) && typeof value === "object" ? value.name : null;
    control = (
      <div className="space-y-1">
        <Input id={id} data-testid={id} type="file" onChange={(e) => onChange(e.target.files?.[0] ?? null)} />
        {current ? <p className="text-xs text-muted-foreground">Current file: {current}</p> : null}
      </div>
    );
  } else if (field.type === "json") {
    control = <Textarea id={id} data-testid={id} rows={4} className="font-mono text-xs" value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />;
  } else if (field.type === "reference") {
    const items = options.map((o) => ({ value: o.id, label: o.label }));
    control = (
      <Select items={items} value={typeof value === "string" && value ? value : null} onValueChange={(v) => onChange(v ?? "")}>
        <SelectTrigger id={id} data-testid={id} className="w-full">
          <SelectValue placeholder={`Pick from ${field.ref ?? "the table"}`} />
        </SelectTrigger>
        <SelectContent>
          {items.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  } else {
    control = (
      <Input
        id={id}
        data-testid={id}
        type={field.type === "number" ? "number" : field.type === "date" ? "date" : "text"}
        step={field.type === "number" ? "any" : undefined}
        value={String(value ?? "")}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  }
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{field.name}</Label>
      {control}
    </div>
  );
}
