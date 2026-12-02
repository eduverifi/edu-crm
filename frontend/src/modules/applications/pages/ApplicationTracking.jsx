
import { ArrowLeft, Clock, CheckCircle2 } from "lucide-react";
import StatusBadge from "../components/StatusBadge";
import StatusTimeline from "../components/StatusTimeline";

function ApplicationTracking({ application, history = [], onBack }) {
  if (!application) {
    return <p>Application not found.</p>;
  }

  return (
    <div className="applications-page">
      <button className="back-button" onClick={onBack}>
        <ArrowLeft size={17} />
        Back to Applications
      </button>

      <div className="page-heading">
        <div>
          <h1>Application Tracking</h1>
          <p>Track your university application progress.</p>
        </div>

        <StatusBadge status={application.application_status} />
      </div>

      <div className="tracking-card">
        <div className="tracking-header">
          <div>
            <span>Application Number</span>
            <h2>{application.application_number}</h2>
          </div>

          <Clock size={28} />
        </div>

        <div className="tracking-details">
          <div>
            <span>University</span>
            <strong>{application.university}</strong>
          </div>

          <div>
            <span>Course</span>
            <strong>{application.course}</strong>
          </div>

          <div>
            <span>Intake</span>
            <strong>{application.intake}</strong>
          </div>
        </div>
      </div>

      <div className="history-card">
        <div className="section-heading">
          <div>
            <h2>Status History</h2>
            <p>Previous updates for this application.</p>
          </div>

          <CheckCircle2 size={24} />
        </div>

        <StatusTimeline history={history} />
      </div>
    </div>
  );
}

export default ApplicationTracking;
