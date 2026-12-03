import DocumentStatusBadge from "./DocumentStatusBadge";

function DocumentTable({ documents = [] }) {
  if (documents.length === 0) {
    return (
      <div className="empty-state">
        <p>No documents available.</p>
      </div>
    );
  }

  return (
    <div className="document-table-wrapper">
      <table className="document-table">
        <thead>
          <tr>
            <th>Document Name</th>
            <th>Category</th>
            <th>Upload Date</th>
            <th>File Size</th>
            <th>Expiry Date</th>
            <th>Status</th>
          </tr>
        </thead>

        <tbody>
          {documents.map((document) => (
            <tr key={document.id}>
              <td>{document.document_name}</td>
              <td>{document.document_category}</td>
              <td>{document.uploaded_at || "—"}</td>
              <td>{document.file_size || "—"}</td>
              <td>{document.expiry_date || "—"}</td>
              <td>
                <DocumentStatusBadge status={document.verification_status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default DocumentTable;