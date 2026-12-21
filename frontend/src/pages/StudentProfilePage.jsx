import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, CheckCircle2, Circle, Download, Edit3, Eye, Mail, MapPin, Phone } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'

import DocumentPreviewModal from '../components/DocumentPreviewModal'
import { EmptyState, ErrorState, LoadingState } from '../components/Feedback'
import StatusBadge from '../components/StatusBadge'
import { useAuth } from '../context/useAuth'
import { getDocumentDownloadUrl, getDocuments } from '../services/documentService'
import {
  getMyProfile,
  getStudent,
} from '../services/studentService'

const details = [
  ['Personal information', ['title', 'first_name', 'middle_name', 'last_name', 'date_of_birth', 'gender', 'country_of_birth', 'place_of_birth', 'has_taken_english_test']],
  ['Contact information', ['email_address', 'mobile_number', 'telephone_number', 'preferred_contact_method', 'correspondence_address', 'city', 'state', 'postcode', 'country', 'permanent_home_address', 'emergency_contact_name', 'emergency_contact_relationship', 'emergency_contact_phone_number']],
  ['Citizenship & visa', ['applicant_type', 'citizenship_status', 'country_of_citizenship', 'country_of_current_residence', 'current_visa_type', 'visa_grant_number', 'visa_expiry_date']],
]

const labels = {
  title: 'Title',
  first_name: 'First name',
  middle_name: 'Middle name',
  last_name: 'Last name',
  date_of_birth: 'Date of birth',
  gender: 'Gender',
  country_of_birth: 'Country',
  place_of_birth: 'Place of birth',
  email_address: 'Email',
  mobile_number: 'Mobile number',
  telephone_number: 'Telephone',
  preferred_contact_method: 'Preferred contact',
  correspondence_address: 'Correspondence address',
  city: 'City',
  state: 'State / province',
  postcode: 'Postcode',
  country: 'Country',
  permanent_home_address: 'Permanent address',
  emergency_contact_name: 'Emergency contact',
  emergency_contact_relationship: 'Relationship',
  emergency_contact_phone_number: 'Emergency phone',
  applicant_type: 'Applicant classification',
  citizenship_status: 'Citizenship status',
  country_of_citizenship: 'Country of citizenship',
  country_of_current_residence: 'Current residence',
  current_visa_type: 'Visa type',
  visa_grant_number: 'Visa grant number',
  visa_expiry_date: 'Visa expiry date',
  has_taken_english_test: 'Has taken an English test',
}

function InfoSection({ title, student, fields }) {
  return (
    <section className="panel profile-section">
      <div className="panel-heading"><h2>{title}</h2></div>
      <div className="info-grid">
        {fields.map((field) => (
          <div className="info-item" key={field}>
            <span>{labels[field]}</span>
            <strong>
              {student[field] === true
                ? 'Yes'
                : student[field] === false
                  ? 'No'
                  : student[field] || '—'}
            </strong>
          </div>
        ))}
      </div>
    </section>
  )
}

export default function StudentProfilePage() {
  const { id } = useParams()
  const { role, profile } = useAuth()
  const isStudent = role === 'STUDENT'
  const isAgency = role === 'AGENT'
  const studentId = isStudent ? profile?.id : id
  const [student, setStudent] = useState(isStudent ? profile : null)
  const [documents, setDocuments] = useState([])
  const [previewDoc, setPreviewDoc] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!studentId && !isStudent) {
      setLoading(false)
      return
    }
    if (!silent) setLoading(true)
    setError('')
    try {
      const profileData = isStudent ? await getMyProfile() : await getStudent(studentId)
      const resolvedId = profileData?.id || studentId
      const docList = resolvedId ? await getDocuments({ student: resolvedId }) : []
      setStudent(profileData)
      setDocuments(docList)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      if (!silent) setLoading(false)
    }
  }, [studentId, isStudent])

  useEffect(() => {
    load()
  }, [load])

  if (loading) return <LoadingState label="Loading student profile…" />
  if (error) return <ErrorState message={error} onRetry={() => load()} />
  if (!student) {
    return (
      <EmptyState
        title="No linked student profile"
        description="There is no Student profile linked to this account yet."
      />
    )
  }

  const fullName = `${student.first_name} ${student.middle_name || ''} ${student.last_name || ''}`.replace(/\s+/g, ' ').trim()
  const checklist = student.profile_checklist || {}
  const hasIdentityDoc = Boolean(
    checklist.identity ||
      checklist.identity_document ||
      documents.some((doc) => doc.document_category === 'IDENTITY'),
  )
  const hasEducationDoc = Boolean(
    checklist.education ||
      checklist.education_document ||
      documents.some((doc) =>
        doc.document_category === 'EDUCATION' ||
        doc.document_category === 'SECONDARY_EDUCATION' ||
        doc.document_category === 'TERTIARY_EDUCATION',
      ),
  )
  const workflowItems = [
    {
      key: 'personal',
      label: '1. Personal Details',
      done: Boolean(checklist.profile),
      to: isStudent ? '/profile/edit' : null,
      action: checklist.profile ? 'Edit details' : 'Complete details',
    },
    {
      key: 'identity',
      label: '2. Identity Documents',
      done: hasIdentityDoc,
      to: '/documents?category=IDENTITY',
      action: isStudent ? (hasIdentityDoc ? 'View Identity docs' : 'Upload Identity') : 'View & verify Identity',
    },
    {
      key: 'education',
      label: '3. Education Details',
      done: hasEducationDoc,
      to: '/documents?category=EDUCATION',
      action: isStudent ? (hasEducationDoc ? 'View Education docs' : 'Upload Education') : 'View & verify Education',
    },
  ]

  return (
    <div className="page-stack">
      {isAgency && <Link className="back-link" to="/students"><ArrowLeft size={16} /> Back to my students</Link>}
      {role === 'UNIVERSITY' && <Link className="back-link" to="/applications"><ArrowLeft size={16} /> Back to applications</Link>}

      <section className="profile-hero panel">
        <div className="large-avatar">{student.first_name?.slice(0, 1) || 'S'}</div>
        <div className="profile-hero-copy">
          <p className="eyebrow">STUDENT PROFILE · #{student.id}</p>
          <h1>{fullName}</h1>
          <div className="profile-contact">
            {student.email_address && <span><Mail size={15} />{student.email_address}</span>}
            {student.mobile_number && <span><Phone size={15} />{student.mobile_number}</span>}
            {student.country && <span><MapPin size={15} />{student.country}</span>}
          </div>
        </div>
        {isStudent && (
          <Link
            className="primary-button profile-edit"
            to="/profile/edit"
          >
            <Edit3 size={16} /> Edit profile
          </Link>
        )}
      </section>

      <section className="panel profile-section">
        <div className="panel-heading">
          <div>
            <h2>Profile &amp; Document Requirements</h2>
            <p>Students must complete Personal Details and upload Identity and Education documents before applying.</p>
          </div>
        </div>
        <div className="workflow-step-grid">
          {workflowItems.map((item) => (
            <div
              key={item.key}
              className={`workflow-step-card${item.done ? ' is-done' : ''}`}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                <strong>{item.label}</strong>
                {item.done ? <CheckCircle2 size={18} color="#16a34a" /> : <Circle size={18} color="#94a3b8" />}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px' }}>
                <span style={{ color: item.done ? '#166534' : '#64748b', fontWeight: 600 }}>
                  {item.done ? 'Completed' : 'Required'}
                </span>
                {(isStudent || isAgency) && item.to && (
                  <Link className="subtle-link" to={item.to}>
                    {item.action} →
                  </Link>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {details.map(([title, fields]) => (
        <InfoSection key={title} title={title} student={student} fields={fields} />
      ))}

      <section className="panel profile-section">
        <div className="panel-heading">
          <div>
            <h2>Student Documents</h2>
            <p>{documents.length} uploaded file(s)</p>
          </div>
          {(isStudent || isAgency) && (
            <Link className="secondary-button compact-button" to="/documents">
              {isStudent ? 'Manage documents' : 'Review & verify documents'}
            </Link>
          )}
        </div>
        {documents.length ? (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Document</th>
                  <th>Category</th>
                  <th>Uploaded</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {documents.map((doc) => {
                  const uploadedAt = doc.uploaded_at || doc.created_at
                  const formattedDate = uploadedAt
                    ? new Date(uploadedAt).toLocaleDateString('en-US', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })
                    : '—'
                  return (
                  <tr key={doc.id}>
                    <td>
                      <strong>{doc.document_name}</strong>
                      <div style={{ fontSize: '11px', color: '#78859a' }}>
                        {doc.original_filename || 'File'}
                      </div>
                    </td>
                    <td>{doc.document_category}</td>
                    <td>{formattedDate}</td>
                    <td><StatusBadge status={doc.verification_status?.toLowerCase()} /></td>
                    <td>
                      <div className="table-actions" style={{ gap: '8px', flexWrap: 'wrap' }}>
                        <button
                          className="secondary-button compact-button"
                          onClick={() => setPreviewDoc(doc)}
                          type="button"
                        >
                          <Eye size={14} /> View
                        </button>
                        <a
                          className="secondary-button compact-button"
                          href={getDocumentDownloadUrl(doc.id)}
                          rel="noopener noreferrer"
                          target="_blank"
                        >
                          <Download size={14} /> Download
                        </a>
                      </div>
                    </td>
                  </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="section-empty">No documents available for this student.</p>
        )}
      </section>

      <DocumentPreviewModal
        doc={previewDoc}
        categoryName={previewDoc?.document_category || ''}
        onClose={() => setPreviewDoc(null)}
      />
    </div>
  )
}
