import { AppWindow, Blocks, Gamepad2, Layers, Monitor, Server, Terminal, type LucideIcon } from 'lucide-react';

export const CATEGORY_ICONS: Record<string, LucideIcon> = {
  RDP: Monitor,
  LINUX_VPS: Terminal,
  WINDOWS_VPS: AppWindow,
  DEDICATED: Server,
  GAME_SERVER: Gamepad2,
  MINECRAFT: Blocks,
  CUSTOM: Layers,
};

export function CategoryIcon({ category, className }: { category: string; className?: string }) {
  const Icon = CATEGORY_ICONS[category] ?? Server;
  return <Icon className={className} strokeWidth={1.8} aria-hidden="true" />;
}
