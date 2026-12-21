import type { ReactNode } from "react";
import type { Tone } from "@/data/types";
import type { ListMode } from "@/core/store/ui";

export type { ListMode };

export interface Column<T> {
  label: string;
  render: (x: T) => ReactNode;
  /** Extra classes for th/td, e.g. "r num" for right-aligned numbers. */
  className?: string;
  /** Plain text of the cell for search and filters (defaults to the rendered text). */
  text?: (x: T) => string;
  /** The cell holds what a person typed (a name, a product): its filter choices are shown as written, never translated. */
  typed?: boolean;
  /** Hide this column in the default detail page "Details" card. */
  hideInDetail?: boolean;
}

/**
 * Configuration of a list with Table / Kanban / Timeline / Calendar modes
 * (the prototype's `list(c)` config). Records that follow the prototype
 * conventions get sensible defaults: id = x.id, date = x.d, start = x.d0,
 * status pill = x.st with tone x.c.
 */
export interface ListConfig<T> {
  /** Unique key: persists view mode, search, filters, sort. */
  key: string;
  items: T[];
  id?: (x: T) => string;
  title: (x: T) => ReactNode;
  /** Plain-text title for search, sort and the timeline (defaults to the rendered title text). */
  titleText?: (x: T) => string;
  /** The title is what a person typed (a company name, a product): the timeline and the calendar show it as written, never translated. */
  titleTyped?: boolean;
  sub?: (x: T) => ReactNode;
  cols: Column<T>[];
  /** Link of a row/card (defaults to /{role}/{view}/{id}). */
  href?: (x: T) => string;
  /** Due/end date "YYYY-MM-DD". */
  date?: (x: T) => string | undefined;
  /** Start date "YYYY-MM-DD" (timeline bars run from start to date). */
  start?: (x: T) => string | undefined;
  /** Date used by the calendar (defaults to date). */
  calDate?: (x: T) => string | undefined;
  dateLabel?: string;
  tone?: (x: T) => Tone | string;
  status?: (x: T) => ReactNode;
  /** Kanban column of an item (defaults to the status text). */
  group?: (x: T) => string;
  /** Fixed Kanban columns, in order (empty ones still show). */
  groups?: string[];
  /** Custom Kanban card. */
  card?: (x: T) => ReactNode;
  /** Key/values shown on the default Kanban card. */
  cardKv?: (x: T) => [string, ReactNode][];
  empty?: ReactNode;
  defaultMode?: ListMode;
  /** Allowed modes (default all four). */
  modes?: ListMode[];
  /** Heading above the toolbar. */
  head?: string;
  /** Extra filters that have no column (shown first in the filter row). `typed`: the choices are what people typed, shown as written. */
  filters?: { k: string; label: string; options: string[]; get: (x: T) => string; typed?: boolean }[];

  /** Default detail page options (see <DetailPage />). */
  detail?: {
    title?: (x: T) => ReactNode;
    kv?: (x: T) => [string, ReactNode][];
    actions?: (x: T) => ReactNode;
    top?: (x: T) => ReactNode;
    extra?: (x: T) => ReactNode;
    side?: (x: T) => ReactNode;
    noActivity?: boolean;
    history?: (x: T) => [string, string][];
  };
}
