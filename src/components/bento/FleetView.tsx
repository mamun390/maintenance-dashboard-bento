"use client";

import React, { useState } from "react";
import { motion } from "framer-motion";
import { Camera, Plus, Trash2 } from "lucide-react";
import { hasPermission, statusBadge } from "@/lib/kpi-engine";
import type { MachineWithSummary, UserProfile } from "@/lib/types";

interface FleetViewProps {
  machines: MachineWithSummary[];
  selectedMachineId: number;
  user: UserProfile;
  onSelectMachine: (id: number) => void;
  onCreatedMachine: (id: number) => Promise<void>;
  onDeletedMachine: () => Promise<void>;
  onNotify: (msg: string, tone?: "ok" | "warn" | "err") => void;
}

export function FleetView({
  machines,
  selectedMachineId,
  user,
  onSelectMachine,
  onCreatedMachine,
  onDeletedMachine,
  onNotify,
}: FleetViewProps) {
  const isAdmin = hasPermission(user.role, "addm");
  const [creating, setCreating] = useState(false);

  const handleAddMachine = async () => {
    const k = machines.length + 1;
    const pad = `00${k}`.slice(-3);
    const eq = window.prompt(
      `Add new machine #${k}\n\nEquipment name:`,
      `Blister Machine ${k} (Hoonga)`
    );
    if (!eq || !eq.trim()) return;
    const aid = window.prompt("Asset ID:", `SLPBM${pad} (Blister-${k})`);
    if (!aid || !aid.trim()) return;
    setCreating(true);
    try {
      const res = await fetch("/api/machines", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ equipmentName: eq.trim(), assetId: aid.trim() }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Failed to add machine");
      await onCreatedMachine(json.machine.id);
      onNotify(`Machine "${eq.trim()}" added`, "ok");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Error", "err");
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (e: React.MouseEvent, m: MachineWithSummary) => {
    e.stopPropagation();
    if (!window.confirm(`Delete machine "${m.equipmentName}" (${m.assetId})?`)) return;
    const res = await fetch(`/api/machines/${m.id}`, { method: "DELETE" });
    const json = await res.json();
    if (!res.ok) {
      onNotify(json.error?.message || "Cannot delete machine", "err");
      return;
    }
    await onDeletedMachine();
    onNotify(`Deleted "${m.equipmentName}"`, "warn");
  };

  return (
    <div className="space-y-5">
      <div className="glass-card flex flex-wrap items-center justify-between gap-3 rounded-bento p-5">
        <div>
          <h2 className="text-lg font-bold text-ink">
            Machine Fleet ({machines.length} Active)
          </h2>
          <p className="text-xs text-muted">
            Select any equipment card to inspect its live Bento Overview & Analytics
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            disabled={creating}
            onClick={handleAddMachine}
            className="inline-flex items-center gap-1.5 rounded-full bg-limeAccent px-4 py-2 text-xs font-bold text-midnight transition hover:bg-limeHover"
          >
            <Plus className="h-4 w-4" /> Add Machine
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {machines.map((m, idx) => {
          const selected = m.id === selectedMachineId;
          const badge = statusBadge(m.summary.oeePct, m.oeeTarget, true);
          return (
            <motion.div
              key={m.id}
              whileHover={{ y: -4 }}
              onClick={() => onSelectMachine(m.id)}
              className={`cursor-pointer rounded-bento p-5 transition ${
                selected
                  ? "dark-bento-card ring-2 ring-limeAccent"
                  : "glass-card hover:border-indigoAccent/30"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className={`flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl ${
                      selected ? "bg-white/10" : "bg-slate-100"
                    }`}
                  >
                    {m.photoUrl ? (
                      <img
                        src={m.photoUrl}
                        alt={m.equipmentName}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Camera
                        className={`h-5 w-5 ${
                          selected ? "text-white/50" : "text-slate-400"
                        }`}
                      />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div
                      className={`text-[10px] font-bold uppercase tracking-wider ${
                        selected ? "text-limeAccent" : "text-muted"
                      }`}
                    >
                      #{idx + 1} • {m.assetId || "Asset"}
                    </div>
                    <h3 className="truncate text-sm font-bold">{m.equipmentName}</h3>
                    <p
                      className={`truncate text-[11px] ${
                        selected ? "text-white/65" : "text-muted"
                      }`}
                    >
                      {m.areaLine || m.equipmentType || "Production Line"}
                    </p>
                  </div>
                </div>

                {isAdmin && m.isAdded && (
                  <button
                    type="button"
                    onClick={(e) => handleDelete(e, m)}
                    className={`rounded-full p-1.5 transition ${
                      selected
                        ? "text-rose-300 hover:bg-white/10"
                        : "text-rose-600 hover:bg-rose-50"
                    }`}
                    title="Delete added machine"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>

              <div
                className={`mt-4 grid grid-cols-3 gap-2 rounded-2xl p-3 text-center ${
                  selected ? "bg-white/10" : "bg-slate-50"
                }`}
              >
                <div>
                  <div
                    className={`text-[10px] ${
                      selected ? "text-white/65" : "text-muted"
                    }`}
                  >
                    OEE
                  </div>
                  <div className="text-sm font-extrabold tabular-nums">
                    {m.summary.oeePct}%
                  </div>
                </div>
                <div>
                  <div
                    className={`text-[10px] ${
                      selected ? "text-white/65" : "text-muted"
                    }`}
                  >
                    MTBF
                  </div>
                  <div className="text-sm font-extrabold tabular-nums">
                    {m.summary.mtbfAvg}h
                  </div>
                </div>
                <div>
                  <div
                    className={`text-[10px] ${
                      selected ? "text-white/65" : "text-muted"
                    }`}
                  >
                    Downtime
                  </div>
                  <div className="text-sm font-extrabold tabular-nums">
                    {m.summary.totalDowntimeHrs}h
                  </div>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between text-[11px]">
                <span
                  className={selected ? "text-white/60" : "text-muted"}
                >
                  {m.summary.breakdownsCount} breakdowns
                </span>
                <span
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-bold"
                  style={{
                    backgroundColor: selected
                      ? "rgba(255,255,255,0.12)"
                      : "rgba(15,23,42,0.05)",
                    color: selected ? "#C7E84A" : badge.color,
                  }}
                >
                  {badge.label}
                </span>
              </div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
