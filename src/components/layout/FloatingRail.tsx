"use client";

import React from "react";
import {
  Cpu,
  FileSpreadsheet,
  KeyRound,
  LayoutDashboard,
  LineChart,
  LogOut,
  ShieldCheck,
  TableProperties,
} from "lucide-react";
import { hasPermission, ROLE_LABELS } from "@/lib/kpi-engine";
import type { UserProfile } from "@/lib/types";

export type NavTab =
  | "overview"
  | "analytics"
  | "data-entry"
  | "fleet"
  | "data-sheet"
  | "admin";

interface FloatingRailProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  user: UserProfile;
  onOpenPassword: () => void;
  onLogout: () => void;
}

export function FloatingRail({
  activeTab,
  onSelectTab,
  user,
  onOpenPassword,
  onLogout,
}: FloatingRailProps) {
  const navItems: {
    id: NavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    visible: boolean;
  }[] = [
    { id: "overview", label: "Overview", icon: LayoutDashboard, visible: true },
    { id: "analytics", label: "Analytics", icon: LineChart, visible: true },
    {
      id: "data-entry",
      label: "Data Entry",
      icon: TableProperties,
      visible: hasPermission(user.role, "edit"),
    },
    { id: "fleet", label: "Machines", icon: Cpu, visible: true },
    {
      id: "data-sheet",
      label: "Data Sheet",
      icon: FileSpreadsheet,
      visible: hasPermission(user.role, "export"),
    },
    {
      id: "admin",
      label: "Roles & Audit",
      icon: ShieldCheck,
      visible: hasPermission(user.role, "users"),
    },
  ];

  const visibleItems = navItems.filter((item) => item.visible);

  return (
    <>
      {/* Desktop Floating Midnight-Indigo Icon Rail */}
      <aside className="fixed left-4 top-4 bottom-4 z-30 hidden w-[72px] flex-col items-center justify-between rounded-[28px] bg-midnight py-5 text-white shadow-rail md:flex">
        <div className="flex flex-col items-center gap-6">
          <div
            className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/10 font-serif text-2xl italic text-limeAccent ring-1 ring-white/15"
            title="Maintenance Dashboard V21"
          >
            M
          </div>

          <nav className="flex flex-col items-center gap-2.5" aria-label="Main navigation">
            {visibleItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`group relative flex h-11 w-11 items-center justify-center rounded-full transition-all duration-200 ${
                    active
                      ? "bg-white text-midnight shadow-md"
                      : "text-white/65 hover:bg-white/10 hover:text-white"
                  }`}
                  aria-label={item.label}
                >
                  <Icon className="h-5 w-5" />
                  <span className="pointer-events-none absolute left-14 whitespace-nowrap rounded-full bg-midnight px-3 py-1.5 text-xs font-semibold text-white opacity-0 shadow-lg ring-1 ring-white/10 transition-all duration-150 group-hover:translate-x-1 group-hover:opacity-100">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex flex-col items-center gap-2.5">
          {hasPermission(user.role, "password") && (
            <button
              type="button"
              onClick={onOpenPassword}
              className="group relative flex h-10 w-10 items-center justify-center rounded-full text-white/65 transition hover:bg-white/10 hover:text-white"
              aria-label="Change password"
            >
              <KeyRound className="h-4 w-4" />
              <span className="pointer-events-none absolute left-14 whitespace-nowrap rounded-full bg-midnight px-3 py-1.5 text-xs font-semibold text-white opacity-0 shadow-lg ring-1 ring-white/10 transition-all group-hover:translate-x-1 group-hover:opacity-100">
                Change Password
              </span>
            </button>
          )}

          <div
            className="flex h-10 w-10 items-center justify-center rounded-full bg-limeAccent text-xs font-extrabold uppercase text-midnight"
            title={`${user.fullName} (${ROLE_LABELS[user.role]})`}
          >
            {user.fullName.slice(0, 2).toUpperCase()}
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="group relative flex h-10 w-10 items-center justify-center rounded-full text-white/65 transition hover:bg-rose-500/20 hover:text-rose-300"
            aria-label="Sign out"
          >
            <LogOut className="h-4 w-4" />
            <span className="pointer-events-none absolute left-14 whitespace-nowrap rounded-full bg-midnight px-3 py-1.5 text-xs font-semibold text-white opacity-0 shadow-lg ring-1 ring-white/10 transition-all group-hover:translate-x-1 group-hover:opacity-100">
              Sign out
            </span>
          </button>
        </div>
      </aside>

      {/* Mobile Floating Bottom Bar */}
      <nav className="fixed bottom-3 left-3 right-3 z-30 flex items-center justify-around rounded-full bg-midnight px-3 py-2 text-white shadow-rail md:hidden">
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`flex h-10 w-10 items-center justify-center rounded-full transition ${
                active ? "bg-white text-midnight" : "text-white/70"
              }`}
              aria-label={item.label}
            >
              <Icon className="h-5 w-5" />
            </button>
          );
        })}
        <button
          type="button"
          onClick={onLogout}
          className="flex h-10 w-10 items-center justify-center rounded-full text-rose-300"
          aria-label="Sign out"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </nav>
    </>
  );
}
