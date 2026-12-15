import { Download } from "lucide-react";
import { downloadCsv } from "@/lib/csv";
import { cn } from "@/lib/utils";

export function CsvButton({
  filename,
  rows,
  disabled,
  label = "Скачать CSV",
}: {
  filename: string;
  rows: string[][];
  disabled?: boolean;
  label?: string;
}) {
  const empty = rows.length <= 1;
  return (
    <button
      type="button"
      disabled={disabled || empty}
      onClick={() => downloadCsv(filename, rows)}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-lg border border-border bg-panel px-2.5 py-1.5 text-xs text-muted transition hover:border-accent/40 hover:text-foreground",
        "disabled:cursor-not-allowed disabled:opacity-50",
      )}
    >
      <Download className="h-3.5 w-3.5" />
      {label}
    </button>
  );
}
