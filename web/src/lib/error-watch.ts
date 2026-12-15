const STORAGE_KEY = "cnc-error-watch";

export type WatchEntry = {
  enabled: boolean;
  label: string;
};

export type WatchMap = Record<string, WatchEntry>;

export function errorWatchKey(standId: number, code: string, channel: number): string {
  return `${standId}|${channel}|${code || "без кода"}`;
}

export function statusWatchKey(standId: number): string {
  return `${standId}|status|Ошибка`;
}

export function isErrorStatus(status?: string | null): boolean {
  return /(ошиб|error|fault|alarm)/i.test(status ?? "");
}

function readMap(): WatchMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as WatchMap;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeMap(map: WatchMap): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
    window.dispatchEvent(new Event("cnc-error-watch"));
  } catch {
    // Вкладка может быть без хранилища. Переключатели тогда живут до перезагрузки.
  }
}

export function readErrorWatch(): WatchMap {
  return readMap();
}

export function isWatched(key: string): boolean {
  const entry = readMap()[key];
  return entry ? entry.enabled : true;
}

export function setWatched(key: string, enabled: boolean, label: string): void {
  const map = readMap();
  map[key] = { enabled, label: label || map[key]?.label || key };
  writeMap(map);
}

export function rememberError(key: string, label: string): void {
  const map = readMap();
  const current = map[key];
  if (current?.label === label) return;
  map[key] = { enabled: current?.enabled ?? true, label };
  writeMap(map);
}
