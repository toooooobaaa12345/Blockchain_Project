export function status(p, now) {
  if (p.executed) return "executed";
  if (p.cancelled) return "cancelled";
  if (now >= p.expiresAt) return "expired";
  if (p.approvalCount < p.approvalsRequired || p.executeAfter === 0n) return "pending";
  return now < p.executeAfter ? "timelocked" : "ready";
}
export function permissions(p, now, account, owner, approved, balance) {
  const s = status(p, now), active = !["executed", "cancelled", "expired"].includes(s);
  return {
    approve: owner && active && !approved,
    revoke: owner && active && approved,
    cancel: owner && s === "timelocked" && account?.toLowerCase() === p.proposer.toLowerCase(),
    execute: owner && s === "ready" && balance >= p.amount,
  };
}
