/** Types of the admin Settings module. Table data lives in core/store/settings (SET). */
import type { ReactNode } from "react";

/**
 * Field of a settings table as stored in SET.json:
 * key, label, type (text | number | select | area), options, and for tree
 * tables the node types that have the field (missing = every type).
 */
export type SetField = [key: string, label: string, type?: string, options?: string[] | null, levels?: string[] | null];

/** Field prepared for a form (the prototype's fldHtml input). */
export interface FormField {
  k: string;
  n: string;
  t: string;
  o: string[];
  req: boolean;
}

/** Node of a tree table (regions, industries, audit standard, stages). */
export type TreeNode = Record<string, unknown> & {
  id: string;
  p: string | null;
  n: string;
  type: string;
};

/** Tree table column: header, cell, centred (the RACI columns of stages). */
export type TreeCol = [label: string, cell: (n: TreeNode) => ReactNode, center?: boolean];

/** Permission flags of a role on one admin menu item: Read / Create / Update / Delete. */
export type PermKey = "r" | "w" | "u" | "d";
export type Perm = Record<PermKey, boolean>;

/** A field row on the Custom fields page: a protected core field or a custom one. */
export interface FieldRow {
  core: boolean;
  /** Core: "c" + index in the model fields; custom: index in the custom list. */
  ref: string;
  n: string;
  k: string;
  t: string;
  o: string[] | string | null;
  req: boolean;
  tbl: boolean;
}
