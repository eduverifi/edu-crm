
import { useState } from "react";

const categories = [
  { value: "IDENTITY", label: "Identity Document" },
  { value: "ENGLISH_TEST", label: "English Test" },
  { value: "SECONDARY_EDUCATION", label: "Secondary Education" },
  { value: "TERTIARY_EDUCATION", label: "Tertiary Education" },
  { value: "WORK_EXPERIENCE", label: "Work Experience" },
  { value: "SUPPORTING", label: "Supporting Document" },
  { value: "ADDITIONAL_SUPPORTING", label: "Additional Supporting Document" },
  { value: "OTHER", label: "Other" },
];

function DocumentUploadForm({ onSubmit, isSubmitting = false }) {
  const [studentId, setStudentId] = useState("");
  const [applicationId, setApplicationId] = useState("");
  const [documentName, setDocumentName] = useState("");
  const [category, setCategory] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [file, setFile] = useState(null);
  const [error, setError] = useState("");

  const handleSubmit = (event) => {
    event.preventDefault();
    setError("");

    if (!/^[1-9]\d*$/.test(studentId.trim())) {
      setError("Please enter a valid positive Student ID.");
      return;
    }

    if (
      applicationId.trim() &&
      !/^[1-9]\d*$/.test(applicationId.trim())
    ) {
      setError("Please enter a valid positive Application ID.");
      return;
    }

    if (!documentName.trim() || !category || !file) {
      setError("Please fill in all required fields.");
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setError("File size must not exceed 10 MB.");
      return;
    }

    const allowedExtensions = /\.(pdf|jpg|jpeg|png)$/i;

    if (!allowedExtensions.test(file.name)) {
      setError("Only PDF, JPG, JPEG and PNG files are allowed.");
      return;
    }

    const formData = new FormData();

    formData.append("student", studentId.trim());

    if (applicationId.trim()) {
      formData.append("application", applicationId.trim());
    }

    formData.append("document_name", documentName.trim());
    formData.append("document_category", category);
    formData.append("document_file", file);

    if (expiryDate) {
      formData.append("expiry_date", expiryDate);
    }

    if (onSubmit) {
      onSubmit(formData);
    }
  };

  return (
    <form className="document-upload-form" onSubmit={handleSubmit}>
      <div className="form-group">
        <label htmlFor="studentId">Student ID *</label>
        <input
          id="studentId"
          type="number"
          min="1"
          step="1"
          value={studentId}
          onChange={(event) => setStudentId(event.target.value)}
          placeholder="Enter Student ID"
          required
        />
      </div>

      <div className="form-group">
        <label htmlFor="applicationId">Application ID</label>
        <input
          id="applicationId"
          type="number"
          min="1"
          step="1"
          value={applicationId}
          onChange={(event) => setApplicationId(event.target.value)}
          placeholder="Enter Application ID (optional)"
        />
      </div>

      <div className="form-group">
        <label htmlFor="documentName">Document Name *</label>
        <input
          id="documentName"
          type="text"
          value={documentName}
          onChange={(event) => setDocumentName(event.target.value)}
          placeholder="Enter document name"
          required
        />
      </div>

      <div className="form-group">
        <label htmlFor="category">Document Category *</label>
        <select
          id="category"
          value={category}
          onChange={(event) => setCategory(event.target.value)}
          required
        >
          <option value="">Select category</option>
          {categories.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      </div>

      <div className="form-group">
        <label htmlFor="documentFile">Upload Document *</label>
        <input
          id="documentFile"
          type="file"
          accept=".pdf,.jpg,.jpeg,.png"
          onChange={(event) => setFile(event.target.files?.[0] || null)}
          required
        />
        <small>
          Accepted formats: PDF, JPG, JPEG, PNG. Maximum size: 10 MB.
        </small>
      </div>

      <div className="form-group">
        <label htmlFor="expiryDate">Expiry Date</label>
        <input
          id="expiryDate"
          type="date"
          value={expiryDate}
          onChange={(event) => setExpiryDate(event.target.value)}
        />
      </div>

      {error && <p className="form-error">{error}</p>}

      <button type="submit" disabled={isSubmitting}>
        {isSubmitting ? "Uploading..." : "Upload Document"}
      </button>
    </form>
  );
}

export default DocumentUploadForm;
