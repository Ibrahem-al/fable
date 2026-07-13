/**
 * Icon component — INTEGRATOR-OWNED shared UI primitive (scaffold: DONE).
 *
 * Compat note: Obsidian uses Lucide icon ids (ribbon icons, callout
 * --callout-icon, command icons). This registry maps kebab-case Lucide ids to
 * tree-shaken lucide-react components. Modules needing icons NOT in this map
 * should import from 'lucide-react' directly in their own files (keeps this
 * shared file conflict-free); ask the integrator to add ids that must be
 * addressable BY NAME (e.g. from user config).
 */
import type { ComponentType } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  ChevronDown,
  ChevronRight,
  Columns2,
  Command,
  File,
  FilePlus,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Hash,
  Layers,
  LayoutGrid,
  Link,
  List,
  Locate,
  Network,
  PanelLeft,
  PanelRight,
  Pin,
  Plus,
  Rows2,
  Search,
  Settings,
  SquarePen,
  Star,
  Tag,
  Trash2,
  X,
} from 'lucide-react';

interface LucideLikeProps {
  size?: number | string;
  strokeWidth?: number | string;
  className?: string;
}

const ICONS: Record<string, ComponentType<LucideLikeProps>> = {
  'arrow-left': ArrowLeft,
  'arrow-right': ArrowRight,
  'book-open': BookOpen,
  calendar: Calendar,
  'chevron-down': ChevronDown,
  'chevron-right': ChevronRight,
  'columns-2': Columns2,
  command: Command,
  file: File,
  'file-plus': FilePlus,
  'file-text': FileText,
  folder: Folder,
  'folder-open': FolderOpen,
  'folder-plus': FolderPlus,
  hash: Hash,
  layers: Layers,
  'layout-grid': LayoutGrid,
  link: Link,
  list: List,
  locate: Locate,
  network: Network,
  'panel-left': PanelLeft,
  'panel-right': PanelRight,
  pin: Pin,
  plus: Plus,
  'rows-2': Rows2,
  search: Search,
  settings: Settings,
  'square-pen': SquarePen,
  star: Star,
  tag: Tag,
  'trash-2': Trash2,
  x: X,
};

export interface IconProps {
  name: string;
  size?: number;
  className?: string;
}

export function Icon({ name, size = 16, className }: IconProps) {
  const Cmp = ICONS[name] ?? File;
  return <Cmp size={size} strokeWidth={1.75} className={className} />;
}

export function hasIcon(name: string): boolean {
  return name in ICONS;
}
