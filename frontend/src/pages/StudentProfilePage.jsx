import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, Download, Edit3, Mail, MapPin, Phone } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'

import { EmptyState, ErrorState, LoadingState } from '../components/Feedback'
import StatusBadge from '../components/StatusBadge'
import { useAuth } from '../context/useAuth'
import { getDocumentDownloadUrl, getDocuments } from '../services/documentService'
import {
  getMyProfile,
  getRelatedStudentRecords,
  getStudent,
} from '../services/studentService'

const details = [
  ['Personal information', ['title', 'first_name', 'middle_name', 'last_name', 'date_of_birth', 'gender', 'nationality', 'country_of_birth', 'place_of_birth', 'has_taken_english_test']],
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
  nationality: 'Nationality',
  country_of_birth: 'Country of birth',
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

const relatedSections = [
  ['identity_documents', 'Identity documents', [
    ['document_type', 'Type'], ['issuing_country', 'Issuing country'],
    ['document_number', 'Number'], ['full_name_on_document', 'Name on document'],
    ['date_of_birth_on_document', 'Document birth date'], ['document_issue_date', 'Issue date'],
    ['document_expiry_date', 'Expiry'], ['is_primary_identity_document', 'Primary document'],
  ]],
  ['english_tests', 'English tests', [
    ['english_test_type', 'Test'], ['test_date', 'Date'],
    ['test_registration_reference_number', 'Registration reference'], ['overall_score', 'Overall'],
    ['listening_score', 'Listening'], ['reading_score', 'Reading'], ['writing_score', 'Writing'], ['speaking_score', 'Speaking'],
  ]],
  ['education_records', 'Education history', [
    ['education_level', 'Level'], ['country_of_study', 'Country of study'],
    ['school_name', 'School'], ['institution_name', 'Institution'],
    ['institution_country', 'Institution country'], ['qualification_name', 'Qualification'],
    ['field_of_study', 'Field of study'], ['start_date', 'Start date'],
    ['completed_status', 'Completed'], ['completion_date', 'Completion date'],
    ['grade_percentage_score', 'Percentage / grade'], ['gpa_cgpa_final_grade', 'GPA / final grade'],
  ]],
  ['work_experiences', 'Work experience', [
    ['employer_company_name', 'Employer'], ['job_title', 'Job title'],
    ['country_of_employment', 'Country'], ['employment_type', 'Employment type'],
    ['start_date', 'Start'], ['end_date', 'End'], ['currently_employed', 'Current'],
  ]],
]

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

function RelatedSection({ title, records, fields }) {
  return (
    <section className="panel profile-section">
      <div className="panel-heading"><h2>{title}</h2><span className="result-count">{records.length} records</span></div>
      {!records.length ? (
        <p className="section-empty">No {title.toLowerCase()} have been recorded.</p>
      ) : (
        <div className="related-grid">
          {records.map((record) => (
            <article className="related-card" key={record.id}>
              {fields.map(([field, label]) => (
                <div className="related-value" key={field}>
                  <span>{label}</span><strong>{record[field] === true ? 'Yes' : record[field] === false ? 'No' : record[field] || '—'}</strong>
                </div>
              ))}
            </article>
          ))}
        </div>
      )}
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
  const [related, setRelated] = useState({})
  const [documents, setDocuments] = useState([])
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
      const [relatedData, docList] = await Promise.all([
        resolvedId ? getRelatedStudentRecords(resolvedId) : Promise.resolve({}),
        resolvedId ? getDocuments({ student: resolvedId }) : Promise.resolve([]),
      ])
      setStudent(profileData)
      setRelated(relatedData)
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
        {(isStudent || isAgency) && (
          <Link
            className="primary-button profile-edit"
            to={isStudent ? '/profile/edit' : `/students/${student.id}/edit`}
          >
            <Edit3 size={16} /> Edit profile & records
          </Link>
        )}
      </section>

      {details.map(([title, fields]) => (
        <InfoSection key={title} title={title} student={student} fields={fields} />
      ))}
      {relatedSections.map(([key, title, fields]) => (
        <RelatedSection key={key} title={title} records={related[key] || []} fields={fields} />
      ))}

      <section className="panel profile-section">
        <div className="panel-heading">
          <div>
            <h2>Student Documents</h2>
            <p>{documents.length} uploaded file(s)</p>
          </div>
          {(isStudent || isAgency) && (
            <Link className="secondary-button compact-button" to="/documents">
              Manage documents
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
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {documents.map((doc) => (
                  <tr key={doc.id}>
                    <td>
                      <strong>{doc.document_name}</strong>
                      <div style={{ fontSize: '11px', color: '#78859a' }}>
                        {doc.original_filename || 'File'}
                      </div>
                    </td>
                    <td>{doc.document_category}</td>
                    <td><StatusBadge status={doc.verification_status?.toLowerCase()} /></td>
                    <td>
                      <a
                        className="secondary-button compact-button"
                        href={getDocumentDownloadUrl(doc.id)}
                        rel="noopener noreferrer"
                        target="_blank"
                      >
                        <Download size={14} /> Download
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="section-empty">No documents available for this student.</p>
        )}
      </section>
    </div>
  )
}
