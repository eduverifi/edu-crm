
const statusConfig = {
  draft: {
    label: "Draft",
    className: "badge-draft",
  },
  ready: {
    label: "Ready for Submission",
    className: "badge-ready",
  },
  submitted: {
    label: "Submitted",
    className: "badge-submitted",
  },
  under_review: {
    label: "Under Review",
    className: "badge-review",
  },
  accepted: {
    label: "Accepted",
    className: "badge-accepted",
  },
  rejected: {
    label: "Rejected",
    className: "badge-rejected",
  },
  more_info: {
    label: "More Information Required",
    className: "badge-more-info",
  },
};

function StatusBadge({ status }) {
  const config = statusConfig[status] || {
    label: status || "Unknown",
    className: "badge-draft",
  };

  return (
    <span className={`status-badge ${config.className}`}>
      {config.label}
    </span>
  );
}

export default StatusBadge;
