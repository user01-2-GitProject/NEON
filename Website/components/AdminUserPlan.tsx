"use client";

import { useState } from "react";

/** `plans`: the ones in force (app/admin/page.tsx). */
export default function AdminUserPlan({ userId, current, plans }: { userId: string; current: string; plans: { value: string; label: string }[] }) {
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
      {plans.map((p) => (
        <option key={p.value} value={p.value}>{p.label}</option>
      ))}
    </select>
  );
}
