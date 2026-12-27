"use client";

import { useState } from "react";

const PLANS = [
  { value: "free", label: "Free" },
  { value: "light", label: "NEON Light" },
  { value: "glow", label: "NEON Glow" },
] as const;

export default function AdminUserPlan({ userId, current }: { userId: string; current: string }) {
  const [plan, setPlan] = useState(current);
  const [saving, setSaving] = useState(false);

  async function change(next: string) {
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/users/${userId}/plan`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan: next }),
      });
      if (res.ok) setPlan(next);
    } finally {
      setSaving(false);
    }
  }

  return (
    <select
      className="admin-plan-select"
      value={plan}
      disabled={saving}
      onChange={(e) => change(e.target.value)}
    >
      {PLANS.map((p) => (
        <option key={p.value} value={p.value}>{p.label}</option>
      ))}
    </select>
  );
}
