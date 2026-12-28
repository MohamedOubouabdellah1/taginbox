import type { Source } from "./connectors/types";
export type Result = {
  state:
    "ok" | "partial" | "expired" | "limited" | "failed" | "busy" | "recent";
  count?: number;
  at?: string;
};
type Row = {
  source: Source;
  id: string;
  status: string;
  synced_at: string | null;
  retry_at: string | null;
};
export async function refresh(
  rows: Row[],
  force: boolean,
  run: (id: string) => Promise<Result>,
) {
  return Promise.all(
    rows.map(async (row) => {
      const report = async (): Promise<Result> => {
        if (row.status !== "active") return { state: "expired" };
        if (row.retry_at && Date.parse(row.retry_at) > Date.now())
          return { state: "limited" };
        if (
          !force &&
          row.synced_at &&
          Date.parse(row.synced_at) > Date.now() - 50000
        )
          return { state: "recent" };
        try {
          return await run(row.id);
        } catch {
          return { state: "failed" };
        }
      };
      return { source: row.source, ...(await report()) };
    }),
  );
}
