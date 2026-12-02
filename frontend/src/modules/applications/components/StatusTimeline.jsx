
import { CheckCircle2, Circle } from "lucide-react";

function StatusTimeline({ history = [] }) {
  if (history.length === 0) {
    return (
      <div className="timeline-empty">
        No status history available yet.
      </div>
    );
  }

  return (
    <div className="status-timeline">
      {history.map((item, index) => (
        <div className="timeline-item" key={item.id || index}>
          <div className="timeline-icon">
            <CheckCircle2 size={22} />
          </div>

          <div className="timeline-content">
            <h4>
              {item.new_status.replaceAll("_", " ")}
            </h4>

            <p>
              {item.remarks || "Status updated"}
            </p>

            <span>
              {new Date(item.changed_at).toLocaleString()}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}

export default StatusTimeline;
