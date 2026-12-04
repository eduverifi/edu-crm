const statusLabels = {
  pending: "Pending",
  verified: "Verified",
  rejected: "Rejected",
};

function DocumentStatusBadge({ status }) {
  const normalizedStatus = String(status || "pending").toLowerCase();

  const label = statusLabels[normalizedStatus] || normalizedStatus;

  const badgeClass = statusLabels[normalizedStatus]
    ? normalizedStatus
    : "pending";

  return (
    <span className={`status-badge status-${badgeClass}`}>
      {label}
    </span>
  );
}

export default DocumentStatusBadge;