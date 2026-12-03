
import { Eye } from "lucide-react";
import StatusBadge from "./StatusBadge";

function ApplicationTable({ applications, onView }) {
  return (
    <div className="table-card">
      <div className="table-scroll">
        <table className="applications-table">
          <thead>
            <tr>
              <th>Application ID</th>
              <th>University</th>
              <th>Course</th>
              <th>Intake</th>
              <th>Submission Date</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>

          <tbody>
            {applications.length > 0 ? (
              applications.map((application) => (
                <tr key={application.id}>
                  <td className="application-number">
                    {application.application_number}
                  </td>

                  <td>{application.university}</td>
                  <td>{application.course}</td>
                  <td>{application.intake}</td>
                  <td>
                    {application.submission_date || "Not submitted"}
                  </td>

                  <td>
                    <StatusBadge
                      status={application.application_status}
                    />
                  </td>

                  <td>
                    <button
                      className="view-button"
                      onClick={() => onView(application)}
                    >
                      <Eye size={16} />
                      View
                    </button>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan="7" className="empty-table">
                  No applications found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default ApplicationTable;
