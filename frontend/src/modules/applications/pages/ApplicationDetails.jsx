
import { useState } from "react";
import { Search, FileText, Clock, CheckCircle, Plus } from "lucide-react";

import ApplicationTable from "../components/ApplicationTable";

function MyApplications({ onViewApplication, onNewApplication }) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");

  // Temporary sample data.
  // Later, we will replace this with Django API data.
  const [applications] = useState([
    {
      id: 1,
      application_number: "EDU-2026-001",
      university: "University of London",
      course: "MCA",
      intake: "December 2026",
      submission_date: "2026-12-01",
      application_status: "submitted",
    },
    {
      id: 2,
      application_number: "EDU-2026-002",
      university: "University of Manchester",
      course: "MSc Computer Science",
      intake: "January 2027",
      submission_date: null,
      application_status: "draft",
    },
    {
      id: 3,
      application_number: "EDU-2026-003",
      university: "University of Leeds",
      course: "MSc Data Science",
      intake: "September 2027",
      submission_date: "2026-11-28",
      application_status: "under_review",
    },
  ]);

  const filteredApplications = applications.filter((application) => {
    const matchesSearch =
      application.application_number
        .toLowerCase()
        .includes(search.toLowerCase()) ||
      application.university.toLowerCase().includes(search.toLowerCase()) ||
      application.course.toLowerCase().includes(search.toLowerCase());

    const matchesFilter =
      filter === "all" || application.application_status === filter;

    return matchesSearch && matchesFilter;
  });

  const submittedCount = applications.filter(
    (app) => app.application_status === "submitted"
  ).length;

  const pendingCount = applications.filter(
    (app) =>
      app.application_status === "draft" ||
      app.application_status === "under_review"
  ).length;

  const acceptedCount = applications.filter(
    (app) => app.application_status === "accepted"
  ).length;

  return (
    <div className="applications-page">
      <div className="page-heading">
        <div>
          <h1>My Applications</h1>
          <p>Manage and track all your university applications.</p>
        </div>

        <button
          className="primary-button"
          onClick={onNewApplication}
        >
          <Plus size={18} />
          New Application
        </button>
      </div>

      <div className="summary-grid">
        <div className="summary-card">
          <FileText size={25} />
          <div>
            <span>Total Applications</span>
            <h2>{applications.length}</h2>
          </div>
        </div>

        <div className="summary-card">
          <Clock size={25} />
          <div>
            <span>Pending</span>
            <h2>{pendingCount}</h2>
          </div>
        </div>

        <div className="summary-card">
          <CheckCircle size={25} />
          <div>
            <span>Submitted</span>
            <h2>{submittedCount}</h2>
          </div>
        </div>

        <div className="summary-card">
          <CheckCircle size={25} />
          <div>
            <span>Accepted</span>
            <h2>{acceptedCount}</h2>
          </div>
        </div>
      </div>

      <div className="applications-toolbar">
        <div className="search-box">
          <Search size={18} />
          <input
            type="text"
            placeholder="Search application, university or course..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>

        <select
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
        >
          <option value="all">All Applications</option>
          <option value="draft">Draft</option>
          <option value="submitted">Submitted</option>
          <option value="under_review">Under Review</option>
          <option value="accepted">Accepted</option>
          <option value="rejected">Rejected</option>
        </select>
      </div>

      <ApplicationTable
        applications={filteredApplications}
        onView={onViewApplication}
      />
    </div>
  );
}

export default MyApplications;
