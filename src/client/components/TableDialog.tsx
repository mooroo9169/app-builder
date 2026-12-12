import { Plus, X } from "lucide-react";
import { useState } from "react";
import { Alert, AlertDescription } from "@/client/components/ui/alert";
import { Button } from "@/client/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/client/components/ui/dialog";
import { Input } from "@/client/components/ui/input";
import { Label } from "@/client/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/client/components/ui/select";
import { messageOf } from "@/client/lib/errors";
import type { Field, FieldType } from "@/server/fields";

export const TYPE_LABELS: Record<FieldType, string> = {
  text: "Text",
  number: "Number",
  boolean: "Yes/No",
  date: "Date",
  file: "File",
  reference: "Reference",
  json: "JSON",
};

const TYPE_ITEMS = Object.entries(TYPE_LABELS).map(([value, label]) => ({ value, label }));

/** Creates a table by hand: a name and its typed fields. */
export function TableDialog({
  tableNames,
  onCreate,
  onClose,
}: {
  tableNames: string[];
  onCreate: (input: { name: string; fields: Field[] }) => Promise<void>;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [fields, setFields] = useState<Field[]>([{ name: "", type: "text" }]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const refItems = tableNames.map((t) => ({ value: t, label: t }));

  function update(index: number, change: Partial<Field>) {
    setFields((all) => all.map((f, i) => (i === index ? { ...f, ...change } : f)));
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      await onCreate({
        name,
        fields: fields.map((f) => (f.type === "reference" ? f : { name: f.name, type: f.type })),
      });
    } catch (cause) {
      setError(messageOf(cause));
      setPending(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New table</DialogTitle>
        </DialogHeader>
        <form onSubmit={save} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="table-name">Name</Label>
            <Input id="table-name" data-testid="table-name" value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div className="space-y-2">
            <Label>Fields</Label>
            {fields.map((field, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2">
                <Input
                  aria-label={`Field ${i + 1} name`}
                  data-testid={`field-name-${i}`}
                  className="min-w-0 flex-1"
                  value={field.name}
                  onChange={(e) => update(i, { name: e.target.value })}
                  required
                />
                <Select items={TYPE_ITEMS} value={field.type} onValueChange={(v) => v && update(i, { type: v as FieldType })}>
                  <SelectTrigger data-testid={`field-type-${i}`} aria-label={`Field ${i + 1} type`} className="w-32">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TYPE_ITEMS.map((t) => (
                      <SelectItem key={t.value} value={t.value}>
                        {t.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {field.type === "reference" ? (
                  <Select items={refItems} value={field.ref ?? null} onValueChange={(v) => update(i, { ref: v ?? undefined })}>
                    <SelectTrigger aria-label={`Field ${i + 1} points to`} className="w-36">
                      <SelectValue placeholder="Table" />
                    </SelectTrigger>
                    <SelectContent>
                      {refItems.map((t) => (
                        <SelectItem key={t.value} value={t.value}>
                          {t.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : null}
                {fields.length > 1 ? (
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Remove field ${i + 1}`}
                    onClick={() => setFields((all) => all.filter((_, j) => j !== i))}
                  >
                    <X aria-hidden />
                  </Button>
                ) : null}
              </div>
            ))}
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-testid="add-field"
              onClick={() => setFields((all) => [...all, { name: "", type: "text" }])}
            >
              <Plus aria-hidden />
              Add field
            </Button>
          </div>
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
          <DialogFooter>
            <Button type="submit" data-testid="table-save" pending={pending}>
              Create table
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
