import {
  AudioLines,
  Download,
  Film,
  History,
  ImageUp,
  LayoutGrid,
  Search,
  type LucideIcon,
} from 'lucide-react';
import type { ToolId } from '../lib/storage';

export type TabId = 'preset' | 'photo' | 'bypass' | 'download' | 'catalog' | 'history';

export interface TabItem {
  id: TabId;
  label: string;
  description: string;
  icon: LucideIcon;
}

export const TABS: TabItem[] = [
  {
    id: 'preset',
    label: 'Preset',
    description: 'Cari tautan preset dari video TikTok & YouTube',
    icon: Search,
  },
  {
    id: 'photo',
    label: 'Foto HD',
    description: 'Upscale 2x / 4x dengan penajaman nyata di browser',
    icon: ImageUp,
  },
  {
    id: 'bypass',
    label: 'Bypass HD',
    description: 'Render ulang video 1080p 60FPS anti kompres TikTok',
    icon: Film,
  },
  {
    id: 'download',
    label: 'Download',
    description: 'Video TikTok tanpa watermark dan audio MP3 / WAV',
    icon: Download,
  },
  {
    id: 'catalog',
    label: 'Katalog',
    description: 'Preset kurasi dan simpanan dari scanner',
    icon: LayoutGrid,
  },
  {
    id: 'history',
    label: 'Riwayat',
    description: 'Aktivitas terakhir di semua alat',
    icon: History,
  },
];

export const DEFAULT_TAB: TabId = 'preset';

export function isTabId(value: string): value is TabId {
  return TABS.some((item) => item.id === value);
}

export function tabMeta(id: TabId): TabItem {
  return TABS.find((item) => item.id === id) ?? TABS[0];
}

export interface ToolMeta {
  label: string;
  icon: LucideIcon;
  tab: TabId;
  /** Download sub-mode (audio) when the tool lives inside the Download tab. */
  audio?: boolean;
}

export const TOOL_META: Record<ToolId, ToolMeta> = {
  preset: { label: 'Preset', icon: Search, tab: 'preset' },
  photo: { label: 'Foto HD', icon: ImageUp, tab: 'photo' },
  bypass: { label: 'Bypass HD', icon: Film, tab: 'bypass' },
  video: { label: 'No WM', icon: Download, tab: 'download' },
  audio: { label: 'MP3', icon: AudioLines, tab: 'download', audio: true },
  catalog: { label: 'Katalog', icon: LayoutGrid, tab: 'catalog' },
  history: { label: 'Riwayat', icon: History, tab: 'history' },
};

export function toolMeta(id: ToolId): ToolMeta {
  return TOOL_META[id] ?? TOOL_META.preset;
}
