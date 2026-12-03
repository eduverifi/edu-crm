
import { useCallback, useEffect, useState } from "react";

import "../styles/document-dashboard.css";

import DocumentTable from "../components/DocumentTable";
import DocumentUploadForm from "../components/DocumentUploadForm";

import {
  getDocuments,
  uploadDocument,
} from "../services/documentService";

function DocumentDashboard() {
  const [documents, setDocuments] = useState([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Retrieve documents from Django.
  const loadDocuments = useCallback(async () => {
    setIsLoading(true);

    try {
      const data = await getDocuments();

      // Support both paginated and non-paginated API responses.
      const documentList = Array.isArray(data)
        ? data
        : Array.isArray(data.results)
          ? data.results
          : [];

      setDocuments(documentList);
      setError("");
    } catch (err) {
      setError(err.message || "Unable to retrieve documents.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Load documents when the Dashboard opens.
useEffect(() => {
  let isActive = true;

  getDocuments()
    .then((data) => {
      if (!isActive) return;

      const documentList = Array.isArray(data)
        ? data
        : Array.isArray(data.results)
          ? data.results
          : [];

      setDocuments(documentList);
      setError("");
    })
    .catch((err) => {
      if (isActive) {
        setError(err.message || "Unable to retrieve documents.");
      }
    })
    .finally(() => {
      if (isActive) {
        setIsLoading(false);
      }
    });

  return () => {
    isActive = false;
  };
}, []);

  // Upload a document through the Django API.
  const handleUpload = async (formData) => {
    setIsSubmitting(true);
    setMessage("");
    setError("");

    try {
      await uploadDocument(formData);

      setMessage("Document uploaded successfully.");

      // Refresh the document list after uploading.
      await loadDocuments();
    } catch (err) {
      setError(err.message || "Document upload failed.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Calculate document statistics from actual records.
  const totalDocuments = documents.length;

  const pendingDocuments = documents.filter(
    (doc) => doc.verification_status === "PENDING"
  ).length;

  const verifiedDocuments = documents.filter(
    (doc) => doc.verification_status === "VERIFIED"
  ).length;

  const rejectedDocuments = documents.filter(
    (doc) => doc.verification_status === "REJECTED"
  ).length;

  return (
    <div className="document-dashboard">
      <header className="dashboard-header">
        <div>
          <h1>Document Management</h1>
          <p>Manage and track student admission documents.</p>
        </div>
      </header>

      {message && (
        <p className="dashboard-message">
          {message}
        </p>
      )}

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <section className="document-stats">
        <div className="stat-card">
          <h3>Total Documents</h3>
          <p>{totalDocuments}</p>
        </div>

        <div className="stat-card">
          <h3>Pending</h3>
          <p>{pendingDocuments}</p>
        </div>

        <div className="stat-card">
          <h3>Verified</h3>
          <p>{verifiedDocuments}</p>
        </div>

        <div className="stat-card">
          <h3>Rejected</h3>
          <p>{rejectedDocuments}</p>
        </div>
      </section>

      <section className="dashboard-section">
        <h2>Upload New Document</h2>

        <DocumentUploadForm
          onSubmit={handleUpload}
          isSubmitting={isSubmitting}
        />
      </section>

      <section className="dashboard-section">
        <h2>Student Documents</h2>

        {isLoading ? (
          <p>Loading documents...</p>
        ) : (
          <DocumentTable documents={documents} />
        )}

        <button
          type="button"
          onClick={loadDocuments}
          disabled={isLoading}
        >
          {isLoading ? "Loading..." : "Refresh Documents"}
        </button>
      </section>
    </div>
  );
}

export default DocumentDashboard;
