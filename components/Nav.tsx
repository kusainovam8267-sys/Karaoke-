"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import SyncBadge from "./SyncBadge";

const ITEMS = [
  { href: "/", label: "Треки", icon: "🎵" },
  { href: "/dictionary", label: "Словарь", icon: "📒" },
  { href: "/trainer", label: "Тренажёр", icon: "🎯" },
  { href: "/settings", label: "Настройки", icon: "⚙️" },
];

export default function Nav() {
  const path = usePathname();
  const active = (href: string) => (href === "/" ? path === "/" || path.startsWith("/track") : path.startsWith(href));
  return (
    <nav className="nav">
      <Link href="/" className="brand">
        <span className="brand-dot">♪</span> LyriLingo
      </Link>
      <SyncBadge />
      <div className="nav-items">
        {ITEMS.map((i) => (
          <Link key={i.href} href={i.href} className={`nav-item ${active(i.href) ? "active" : ""}`}>
            <span className="nav-icon" aria-hidden>{i.icon}</span>
            <span>{i.label}</span>
          </Link>
        ))}
      </div>
    </nav>
  );
}
