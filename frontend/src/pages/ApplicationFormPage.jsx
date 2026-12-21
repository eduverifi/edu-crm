import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Circle,
  CreditCard,
  Download,
  Eye,
  FileText,
  GraduationCap,
  Paperclip,
  Plus,
  RefreshCw,
  Save,
  Send,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
} from 'lucide-react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'

import DocumentPreviewModal from '../components/DocumentPreviewModal'
import { ErrorState, LoadingState } from '../components/Feedback'
import StatusBadge from '../components/StatusBadge'
import { useAuth } from '../context/useAuth'
import {
  ALLOWED_DOCUMENT_EXTENSIONS,
  categoryLabel,
  getCourseEducationRule,
  MAX_DOCUMENT_BYTES,
  normalizeCategoryKey,
} from '../constants/documentFields'
import {
  createApplication,
  getApplication,
  getApplicationFormOptions,
  getCatalogCourses,
  getCatalogUniversities,
  updateApplication,
  updateApplicationStatus,
} from '../services/applicationService'
import {
  deleteDocument,
  getDocumentDownloadUrl,
  getDocuments,
  replaceDocumentFile,
  uploadDocument,
} from '../services/documentService'
import { getStudents } from '../services/studentService'

const initialValues = {
  student: '',
  application_type: 'New Admission',
  university: '',
  course: '',
  application_number: '',
  intake: '',
  application_status: 'draft',
  submission_method: '',
  external_reference: '',
  notes: '',
}

let nextLocalEduSlot = 1
function createEduSlot(educationLevel = '', recordId = '', documentId = '') {
  nextLocalEduSlot += 1
  return {
    localId: `edu-slot-${nextLocalEduSlot}`,
    educationLevel: educationLevel || '',
    recordId: recordId ? String(recordId) : '',
    documentId: documentId ? String(documentId) : '',
  }
}

function isPdfFile(doc) {
  const filename = String(doc?.original_filename || doc?.document_file || '').toLowerCase()
  return filename.endsWith('.pdf')
}

function findMatchingEduDoc(rec, docs) {
  if (!rec || !docs?.length) return null
  const validEduDocs = docs.filter(
    (d) => normalizeCategoryKey(d.document_category) === 'EDUCATION' && d.verification_status !== 'REJECTED',
  )
  return (
    validEduDocs.find((d) => String(d.education_record) === String(rec.id)) ||
    validEduDocs.find(
      (d) => d.education_level && matchesEducationLevelFilter(d.education_level, rec.education_level),
    ) ||
    null
  )
}

function formatCourseIntake(course) {
  if (!course) return ''
  if (course.intake && String(course.intake).trim()) return String(course.intake).trim()
  if (!course.application_start_date) return ''
  const parsed = new Date(`${course.application_start_date}T00:00:00`)
  if (Number.isNaN(parsed.getTime())) return ''
  return parsed.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
}

function formatDate(value) {
  if (!value) return '—'
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return String(value)
  return parsed.toLocaleDateString('en-US', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

function formatFileSize(bytes) {
  if (!bytes) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function isCourseClosed(course) {
  if (!course) return false
  if (Number(course.seat_available) <= 0) return true
  const todayIso = new Date().toISOString().slice(0, 10)
  if (course.application_start_date && course.application_start_date > todayIso) return true
  return Boolean(course.application_end_date && course.application_end_date < todayIso)
}

function validateFileCandidate(file) {
  if (!file) return 'Please choose a PDF, JPG, JPEG, or PNG file.'
  const ext = file.name.split('.').pop()?.toLowerCase() || ''
  if (!ALLOWED_DOCUMENT_EXTENSIONS.has(ext)) {
    return 'Unsupported file format. Upload a PDF, JPG, JPEG, or PNG file.'
  }
  if (file.size > MAX_DOCUMENT_BYTES) {
    return 'Document file size cannot exceed 10 MB.'
  }
  return ''
}

function scrollToSection(sectionId) {
  const target = document.getElementById(sectionId)
  if (target) {
    target.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
}

function matchesIdentityDocType(doc, typeCode, typeLabel = '', identityRecId = '') {
  if (!doc) return false
  if (identityRecId && doc.identity_record && String(doc.identity_record) === String(identityRecId)) {
    return true
  }
  if (!typeCode) return false
  const rawType = String(doc.identity_type || '').trim().toUpperCase()
  if (rawType && rawType === typeCode.toUpperCase()) return true
  const haystack = `${doc.document_name || ''} ${doc.original_filename || ''}`.toLowerCase()
  const cleanCode = typeCode.toLowerCase().replace(/_/g, ' ')
  const cleanLabel = typeLabel.toLowerCase()
  return (cleanLabel && haystack.includes(cleanLabel)) || haystack.includes(cleanCode)
}

function matchesEducationLevelFilter(recLevel, selectedLevel) {
  if (!selectedLevel) return true
  if (recLevel === selectedLevel) return true
  if (
    (selectedLevel === 'SSLC' || selectedLevel === 'HIGHER_SECONDARY') &&
    recLevel === 'SECONDARY'
  ) {
    return true
  }
  return false
}

export default function ApplicationFormPage() {
  const { id } = useParams()
  const { role } = useAuth()
  const [searchParams] = useSearchParams()
  const isEdit = Boolean(id)
  const navigate = useNavigate()
  const canManageDocumentFiles = role === 'STUDENT'

  const preselectedUniversity = searchParams.get('university') || ''
  const preselectedCourse = searchParams.get('course') || ''
  const preselectedIntake = searchParams.get('intake') || ''

  const [values, setValues] = useState(initialValues)
  const [students, setStudents] = useState([])
  const [universities, setUniversities] = useState([])
  const [courses, setCourses] = useState([])

  // Database-driven options loaded via GET /api/applications/form-options/
  const [formOptions, setFormOptions] = useState({
    identity_document_types: [],
    student_identities: [],
    identity_documents: [],
    education_levels: [],
    current_education_level: '',
    selected_education_level: '',
    education_qualifications: [],
    all_education_records: [],
    dependent_options: {
      institutions: [],
      boards_universities: [],
      specializations: [],
      courses: [],
    },
    supporting_document_types: [],
  })
  const [levelDependentCache, setLevelDependentCache] = useState({})
  const [loadingLevelKey, setLoadingLevelKey] = useState('')

  // Fetched documents for the selected student (Sections 03 & 05)
  const [studentDocs, setStudentDocs] = useState([])

  // Section 02: Personal details fetched read-only from profile
  const [personalForm, setPersonalForm] = useState({
    first_name: '',
    middle_name: '',
    last_name: '',
    date_of_birth: '',
    gender: '',
    email_address: '',
    mobile_number: '',
    correspondence_address: '',
    city: '',
    country: '',
  })

  // Section 03: Identity Verification (DB types & details + inline upload)
  const [selectedIdentityType, setSelectedIdentityType] = useState('')
  const [selectedIdentityRecordId, setSelectedIdentityRecordId] = useState('')
  const [selectedIdentityDocId, setSelectedIdentityDocId] = useState('')
  const [uploadingIdentity, setUploadingIdentity] = useState(false)

  // Section 04: Database-driven Education Details (no PDF uploads)
  const [educationSelections, setEducationSelections] = useState([createEduSlot()])

  // Section 05: Supporting Documents (additional supporting docs + upload/preview/replace)
  const [docFilterTab, setDocFilterTab] = useState('ALL')
  const [supportingSelections, setSupportingSelections] = useState({})
  const [uploadingSlotKey, setUploadingSlotKey] = useState('')

  // Shared document UI state
  const [replacingDocId, setReplacingDocId] = useState(null)
  const [deletingDocId, setDeletingDocId] = useState(null)
  const [previewDoc, setPreviewDoc] = useState(null)

  const [loading, setLoading] = useState(true)
  const [loadingCourses, setLoadingCourses] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [savingMode, setSavingMode] = useState('')
  const [error, setError] = useState('')
  const [statusMessage, setStatusMessage] = useState('')
  const [existingAppId, setExistingAppId] = useState(null)

  const selectedStudent = useMemo(
    () => students.find((item) => String(item.id) === String(values.student)) || null,
    [students, values.student],
  )
  const selectedCourse = useMemo(
    () => courses.find((item) => String(item.course_id) === String(values.course)) || null,
    [courses, values.course],
  )

  const courseRule = useMemo(
    () => getCourseEducationRule(selectedCourse?.qualification_level),
    [selectedCourse],
  )

  const syncPersonalFormFromStudent = useCallback((studentObj) => {
    if (!studentObj) return
    setPersonalForm({
      first_name: studentObj.first_name || '',
      middle_name: studentObj.middle_name || '',
      last_name: studentObj.last_name || '',
      date_of_birth: studentObj.date_of_birth || '',
      gender: studentObj.gender || '',
      email_address: studentObj.email_address || '',
      mobile_number: studentObj.mobile_number || '',
      correspondence_address: studentObj.correspondence_address || '',
      city: studentObj.city || '',
      country: studentObj.country || '',
    })
  }, [])

  const loadDependentOptionsForLevel = useCallback(
    async (studentId, educationLevel) => {
      if (!studentId || !educationLevel) return null
      setLoadingLevelKey(educationLevel)
      try {
        const res = await getApplicationFormOptions({
          student: studentId,
          education_level: educationLevel,
        })
        setLevelDependentCache((prev) => ({
          ...prev,
          [educationLevel]: {
            qualifications: res.education_qualifications || [],
            dependent_options: res.dependent_options || {
              institutions: [],
              boards_universities: [],
              specializations: [],
              courses: [],
            },
          },
        }))
        return res
      } catch {
        return null
      } finally {
        setLoadingLevelKey('')
      }
    },
    [],
  )

  const fetchStudentFormContext = useCallback(
    async (studentId, existingApp = null) => {
      if (!studentId) {
        const baseOpts = await getApplicationFormOptions().catch(() => null)
        if (baseOpts) setFormOptions(baseOpts)
        setStudentDocs([])
        setSelectedIdentityType('')
        setSelectedIdentityRecordId('')
        setSelectedIdentityDocId('')
        setEducationSelections([createEduSlot()])
        setSupportingSelections({})
        setLevelDependentCache({})
        return
      }

      try {
        const [opts, docs] = await Promise.all([
          getApplicationFormOptions({ student: studentId }),
          getDocuments({ student: studentId }),
        ])
        setFormOptions(opts)
        setStudentDocs(docs)

        const allRecords = opts.all_education_records || []
        if (opts.selected_education_level) {
          setLevelDependentCache({
            [opts.selected_education_level]: {
              qualifications: opts.education_qualifications || [],
              dependent_options: opts.dependent_options || {},
            },
          })
        } else {
          setLevelDependentCache({})
        }

        const idTypes = opts.identity_document_types || []
        const detectType = (doc) => {
          if (!doc) return ''
          if (doc.identity_type) return String(doc.identity_type).toUpperCase()
          const match = idTypes.find((t) =>
            matchesIdentityDocType(doc, t.value, t.label),
          )
          return match ? match.value : ''
        }

        if (existingApp) {
          const nextSupport = {}
          let foundIdDocId = ''
          const supportSlots = opts.supporting_document_types || []
          for (const att of existingApp.attachments || []) {
            const docIdStr = String(att.document)
            if (att.category === 'IDENTITY' && !foundIdDocId) {
              foundIdDocId = docIdStr
            } else if (
              att.category !== 'IDENTITY' &&
              normalizeCategoryKey(att.category) !== 'EDUCATION'
            ) {
              if (att.requirement_key && supportSlots.some((s) => s.key === att.requirement_key)) {
                nextSupport[att.requirement_key] = docIdStr
              } else if (att.category === 'SUPPORTING' && !nextSupport.transfer_certificate) {
                nextSupport.transfer_certificate = docIdStr
              } else if (!nextSupport.other_supporting) {
                nextSupport.other_supporting = docIdStr
              }
            }
          }
          const matchedIdDoc = docs.find((d) => String(d.id) === String(foundIdDocId))
          const detectedIdType = detectType(matchedIdDoc) || opts.student_identities?.[0]?.document_type || ''
          const matchedIdentityRec = (opts.student_identities || []).find(
            (r) => !detectedIdType || r.document_type === detectedIdType,
          )
          setSelectedIdentityDocId(foundIdDocId)
          setSelectedIdentityType(detectedIdType)
          setSelectedIdentityRecordId(matchedIdentityRec ? String(matchedIdentityRec.id) : '')
          setSupportingSelections(nextSupport)

          const existingEduIds = existingApp.selected_education_records || []
          const attachedEduDocByRec = new Map()
          for (const att of existingApp.attachments || []) {
            if (att.education_record && normalizeCategoryKey(att.category) === 'EDUCATION') {
              attachedEduDocByRec.set(String(att.education_record), String(att.document))
            }
          }
          if (existingEduIds.length) {
            setEducationSelections(
              existingEduIds.map((recId) => {
                const rec = allRecords.find((r) => String(r.id) === String(recId))
                const docId =
                  attachedEduDocByRec.get(String(recId)) ||
                  findMatchingEduDoc(rec, docs)?.id ||
                  ''
                return createEduSlot(
                  rec?.education_level || opts.current_education_level || '',
                  recId,
                  docId,
                )
              }),
            )
          } else {
            const currentLvl = opts.current_education_level || ''
            const firstMatch =
              allRecords.find((r) => matchesEducationLevelFilter(r.education_level, currentLvl)) ||
              allRecords[0]
            const matchedDoc = findMatchingEduDoc(firstMatch, docs)
            setEducationSelections([
              createEduSlot(currentLvl, firstMatch?.id || '', matchedDoc?.id || ''),
            ])
          }
        } else {
          const validIdDoc =
            docs.find(
              (d) =>
                d.document_category === 'IDENTITY' &&
                d.verification_status !== 'REJECTED' &&
                opts.student_identities?.[0]?.id &&
                String(d.identity_record) === String(opts.student_identities[0].id),
            ) ||
            docs.find(
              (d) => d.document_category === 'IDENTITY' && d.verification_status !== 'REJECTED',
            )
          const detectedIdType =
            detectType(validIdDoc) || opts.student_identities?.[0]?.document_type || ''
          const matchedIdentityRec =
            (opts.student_identities || []).find(
              (r) => validIdDoc?.identity_record && String(r.id) === String(validIdDoc.identity_record),
            ) ||
            (opts.student_identities || []).find(
              (r) => !detectedIdType || r.document_type === detectedIdType,
            )
          setSelectedIdentityDocId(validIdDoc ? String(validIdDoc.id) : '')
          setSelectedIdentityType(detectedIdType)
          setSelectedIdentityRecordId(matchedIdentityRec ? String(matchedIdentityRec.id) : '')
          setSupportingSelections({})

          const currentLvl = opts.current_education_level || ''
          const firstMatch =
            allRecords.find((r) => matchesEducationLevelFilter(r.education_level, currentLvl)) ||
            allRecords[0]
          const matchedDoc = findMatchingEduDoc(firstMatch, docs)
          setEducationSelections([
            createEduSlot(currentLvl, firstMatch?.id || '', matchedDoc?.id || ''),
          ])
        }
      } catch {
        // Keep page responsive even if optional repository prefetch fails
      }
    },
    [],
  )

  useEffect(() => {
    let active = true
    async function loadInitial() {
      setLoading(true)
      setLoadError('')
      try {
        const [studentList, uniList, existing, initialOpts] = await Promise.all([
          getStudents(),
          getCatalogUniversities(),
          isEdit ? getApplication(id) : Promise.resolve(null),
          getApplicationFormOptions().catch(() => null),
        ])
        if (!active) return
        setStudents(studentList)
        setUniversities(uniList)
        if (initialOpts) setFormOptions(initialOpts)

        if (existing) {
          setValues({
            student: String(existing.student || ''),
            application_type: 'New Admission',
            university: String(existing.university || ''),
            course: String(existing.course || ''),
            application_number: existing.application_number || '',
            intake: existing.intake || '',
            application_status: existing.application_status || 'draft',
            submission_method: existing.submission_method || '',
            external_reference: existing.external_reference || '',
            notes: existing.notes || '',
          })
          const matchedStudent = studentList.find((s) => String(s.id) === String(existing.student))
          syncPersonalFormFromStudent(matchedStudent)
          if (existing.university) {
            const courseList = await getCatalogCourses({
              university: existing.university,
              student: existing.student || '',
            })
            if (active) setCourses(courseList)
          }
          if (existing.student && active) {
            await fetchStudentFormContext(existing.student, existing)
          }
        } else {
          const singleStudent = studentList.length === 1 ? studentList[0] : null
          const initialStudentId = singleStudent ? String(singleStudent.id) : ''
          setValues((current) => ({
            ...current,
            student: initialStudentId || current.student,
            university: preselectedUniversity,
            course: preselectedCourse,
            intake: preselectedIntake || current.intake,
          }))
          if (singleStudent) syncPersonalFormFromStudent(singleStudent)
          if (preselectedUniversity) {
            const courseList = await getCatalogCourses({
              university: preselectedUniversity,
              student: initialStudentId,
            })
            if (active) {
              setCourses(courseList)
              if (preselectedCourse) {
                const matched = courseList.find(
                  (c) => String(c.course_id) === String(preselectedCourse),
                )
                const autoIntake = formatCourseIntake(matched)
                if (autoIntake) {
                  setValues((current) => ({ ...current, intake: autoIntake }))
                }
              }
            }
          }
          if (initialStudentId && active) {
            await fetchStudentFormContext(initialStudentId)
          }
        }
      } catch (requestError) {
        if (active) setLoadError(requestError.message)
      } finally {
        if (active) setLoading(false)
      }
    }
    loadInitial()
    return () => {
      active = false
    }
  }, [
    id,
    isEdit,
    preselectedUniversity,
    preselectedCourse,
    preselectedIntake,
    fetchStudentFormContext,
    syncPersonalFormFromStudent,
  ])

  async function handleStudentChange(nextStudentId) {
    setValues((current) => ({ ...current, student: nextStudentId }))
    const foundStudent = students.find((s) => String(s.id) === String(nextStudentId))
    syncPersonalFormFromStudent(foundStudent)
    if (values.university) {
      const courseList = await getCatalogCourses({
        university: values.university,
        student: nextStudentId || '',
      }).catch(() => [])
      setCourses(courseList)
    }
    await fetchStudentFormContext(nextStudentId)
  }

  async function handleUniversityChange(nextUniversity) {
    setValues((current) => ({
      ...current,
      university: nextUniversity,
      course: '',
    }))
    if (!nextUniversity) {
      setCourses([])
      return
    }
    setLoadingCourses(true)
    try {
      const courseList = await getCatalogCourses({
        university: nextUniversity,
        student: values.student || '',
      })
      setCourses(courseList)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoadingCourses(false)
    }
  }

  function handleCourseChange(nextCourseId) {
    const matched = courses.find((c) => String(c.course_id) === String(nextCourseId))
    const nextIntake = formatCourseIntake(matched)
    setValues((current) => ({
      ...current,
      course: nextCourseId,
      intake: nextIntake || current.intake,
    }))
  }

  // Section 03 Identity handlers
  const identityTypesList = useMemo(
    () => formOptions.identity_document_types || [],
    [formOptions.identity_document_types],
  )
  const selectedIdentityTypeMeta = useMemo(
    () => identityTypesList.find((item) => item.value === selectedIdentityType) || null,
    [identityTypesList, selectedIdentityType],
  )

  const studentIdentitiesList = useMemo(
    () => formOptions.student_identities || [],
    [formOptions.student_identities],
  )

  function handleIdentityTypeSelect(nextType) {
    setSelectedIdentityType(nextType)
    setError('')
    if (!nextType) {
      setSelectedIdentityRecordId('')
      return
    }
    const matchingRec = studentIdentitiesList.find((r) => r.document_type === nextType)
    setSelectedIdentityRecordId(matchingRec ? String(matchingRec.id) : '')
    const typeMeta = identityTypesList.find((item) => item.value === nextType)
    const matchedDoc = studentDocs.find(
      (doc) =>
        doc.document_category === 'IDENTITY' &&
        doc.verification_status !== 'REJECTED' &&
        matchesIdentityDocType(doc, nextType, typeMeta?.label || '', matchingRec?.id || ''),
    )
    if (matchedDoc) {
      setSelectedIdentityDocId(String(matchedDoc.id))
    } else if (selectedIdentityDocId) {
      const currentDoc = studentDocs.find((d) => String(d.id) === String(selectedIdentityDocId))
      if (!matchesIdentityDocType(currentDoc, nextType, typeMeta?.label || '', matchingRec?.id || '')) {
        setSelectedIdentityDocId('')
      }
    }
  }

  async function handleIdentityFileUpload(file) {
    if (!values.student) {
      setError('Please select an applicant in Section 01 first.')
      return
    }
    if (!selectedIdentityType) {
      setError('Please select an identity document type in Section 03 first.')
      return
    }
    const fileErr = validateFileCandidate(file)
    if (fileErr) {
      setError(fileErr)
      return
    }
    setUploadingIdentity(true)
    setError('')
    setStatusMessage('')
    const formData = new FormData()
    formData.append('student', values.student)
    formData.append('document_category', 'IDENTITY')
    formData.append('document_name', selectedIdentityTypeMeta?.label || selectedIdentityType)
    formData.append('document_file', file)
    const activeIdentityRecId =
      selectedIdentityRecordId ||
      studentIdentitiesList.find((r) => r.document_type === selectedIdentityType)?.id ||
      ''
    if (activeIdentityRecId) formData.append('identity_record', activeIdentityRecId)
    if (isEdit && id) formData.append('application', id)

    try {
      const created = await uploadDocument(formData)
      setStudentDocs((current) => [created, ...current])
      setSelectedIdentityDocId(String(created.id))
      setStatusMessage(`${selectedIdentityTypeMeta?.label || 'Identity document'} uploaded successfully.`)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setUploadingIdentity(false)
    }
  }

  // Section 04 Database-driven Education handlers
  async function handleEducationLevelChange(localId, nextLevel) {
    setError('')
    let levelData = nextLevel ? levelDependentCache[nextLevel] : null
    if (nextLevel && !levelData && values.student) {
      const fetched = await loadDependentOptionsForLevel(values.student, nextLevel)
      if (fetched) {
        levelData = {
          qualifications: fetched.education_qualifications || [],
          dependent_options: fetched.dependent_options || {},
        }
      }
    }

    const matchingRecords =
      levelData?.qualifications ||
      (formOptions.all_education_records || []).filter((r) =>
        matchesEducationLevelFilter(r.education_level, nextLevel),
      )

    setEducationSelections((current) => {
      const usedOtherIds = new Set(
        current
          .filter((item) => item.localId !== localId && item.recordId)
          .map((item) => String(item.recordId)),
      )
      const firstAvailable = matchingRecords.find((r) => !usedOtherIds.has(String(r.id))) || null
      const matchedDoc = findMatchingEduDoc(firstAvailable, studentDocs)
      return current.map((slot) =>
        slot.localId === localId
          ? {
              ...slot,
              educationLevel: nextLevel,
              recordId: firstAvailable ? String(firstAvailable.id) : '',
              documentId: matchedDoc ? String(matchedDoc.id) : '',
            }
          : slot,
      )
    })
  }

  function handleQualificationRecordSelect(localId, nextRecordId) {
    const rec = (formOptions.all_education_records || []).find(
      (r) => String(r.id) === String(nextRecordId),
    )
    const matchedDoc = findMatchingEduDoc(rec, studentDocs)
    setEducationSelections((current) =>
      current.map((slot) =>
        slot.localId === localId
          ? {
              ...slot,
              recordId: nextRecordId,
              documentId: matchedDoc ? String(matchedDoc.id) : '',
            }
          : slot,
      ),
    )
  }

  function handleSelectEducationDocForSlot(localId, nextDocId) {
    setEducationSelections((current) =>
      current.map((slot) =>
        slot.localId === localId ? { ...slot, documentId: nextDocId } : slot,
      ),
    )
  }

  // Section 05 Supporting Document handlers
  const supportingSlotDefs = useMemo(
    () => formOptions.supporting_document_types || [],
    [formOptions.supporting_document_types],
  )

  async function handleSupportingUpload(slot, file) {
    if (!values.student) {
      setError('Please select an applicant in Section 01 first.')
      return
    }
    const fileErr = validateFileCandidate(file)
    if (fileErr) {
      setError(fileErr)
      return
    }
    setUploadingSlotKey(slot.key)
    setError('')
    setStatusMessage('')
    const formData = new FormData()
    formData.append('student', values.student)
    formData.append('document_category', slot.category)
    formData.append('document_name', slot.title)
    formData.append('document_file', file)
    if (isEdit && id) formData.append('application', id)

    try {
      const created = await uploadDocument(formData)
      setStudentDocs((current) => [created, ...current])
      setSupportingSelections((current) => ({ ...current, [slot.key]: String(created.id) }))
      setStatusMessage(`${slot.title} uploaded successfully.`)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setUploadingSlotKey('')
    }
  }

  // Shared Replace & Remove/Delete document actions (Sections 03 & 05)
  async function handleReplaceDocument(docId, file) {
    if (!file) return
    const fileErr = validateFileCandidate(file)
    if (fileErr) {
      setError(fileErr)
      return
    }
    setReplacingDocId(docId)
    setError('')
    setStatusMessage('')
    try {
      const updated = await replaceDocumentFile(docId, file)
      setStudentDocs((current) =>
        current.map((d) => (String(d.id) === String(docId) ? updated : d)),
      )
      setStatusMessage('Document file replaced successfully.')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setReplacingDocId(null)
    }
  }

  async function handleRemoveOrDeleteDocument(doc, onUnlink) {
    if (!doc) return
    const otherAppIds = (doc.attached_application_ids || []).filter(
      (appId) => !isEdit || String(appId) !== String(id),
    )
    if (otherAppIds.length > 0) {
      onUnlink()
      setStatusMessage(
        'Document removed from this application (original file preserved for existing applications).',
      )
      return
    }
    setDeletingDocId(doc.id)
    setError('')
    setStatusMessage('')
    try {
      await deleteDocument(doc.id)
      setStudentDocs((current) => current.filter((item) => String(item.id) !== String(doc.id)))
      onUnlink()
      setStatusMessage('Uploaded document removed.')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setDeletingDocId(null)
    }
  }

  const visibleSupportingSlots = useMemo(() => {
    if (docFilterTab === 'ALL') return supportingSlotDefs
    return supportingSlotDefs.filter((slot) => slot.tab_group === docFilterTab)
  }, [supportingSlotDefs, docFilterTab])

  const identityDocsList = useMemo(() => {
    const byId = new Map()
    for (const doc of formOptions.identity_documents || []) {
      byId.set(String(doc.id), doc)
    }
    for (const doc of studentDocs) {
      if (doc.document_category === 'IDENTITY') {
        byId.set(String(doc.id), doc)
      }
    }
    return Array.from(byId.values())
  }, [formOptions.identity_documents, studentDocs])
  const selectedIdDocObj = useMemo(
    () => identityDocsList.find((d) => String(d.id) === String(selectedIdentityDocId)) || null,
    [identityDocsList, selectedIdentityDocId],
  )

  const supportingDocsList = useMemo(
    () =>
      studentDocs.filter(
        (d) =>
          d.verification_status !== 'REJECTED' &&
          d.document_category !== 'IDENTITY' &&
          normalizeCategoryKey(d.document_category) !== 'EDUCATION',
      ),
    [studentDocs],
  )

  const allDbEducationRecords = useMemo(
    () => formOptions.all_education_records || [],
    [formOptions.all_education_records],
  )
  const educationLevelOptions = formOptions.education_levels || []

  const completionSummary = useMemo(() => {
    const appDetailsOk = Boolean(values.student && values.university && values.course && values.intake.trim())
    const personalOk = Boolean(
      personalForm.first_name &&
      personalForm.last_name &&
      personalForm.date_of_birth &&
      personalForm.email_address &&
      personalForm.mobile_number,
    )
    const identityOk = Boolean(selectedIdDocObj && selectedIdDocObj.verification_status !== 'REJECTED')

    const selectedEduItems = educationSelections
      .map((slot) => {
        const record = allDbEducationRecords.find((r) => String(r.id) === String(slot.recordId)) || null
        const doc =
          studentDocs.find((d) => String(d.id) === String(slot.documentId)) ||
          findMatchingEduDoc(record, studentDocs)
        return record ? { slot, record, doc } : null
      })
      .filter(Boolean)

    const courseMatchingEduOk = selectedEduItems.some(({ record }) => {
      if (!selectedCourse) return true
      return courseRule.acceptedLevels.includes(record.education_level)
    })
    const eduDetailsOk = selectedEduItems.length > 0 && courseMatchingEduOk

    const supportingAttachedDocs = supportingSlotDefs
      .map((slot) => {
        const docId = supportingSelections[slot.key]
        const doc = studentDocs.find((d) => String(d.id) === String(docId))
        return doc && doc.verification_status !== 'REJECTED' ? { slot, doc } : null
      })
      .filter(Boolean)

    const checks = [appDetailsOk, personalOk, identityOk, eduDetailsOk]
    const percentage = Math.round((checks.filter(Boolean).length / checks.length) * 100)

    return {
      appDetailsOk,
      personalOk,
      identityOk,
      eduDetailsOk,
      selectedEduItems,
      supportingAttachedDocs,
      percentage,
    }
  }, [
    values,
    personalForm,
    selectedIdDocObj,
    educationSelections,
    allDbEducationRecords,
    selectedCourse,
    courseRule,
    supportingSlotDefs,
    supportingSelections,
    studentDocs,
  ])

  function buildAttachmentPayloadItems() {
    const itemsMap = new Map()
    if (selectedIdDocObj && selectedIdDocObj.verification_status !== 'REJECTED') {
      itemsMap.set(String(selectedIdDocObj.id), {
        document_id: Number(selectedIdDocObj.id),
        requirement_key: 'identity_proof',
      })
    }
    for (const slot of educationSelections) {
      const record = allDbEducationRecords.find((r) => String(r.id) === String(slot.recordId)) || null
      const doc =
        studentDocs.find((d) => String(d.id) === String(slot.documentId)) ||
        findMatchingEduDoc(record, studentDocs)
      if (!doc || doc.verification_status === 'REJECTED') continue
      itemsMap.set(String(doc.id), {
        document_id: Number(doc.id),
        requirement_key: record?.education_level ? record.education_level.toLowerCase() : 'education',
        ...(record?.id ? { education_record_id: Number(record.id) } : {}),
      })
    }
    for (const slot of supportingSlotDefs) {
      const docId = supportingSelections[slot.key]
      if (!docId) continue
      const doc = studentDocs.find((d) => String(d.id) === String(docId))
      if (!doc || doc.verification_status === 'REJECTED') continue
      itemsMap.set(String(doc.id), {
        document_id: Number(doc.id),
        requirement_key: slot.key,
      })
    }
    return Array.from(itemsMap.values())
  }

  async function saveApplication(submitAfterSave = false) {
    setError('')
    setStatusMessage('')
    setExistingAppId(null)

    if (!values.student || !values.university || !values.course || !values.intake.trim()) {
      setError('Please select the Applicant, University, Course, and Intake in Section 01.')
      scrollToSection('sec-app-details')
      return
    }
    if (!isEdit && isCourseClosed(selectedCourse)) {
      setError('Selected course is full or past its application deadline.')
      return
    }
    if (
      !isEdit &&
      selectedCourse?.applied_intakes?.some(
        (existingIntake) => existingIntake.trim().toLowerCase() === values.intake.trim().toLowerCase(),
      )
    ) {
      setError(
        `This student already has an application for ${selectedCourse.course_name} (${values.intake.trim()}).`,
      )
      return
    }

    if (!selectedIdentityDocId) {
      setError('Please select and upload an Identity Document in Section 03 before saving.')
      scrollToSection('sec-identity')
      return
    }

    if (submitAfterSave) {
      if (!completionSummary.identityOk) {
        setError('Please upload a valid Identity Document in Section 03 before submitting.')
        scrollToSection('sec-identity')
        return
      }
      if (!completionSummary.selectedEduItems.length) {
        setError(
          `Please select an education level and qualification in Section 04 (${courseRule.requiredLabel}).`,
        )
        scrollToSection('sec-education-details')
        return
      }
      if (!completionSummary.eduDetailsOk) {
        setError(
          `Selected education qualification does not meet ${selectedCourse?.course_name || 'this course'} (${courseRule.requiredLabel}).`,
        )
        scrollToSection('sec-education-details')
        return
      }
    }

    setSavingMode(submitAfterSave ? 'submit' : 'draft')
    const attachmentItems = buildAttachmentPayloadItems()
    const selectedEduRecordIds = [
      ...new Set(
        educationSelections
          .map((slot) => (slot.recordId ? Number(slot.recordId) : null))
          .filter(Boolean),
      ),
    ]

    const payload = {
      student: Number(values.student),
      university: Number(values.university),
      course: Number(values.course),
      intake: values.intake.trim(),
      notes: values.notes,
      selected_education_ids: selectedEduRecordIds,
      attachment_items: attachmentItems,
    }
    if (!isEdit) {
      payload.application_status = 'draft'
    } else {
      payload.submission_method = values.submission_method
      payload.external_reference = values.external_reference
    }

    try {
      const saved = isEdit
        ? await updateApplication(id, payload)
        : await createApplication(payload)

      if (submitAfterSave) {
        try {
          await updateApplicationStatus(saved.id, {
            new_status: 'submitted',
            remarks: 'Submitted via integrated Student Application.',
          })
        } catch (submitError) {
          navigate(`/applications/${saved.id}`, {
            replace: true,
            state: { submitNotice: submitError.message },
          })
          return
        }
      }

      navigate(`/applications/${saved.id}`)
    } catch (requestError) {
      setError(requestError.message)
      const dupId = requestError.payload?.existing_application_id
      const resolvedDupId = Array.isArray(dupId) ? dupId[0] : dupId
      if (resolvedDupId) setExistingAppId(resolvedDupId)
    } finally {
      setSavingMode('')
    }
  }

  if (loading) return <LoadingState label="Loading application workspace…" />
  if (loadError) return <ErrorState message={loadError} />

  const isLockedAfterSubmit =
    isEdit && !['draft', 'ready', 'more_info'].includes(values.application_status)

  const ringRadius = 40
  const ringCircumference = 2 * Math.PI * ringRadius
  const ringOffset = ringCircumference * (1 - completionSummary.percentage / 100)

  const eduReviewSummaryText = completionSummary.selectedEduItems.length
    ? completionSummary.selectedEduItems
        .map(({ record }) => record.qualification_name || record.education_level_label)
        .filter(Boolean)
        .join(', ')
    : ''

  return (
    <div className="page-stack form-container">
      <Link className="back-link" to={isEdit ? `/applications/${id}` : '/applications'}>
        <ArrowLeft size={16} /> Back
      </Link>

      <section className="page-heading">
        <div>
          <p className="eyebrow">STUDENT APPLICATION</p>
          <h1>{isEdit ? `Edit ${values.application_number || 'Application'}` : 'Student Application'}</h1>
          <p className="muted-copy">
            Loads identity options, student academic levels, and qualifications dynamically from the database.
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <StatusBadge status={values.application_status || 'draft'} />
          <span className="doc-count-pill">{completionSummary.percentage}% Complete</span>
        </div>
      </section>

      <div className="step-progress" aria-label={`Application completion ${completionSummary.percentage}%`}>
        <span style={{ width: `${completionSummary.percentage}%` }} />
      </div>

      {error && (
        <div className="inline-error" role="alert">
          <span>{error}</span>
          {existingAppId && (
            <div style={{ marginTop: '6px' }}>
              <Link className="secondary-button compact-button" to={`/applications/${existingAppId}`}>
                Open existing application
              </Link>
            </div>
          )}
        </div>
      )}

      {statusMessage && (
        <div className="feedback-card" role="status">
          <CheckCircle2 size={18} />
          <span>{statusMessage}</span>
        </div>
      )}

      {isLockedAfterSubmit && (
        <div className="feedback-card" role="status">
          <AlertCircle size={18} />
          <span>
            Core fields are locked because this application is already{' '}
            <strong>{values.application_status}</strong>.
          </span>
        </div>
      )}

      <div className="app-form-sections">
        {/* 01. Application Details (unchanged) */}
        <section className="panel app-section-card" id="sec-app-details">
          <div className="app-section-head">
            <div className="app-section-title">
              <span className="app-section-icon is-blue">
                <FileText size={18} />
              </span>
              <div>
                <h3>01. Application Details</h3>
                <p>Select applicant, university, course, and intake. Course requirements update dynamically.</p>
              </div>
            </div>
            <span className={`status-badge ${completionSummary.appDetailsOk ? 'status-verified' : 'status-pending'}`}>
              {completionSummary.appDetailsOk ? 'Ready' : 'Required'}
            </span>
          </div>

          <div className="form-grid">
            <label className="form-field" htmlFor="app-student">
              <span>
                Applicant / Student <b>*</b>
              </span>
              <select
                id="app-student"
                disabled={isLockedAfterSubmit || isEdit}
                required
                value={values.student}
                onChange={(e) => handleStudentChange(e.target.value)}
              >
                <option value="">Choose linked student</option>
                {students.map((student) => (
                  <option key={student.id} value={student.id}>
                    {[student.first_name, student.last_name].filter(Boolean).join(' ')} (#{student.id})
                  </option>
                ))}
              </select>
            </label>

            <label className="form-field" htmlFor="app-type">
              <span>Application Type</span>
              <select
                id="app-type"
                disabled={isLockedAfterSubmit}
                value={values.application_type}
                onChange={(e) => setValues((c) => ({ ...c, application_type: e.target.value }))}
              >
                <option value="New Admission">New Admission</option>
                <option value="Course Transfer">Course Transfer</option>
                <option value="Re-Application">Re-Application</option>
              </select>
            </label>

            <label className="form-field" htmlFor="app-university">
              <span>
                University <b>*</b>
              </span>
              <select
                id="app-university"
                disabled={isLockedAfterSubmit}
                required
                value={values.university}
                onChange={(e) => handleUniversityChange(e.target.value)}
              >
                <option value="">Choose university</option>
                {universities.map((uni) => (
                  <option key={uni.id} value={uni.id}>
                    {uni.name}
                    {uni.country ? ` (${uni.country})` : ''}
                  </option>
                ))}
              </select>
            </label>

            <label className="form-field" htmlFor="app-course">
              <span>
                Course <b>*</b>
              </span>
              <select
                id="app-course"
                disabled={!values.university || loadingCourses || isLockedAfterSubmit}
                required
                value={values.course}
                onChange={(e) => handleCourseChange(e.target.value)}
              >
                <option value="">
                  {loadingCourses
                    ? 'Loading courses…'
                    : !values.university
                      ? 'Choose university first'
                      : 'Choose course'}
                </option>
                {courses.map((course) => (
                  <option
                    key={course.course_id}
                    value={course.course_id}
                    disabled={!isEdit && !course.is_open}
                  >
                    {course.course_name}
                    {course.qualification_level ? ` (${course.qualification_level})` : ''}
                    {!course.is_open ? ` — ${course.closed_reason || 'Closed'}` : ''}
                  </option>
                ))}
              </select>
            </label>

            <label className="form-field" htmlFor="app-intake">
              <span>
                Intake <b>*</b>
              </span>
              <input
                id="app-intake"
                disabled={isLockedAfterSubmit}
                placeholder="e.g. September 2026"
                required
                value={values.intake}
                onChange={(e) => setValues((c) => ({ ...c, intake: e.target.value }))}
              />
            </label>

            <label className="form-field" htmlFor="app-notes">
              <span>Application Notes</span>
              <input
                id="app-notes"
                placeholder="Optional note or special instruction"
                value={values.notes}
                onChange={(e) => setValues((c) => ({ ...c, notes: e.target.value }))}
              />
            </label>
          </div>
        </section>

        {/* 02. Personal Details (unchanged) */}
        <section className="panel app-section-card" id="sec-personal-details">
          <div className="app-section-head">
            <div className="app-section-title">
              <span className="app-section-icon is-green">
                <UserCheck size={18} />
              </span>
              <div>
                <h3>02. Personal Details</h3>
                <p>
                  {role === 'STUDENT'
                    ? 'Fetched directly from your student profile without creating duplicates.'
                    : 'Fetched directly from the selected student profile (read-only — editable by student only).'}
                </p>
              </div>
            </div>
            <span className={`status-badge ${completionSummary.personalOk ? 'status-verified' : 'status-pending'}`}>
              {completionSummary.personalOk ? 'Complete' : 'Incomplete'}
            </span>
          </div>

          {!selectedStudent ? (
            <p className="section-empty">Select an applicant in Section 01 to fetch personal details.</p>
          ) : (
            <div className="info-grid">
              {[
                ['Full Name *', [personalForm.first_name, personalForm.middle_name, personalForm.last_name].filter(Boolean).join(' ')],
                ['Date of Birth *', formatDate(personalForm.date_of_birth)],
                ['Gender *', personalForm.gender],
                ['Email *', personalForm.email_address],
                ['Phone Number *', personalForm.mobile_number],
                ['Address', [personalForm.correspondence_address, personalForm.city, personalForm.country].filter(Boolean).join(', ')],
              ].map(([label, val]) => (
                <div className="info-item" key={label}>
                  <span>{label}</span>
                  <strong>{val || '—'}</strong>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 03. Identity Verification (DB types dropdown + file upload) */}
        <section className="panel app-section-card" id="sec-identity">
          <div className="app-section-head">
            <div className="app-section-title">
              <span className="app-section-icon is-blue">
                <ShieldCheck size={18} />
              </span>
              <div>
                <h3>03. Identity Verification</h3>
                <p>Select an identity document type from the database and upload or attach a clear copy.</p>
              </div>
            </div>
            <StatusBadge
              status={
                selectedIdDocObj?.verification_status?.toLowerCase() ||
                (completionSummary.identityOk ? 'verified' : 'pending')
              }
            />
          </div>

          {!selectedStudent ? (
            <p className="section-empty">Select an applicant first to load identity document options.</p>
          ) : (
            (() => {
              const filteredIdentityRecords = selectedIdentityType
                ? studentIdentitiesList.filter((r) => r.document_type === selectedIdentityType)
                : studentIdentitiesList
              const selectedIdentityRec =
                studentIdentitiesList.find(
                  (r) => String(r.id) === String(selectedIdentityRecordId),
                ) ||
                filteredIdentityRecords[0] ||
                null
              const matchingIdentityDocs = selectedIdentityType
                ? identityDocsList.filter((doc) =>
                    matchesIdentityDocType(
                      doc,
                      selectedIdentityType,
                      selectedIdentityTypeMeta?.label || '',
                      selectedIdentityRec?.id || '',
                    ),
                  )
                : identityDocsList
              const otherIdentityDocs = identityDocsList.filter(
                (doc) => !matchingIdentityDocs.some((m) => String(m.id) === String(doc.id)),
              )

              return (
                <div className="app-edu-entry-card">
                  <div className="app-edu-entry-head">
                    <div
                      className="form-grid"
                      style={{
                        flex: '1 1 520px',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
                      }}
                    >
                      <label className="form-field" htmlFor="app-identity-type">
                        <span>
                          Select Identity Document <b>*</b>
                        </span>
                        <select
                          id="app-identity-type"
                          disabled={isLockedAfterSubmit}
                          required
                          value={selectedIdentityType}
                          onChange={(e) => handleIdentityTypeSelect(e.target.value)}
                        >
                          <option value="">Choose identity document…</option>
                          {identityTypesList.map((item) => (
                            <option key={item.value} value={item.value}>
                              {item.label}
                              {item.existing_count > 0
                                ? ` · ${item.existing_count} uploaded`
                                : item.record_count > 0
                                  ? ` · ${item.record_count} record`
                                  : ''}
                            </option>
                          ))}
                        </select>
                      </label>

                      {studentIdentitiesList.length > 0 && (
                        <label className="form-field" htmlFor="app-identity-record">
                          <span>Identity Record (Database)</span>
                          <select
                            id="app-identity-record"
                            disabled={isLockedAfterSubmit}
                            value={selectedIdentityRec ? String(selectedIdentityRec.id) : ''}
                            onChange={(e) => {
                              const nextRecId = e.target.value
                              setSelectedIdentityRecordId(nextRecId)
                              const rec = studentIdentitiesList.find(
                                (r) => String(r.id) === String(nextRecId),
                              )
                              if (rec?.document_type) {
                                setSelectedIdentityType(rec.document_type)
                              }
                              const linkedDoc = identityDocsList.find(
                                (d) =>
                                  d.verification_status !== 'REJECTED' &&
                                  ((rec?.id && String(d.identity_record) === String(rec.id)) ||
                                    matchesIdentityDocType(
                                      d,
                                      rec?.document_type || '',
                                      rec?.document_type_label || '',
                                      rec?.id || '',
                                    )),
                              )
                              if (linkedDoc) {
                                setSelectedIdentityDocId(String(linkedDoc.id))
                              }
                            }}
                          >
                            <option value="">
                              {filteredIdentityRecords.length
                                ? 'Choose identity record from database…'
                                : 'No saved identity record for selected type'}
                            </option>
                            {filteredIdentityRecords.map((rec) => (
                              <option key={rec.id} value={rec.id}>
                                {rec.document_type_label}
                                {rec.document_number ? ` · ${rec.document_number}` : ''}
                                {rec.issuing_country ? ` (${rec.issuing_country})` : ''}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                    </div>
                  </div>

                  {(selectedIdentityType || selectedIdentityRec || selectedIdDocObj) && (
                    <div className="app-edu-detail-box">
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '8px',
                          flexWrap: 'wrap',
                        }}
                      >
                        <p className="app-edu-detail-title">
                          Identity Details (
                          {selectedIdentityRec?.document_type_label ||
                            selectedIdentityTypeMeta?.label ||
                            selectedIdDocObj?.document_name ||
                            'Identity Document'}
                          )
                        </p>
                        {selectedIdentityRec?.verification_status && (
                          <StatusBadge status={selectedIdentityRec.verification_status.toLowerCase()} />
                        )}
                      </div>

                      {selectedIdentityRec && (
                        <div className="info-grid">
                          {[
                            ['Document Type', selectedIdentityRec.document_type_label],
                            ['Document Number', selectedIdentityRec.document_number],
                            ['Issuing Country', selectedIdentityRec.issuing_country],
                            ['Name on Document', selectedIdentityRec.full_name_on_document],
                            ['Issue Date', formatDate(selectedIdentityRec.document_issue_date)],
                            ['Expiry Date', formatDate(selectedIdentityRec.document_expiry_date)],
                          ].map(([label, val]) => (
                            <div className="info-item" key={label}>
                              <span>{label}</span>
                              <strong>{val || '—'}</strong>
                            </div>
                          ))}
                        </div>
                      )}

                      <label className="form-field" htmlFor="app-existing-identity-select">
                        <span>Identity Document (Database)</span>
                        <select
                          id="app-existing-identity-select"
                          disabled={isLockedAfterSubmit}
                          value={selectedIdentityDocId}
                          onChange={(e) => {
                            const nextId = e.target.value
                            setSelectedIdentityDocId(nextId)
                            const chosen = identityDocsList.find(
                              (d) => String(d.id) === String(nextId),
                            )
                            if (chosen) {
                              const matchedType = identityTypesList.find((t) =>
                                matchesIdentityDocType(chosen, t.value, t.label),
                              )
                              if (matchedType) setSelectedIdentityType(matchedType.value)
                            }
                          }}
                        >
                          <option value="">
                            {identityDocsList.length
                              ? 'Choose uploaded identity document from database…'
                              : 'No identity document uploaded in database yet'}
                          </option>
                          {matchingIdentityDocs.length > 0 && (
                            <optgroup
                              label={`Matching ${selectedIdentityTypeMeta?.label || 'Identity'} Documents`}
                            >
                              {matchingIdentityDocs.map((doc) => (
                                <option
                                  key={doc.id}
                                  value={doc.id}
                                  disabled={doc.verification_status === 'REJECTED'}
                                >
                                  {doc.document_name}
                                  {doc.original_filename ? ` (${doc.original_filename})` : ''}
                                  {` · ${doc.verification_status}`}
                                </option>
                              ))}
                            </optgroup>
                          )}
                          {otherIdentityDocs.length > 0 && (
                            <optgroup label="Other Uploaded Identity Documents">
                              {otherIdentityDocs.map((doc) => (
                                <option
                                  key={doc.id}
                                  value={doc.id}
                                  disabled={doc.verification_status === 'REJECTED'}
                                >
                                  {doc.document_name}
                                  {doc.original_filename ? ` (${doc.original_filename})` : ''}
                                  {` · ${doc.verification_status}`}
                                </option>
                              ))}
                            </optgroup>
                          )}
                        </select>
                      </label>

                      {selectedIdDocObj ? (
                        <div className="app-uploaded-file-card">
                          <div className="app-uploaded-file-meta">
                            <span
                              className={`doc-file-badge ${
                                isPdfFile(selectedIdDocObj) ? 'is-pdf' : 'is-id'
                              }`}
                            >
                              {isPdfFile(selectedIdDocObj) ? 'PDF' : <CreditCard size={17} />}
                            </span>
                            <div>
                              <strong>
                                {selectedIdDocObj.document_name}
                                {selectedIdDocObj.original_filename
                                  ? ` (${selectedIdDocObj.original_filename})`
                                  : ''}
                              </strong>
                              <div style={{ fontSize: '12px', color: '#64748b' }}>
                                {selectedIdDocObj.identity_type ||
                                  selectedIdentityTypeMeta?.label ||
                                  'IDENTITY'}
                                {selectedIdDocObj.file_size
                                  ? ` · ${formatFileSize(selectedIdDocObj.file_size)}`
                                  : ''}
                                {' · '}Uploaded{' '}
                                {formatDate(
                                  selectedIdDocObj.uploaded_at || selectedIdDocObj.created_at,
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="doc-row-actions">
                            <StatusBadge
                              status={selectedIdDocObj.verification_status?.toLowerCase()}
                            />
                            <button
                              type="button"
                              className="secondary-button compact-button"
                              onClick={() => setPreviewDoc(selectedIdDocObj)}
                            >
                              <Eye size={14} /> View
                            </button>
                            <a
                              className="secondary-button compact-button"
                              href={getDocumentDownloadUrl(selectedIdDocObj.id)}
                              rel="noopener noreferrer"
                              target="_blank"
                            >
                              <Download size={14} /> Download
                            </a>
                            {canManageDocumentFiles && !isLockedAfterSubmit && (
                              <>
                                <label
                                  className="secondary-button compact-button"
                                  style={{ cursor: 'pointer', margin: 0 }}
                                >
                                  <RefreshCw size={13} />
                                  {replacingDocId === selectedIdDocObj.id
                                    ? 'Replacing…'
                                    : 'Replace'}
                                  <input
                                    accept=".pdf,.jpg,.jpeg,.png"
                                    hidden
                                    type="file"
                                    onChange={(e) => {
                                      const file = e.target.files?.[0]
                                      e.target.value = ''
                                      handleReplaceDocument(selectedIdDocObj.id, file)
                                    }}
                                  />
                                </label>
                                <button
                                  type="button"
                                  className="icon-danger-button"
                                  title="Remove uploaded identity document"
                                  disabled={deletingDocId === selectedIdDocObj.id}
                                  onClick={() =>
                                    handleRemoveOrDeleteDocument(selectedIdDocObj, () =>
                                      setSelectedIdentityDocId(''),
                                    )
                                  }
                                >
                                  <Trash2 size={14} />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      ) : canManageDocumentFiles ? (
                        <div className="app-inline-upload-box">
                          <div>
                            <strong>
                              Upload {selectedIdentityTypeMeta?.label || 'Identity Document'}
                            </strong>
                            <p className="muted-copy" style={{ margin: '2px 0 0', fontSize: '12.5px' }}>
                              Accepted formats: PDF, JPG, JPEG, or PNG (max 10 MB)
                            </p>
                          </div>
                          {!isLockedAfterSubmit && (
                            <label
                              className="primary-button compact-button"
                              style={{ cursor: 'pointer', margin: 0 }}
                            >
                              <Upload size={14} />
                              {uploadingIdentity
                                ? 'Uploading…'
                                : `Upload ${selectedIdentityTypeMeta?.label || 'Document'}`}
                              <input
                                accept=".pdf,.jpg,.jpeg,.png"
                                disabled={uploadingIdentity}
                                hidden
                                type="file"
                                onChange={(e) => {
                                  const file = e.target.files?.[0]
                                  e.target.value = ''
                                  if (file) handleIdentityFileUpload(file)
                                }}
                              />
                            </label>
                          )}
                        </div>
                      ) : (
                        <p className="muted-copy" style={{ margin: 0, fontSize: '12.5px' }}>
                          Only students can upload identity document files. Select an existing document from the dropdown above, or ask the student to upload one.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )
            })()
          )}
        </section>

        {/* 04. Education Details – Database-Driven Dependent Dropdowns (NO PDF Upload) */}
        <section className="panel app-section-card" id="sec-education-details">
          <div className="app-section-head">
            <div className="app-section-title">
              <span className="app-section-icon is-green">
                <GraduationCap size={18} />
              </span>
              <div>
                <h3>04. Education Details</h3>
                <p>
                  {selectedCourse?.qualification_level
                    ? `${selectedCourse.course_name} (${selectedCourse.qualification_level}) requires ${courseRule.requiredLabel}. Select education level and qualification from database records.`
                    : 'Select education level and qualification from database records.'}
                </p>
              </div>
            </div>
            <span className={`status-badge ${completionSummary.eduDetailsOk ? 'status-verified' : 'status-pending'}`}>
              {completionSummary.eduDetailsOk ? 'Complete' : 'Required'}
            </span>
          </div>

          {!selectedStudent ? (
            <p className="section-empty">Select an applicant first to load student education levels.</p>
          ) : (
            <div className="app-record-list">
              {educationSelections.map((slot, idx) => {
                const levelCache = slot.educationLevel
                  ? levelDependentCache[slot.educationLevel]
                  : null
                const levelMatchingRecords =
                  levelCache?.qualifications ||
                  allDbEducationRecords.filter((rec) =>
                    matchesEducationLevelFilter(rec.education_level, slot.educationLevel),
                  )
                const dependentCatalog =
                  levelCache?.dependent_options || formOptions.dependent_options || {}

                const selectedRec =
                  allDbEducationRecords.find((r) => String(r.id) === String(slot.recordId)) || null
                const usedOtherIds = new Set(
                  educationSelections
                    .filter((item) => item.localId !== slot.localId && item.recordId)
                    .map((item) => String(item.recordId)),
                )
                const selectedLevelMeta = educationLevelOptions.find(
                  (lvl) => lvl.value === slot.educationLevel,
                )

                const institutionOptions = [
                  ...new Set(
                    [
                      selectedRec?.institution_name,
                      ...(dependentCatalog.institutions || []),
                    ].filter(Boolean),
                  ),
                ]
                const boardOptions = [
                  ...new Set(
                    [
                      selectedRec?.board_university,
                      ...(dependentCatalog.boards_universities || []),
                    ].filter(Boolean),
                  ),
                ]
                const courseSpecOptions = [
                  ...new Set(
                    [
                      selectedRec?.field_of_study,
                      ...(dependentCatalog.specializations || []),
                      ...((dependentCatalog.courses || []).map((c) => c.course_name)),
                    ].filter(Boolean),
                  ),
                ]

                return (
                  <div className="app-edu-entry-card" key={slot.localId}>
                    <div className="app-edu-entry-head">
                      <div
                        className="form-grid"
                        style={{ flex: '1 1 520px', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))' }}
                      >
                        <label className="form-field" htmlFor={`edu-level-select-${slot.localId}`}>
                          <span>
                            Select Education Level <b>*</b>
                          </span>
                          <select
                            id={`edu-level-select-${slot.localId}`}
                            disabled={isLockedAfterSubmit}
                            required
                            value={slot.educationLevel}
                            onChange={(e) => handleEducationLevelChange(slot.localId, e.target.value)}
                          >
                            <option value="">Choose education level…</option>
                            {educationLevelOptions.map((lvl) => (
                              <option key={lvl.value} value={lvl.value}>
                                {lvl.label}
                                {lvl.is_current ? ' (Current)' : ''}
                                {lvl.record_count > 0
                                  ? ` · ${lvl.record_count} record${lvl.record_count > 1 ? 's' : ''}`
                                  : ''}
                              </option>
                            ))}
                          </select>
                        </label>

                        {slot.educationLevel && (
                          <label className="form-field" htmlFor={`edu-qual-select-${slot.localId}`}>
                            <span>
                              Select Education Qualification <b>*</b>
                            </span>
                            <select
                              id={`edu-qual-select-${slot.localId}`}
                              disabled={isLockedAfterSubmit || loadingLevelKey === slot.educationLevel}
                              required
                              value={slot.recordId}
                              onChange={(e) =>
                                handleQualificationRecordSelect(slot.localId, e.target.value)
                              }
                            >
                              <option value="">
                                {loadingLevelKey === slot.educationLevel
                                  ? 'Loading qualifications…'
                                  : levelMatchingRecords.length
                                    ? `Choose ${selectedLevelMeta?.label || ''} qualification…`
                                    : `No ${selectedLevelMeta?.label || ''} records in database`}
                              </option>
                              {levelMatchingRecords.map((rec) => {
                                const matchesCourse =
                                  !selectedCourse ||
                                  courseRule.acceptedLevels.includes(rec.education_level)
                                return (
                                  <option
                                    key={rec.id}
                                    value={rec.id}
                                    disabled={usedOtherIds.has(String(rec.id))}
                                  >
                                    {rec.qualification_name}
                                    {rec.institution_name ? ` · ${rec.institution_name}` : ''}
                                    {rec.passing_year ? ` (${rec.passing_year})` : ''}
                                    {matchesCourse ? ' · Matches course' : ''}
                                  </option>
                                )
                              })}
                            </select>
                          </label>
                        )}
                      </div>

                      {educationSelections.length > 1 && !isLockedAfterSubmit && (
                        <button
                          type="button"
                          className="secondary-button compact-button"
                          onClick={() =>
                            setEducationSelections((current) =>
                              current.filter((item) => item.localId !== slot.localId),
                            )
                          }
                        >
                          <Trash2 size={13} /> Remove #{idx + 1}
                        </button>
                      )}
                    </div>

                    {slot.educationLevel && !levelMatchingRecords.length && (
                      <div className="app-edu-detail-box">
                        <p className="muted-copy" style={{ margin: 0 }}>
                          No matching <strong>{selectedLevelMeta?.label || slot.educationLevel}</strong> qualification records are available in the database for this student. Select an education level that has saved records above, or ask the student to add this qualification in their profile.
                        </p>
                      </div>
                    )}

                    {selectedRec && (
                      <div className="app-edu-detail-box">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <p className="app-edu-detail-title">
                            Education Details ({selectedRec.qualification_name} · {selectedRec.education_level_label})
                          </p>
                          <span
                            className={`status-badge ${
                              !selectedCourse || courseRule.acceptedLevels.includes(selectedRec.education_level)
                                ? 'status-verified'
                                : 'status-ready'
                            }`}
                          >
                            {!selectedCourse || courseRule.acceptedLevels.includes(selectedRec.education_level)
                              ? 'Matches course'
                              : 'Supporting'}
                          </span>
                        </div>

                        <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))' }}>
                          <label className="form-field" htmlFor={`edu-db-inst-${slot.localId}`}>
                            <span>Institution / School (Database)</span>
                            <select
                              id={`edu-db-inst-${slot.localId}`}
                              disabled
                              value={selectedRec.institution_name || ''}
                            >
                              {!selectedRec.institution_name && <option value="">Not specified</option>}
                              {institutionOptions.map((inst) => (
                                <option key={inst} value={inst}>
                                  {inst}
                                </option>
                              ))}
                            </select>
                          </label>

                          <label className="form-field" htmlFor={`edu-db-board-${slot.localId}`}>
                            <span>Board / University (Database)</span>
                            <select
                              id={`edu-db-board-${slot.localId}`}
                              disabled
                              value={selectedRec.board_university || ''}
                            >
                              {!selectedRec.board_university && <option value="">Not specified</option>}
                              {boardOptions.map((b) => (
                                <option key={b} value={b}>
                                  {b}
                                </option>
                              ))}
                            </select>
                          </label>

                          <label className="form-field" htmlFor={`edu-db-spec-${slot.localId}`}>
                            <span>Course / Specialization (Database)</span>
                            <select
                              id={`edu-db-spec-${slot.localId}`}
                              disabled
                              value={selectedRec.field_of_study || ''}
                            >
                              {!selectedRec.field_of_study && <option value="">Not specified</option>}
                              {courseSpecOptions.map((sp) => (
                                <option key={sp} value={sp}>
                                  {sp}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>

                        <div className="info-grid">
                          {[
                            ['Registration Number', selectedRec.registration_number],
                            ['Passing Year', selectedRec.passing_year],
                            ['Marks / Grade', selectedRec.marks_grade],
                          ].map(([label, val]) => (
                            <div className="info-item" key={label}>
                              <span>{label}</span>
                              <strong>{val || '—'}</strong>
                            </div>
                          ))}
                        </div>

                        {(() => {
                          const allEduDocs = studentDocs.filter(
                            (d) =>
                              normalizeCategoryKey(d.document_category) === 'EDUCATION' &&
                              d.verification_status !== 'REJECTED',
                          )
                          const matchingEduDocs = allEduDocs.filter(
                            (d) =>
                              String(d.education_record) === String(selectedRec.id) ||
                              !d.education_level ||
                              matchesEducationLevelFilter(d.education_level, selectedRec.education_level),
                          )
                          const otherEduDocs = allEduDocs.filter(
                            (d) => !matchingEduDocs.some((m) => String(m.id) === String(d.id)),
                          )
                          const resolvedDoc =
                            studentDocs.find((d) => String(d.id) === String(slot.documentId)) ||
                            findMatchingEduDoc(selectedRec, studentDocs)
                          return (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                              {allEduDocs.length > 0 && (
                                <label className="form-field" htmlFor={`edu-db-doc-${slot.localId}`}>
                                  <span>Education Certificate / Document (Database)</span>
                                  <select
                                    id={`edu-db-doc-${slot.localId}`}
                                    disabled={isLockedAfterSubmit}
                                    value={resolvedDoc ? String(resolvedDoc.id) : ''}
                                    onChange={(e) =>
                                      handleSelectEducationDocForSlot(slot.localId, e.target.value)
                                    }
                                  >
                                    <option value="">Choose uploaded education document…</option>
                                    {matchingEduDocs.length > 0 && (
                                      <optgroup label={`Matching ${selectedRec.education_level_label} Documents`}>
                                        {matchingEduDocs.map((doc) => (
                                          <option key={doc.id} value={doc.id}>
                                            {doc.document_name}
                                            {doc.original_filename ? ` (${doc.original_filename})` : ''}
                                            {` · ${doc.verification_status}`}
                                          </option>
                                        ))}
                                      </optgroup>
                                    )}
                                    {otherEduDocs.length > 0 && (
                                      <optgroup label="Other Student Education Documents">
                                        {otherEduDocs.map((doc) => (
                                          <option key={doc.id} value={doc.id}>
                                            {doc.document_name}
                                            {doc.original_filename ? ` (${doc.original_filename})` : ''}
                                            {` · ${doc.verification_status}`}
                                          </option>
                                        ))}
                                      </optgroup>
                                    )}
                                  </select>
                                </label>
                              )}

                              {resolvedDoc ? (
                                <div className="app-uploaded-file-card">
                                  <div className="app-uploaded-file-meta">
                                    <span className={`doc-file-badge ${isPdfFile(resolvedDoc) ? 'is-pdf' : 'is-img'}`}>
                                      {isPdfFile(resolvedDoc) ? 'PDF' : 'IMG'}
                                    </span>
                                    <div>
                                      <strong>
                                        {resolvedDoc.document_name}
                                        {resolvedDoc.original_filename
                                          ? ` (${resolvedDoc.original_filename})`
                                          : ''}
                                      </strong>
                                      <div style={{ fontSize: '12px', color: '#64748b' }}>
                                        {resolvedDoc.education_level || selectedRec.education_level_label}
                                        {resolvedDoc.file_size
                                          ? ` · ${formatFileSize(resolvedDoc.file_size)}`
                                          : ''}
                                        {' · '}Uploaded {formatDate(resolvedDoc.uploaded_at || resolvedDoc.created_at)}
                                      </div>
                                    </div>
                                  </div>
                                  <div className="doc-row-actions">
                                    <StatusBadge status={resolvedDoc.verification_status?.toLowerCase()} />
                                    <button
                                      type="button"
                                      className="secondary-button compact-button"
                                      onClick={() => setPreviewDoc(resolvedDoc)}
                                    >
                                      <Eye size={14} /> View
                                    </button>
                                    <a
                                      className="secondary-button compact-button"
                                      href={getDocumentDownloadUrl(resolvedDoc.id)}
                                      rel="noopener noreferrer"
                                      target="_blank"
                                    >
                                      <Download size={14} /> Download
                                    </a>
                                  </div>
                                </div>
                              ) : (
                                <p className="muted-copy" style={{ margin: 0, fontSize: '12.5px' }}>
                                  No education certificate document found in the database for this qualification yet.
                                </p>
                              )}
                            </div>
                          )
                        })()}
                      </div>
                    )}
                  </div>
                )
              })}

              {!isLockedAfterSubmit && (
                <div className="app-add-more-wrap">
                  <button
                    type="button"
                    className="secondary-button compact-button"
                    onClick={() =>
                      setEducationSelections((current) => [...current, createEduSlot()])
                    }
                  >
                    <Plus size={14} /> Add More Qualification
                  </button>
                </div>
              )}
            </div>
          )}
        </section>

        {/* 05. Supporting Documents (retains upload/preview/replace/remove) */}
        <section className="panel app-section-card" id="sec-attached-docs">
          <div className="app-section-head">
            <div className="app-section-title">
              <span className="app-section-icon is-blue">
                <Paperclip size={18} />
              </span>
              <div>
                <h3>05. Supporting Documents</h3>
                <p>
                  {canManageDocumentFiles
                    ? 'Upload or attach additional supporting documents (Transfer Certificate, Conduct Certificate, Migration Certificate, or Other).'
                    : 'Attach existing student supporting documents (Transfer Certificate, Conduct Certificate, Migration Certificate, or Other). Only students can upload new files.'}
                </p>
              </div>
            </div>
          </div>

          <div className="doc-tabs-bar" role="tablist" aria-label="Supporting document tabs">
            {[
              ['ALL', 'All Documents'],
              ['SUPPORTING', 'Supporting'],
              ['OTHER', 'Other'],
            ].map(([tabKey, tabLabel]) => (
              <button
                key={tabKey}
                type="button"
                role="tab"
                aria-selected={docFilterTab === tabKey}
                className={`doc-tab-btn${docFilterTab === tabKey ? ' active' : ''}`}
                onClick={() => setDocFilterTab(tabKey)}
              >
                {tabLabel}
              </button>
            ))}
          </div>

          {!selectedStudent ? (
            <p className="section-empty">Select an applicant first to manage supporting documents.</p>
          ) : (
            <div className="app-record-list">
              {visibleSupportingSlots.map((slot) => {
                const chosenDocId = supportingSelections[slot.key] || ''
                const chosenDoc = studentDocs.find((d) => String(d.id) === String(chosenDocId))

                const eligibleDocs = supportingDocsList.filter((doc) => {
                  if (slot.category === 'SUPPORTING') {
                    return (
                      doc.document_category === 'SUPPORTING' ||
                      doc.document_category === 'ADDITIONAL_SUPPORTING'
                    )
                  }
                  return true
                })

                return (
                  <div className="app-doc-slot" key={slot.key}>
                    <div className="app-doc-slot-head">
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <strong>{slot.title}</strong>
                          <span className={`status-badge ${slot.required ? 'status-rejected' : 'status-ready'}`}>
                            {slot.required ? 'Required' : 'Optional'}
                          </span>
                          {chosenDoc ? (
                            <StatusBadge status={chosenDoc.verification_status?.toLowerCase()} />
                          ) : (
                            <span className="status-badge status-pending">Not Uploaded</span>
                          )}
                        </div>
                        <p className="muted-copy" style={{ margin: '3px 0 0', fontSize: '12.5px' }}>
                          {slot.subtitle}
                        </p>
                      </div>

                      {chosenDoc && (
                        <div className="doc-row-actions">
                          <button
                            type="button"
                            className="secondary-button compact-button"
                            onClick={() => setPreviewDoc(chosenDoc)}
                          >
                            <Eye size={14} /> View
                          </button>
                          <a
                            className="secondary-button compact-button"
                            href={getDocumentDownloadUrl(chosenDoc.id)}
                            rel="noopener noreferrer"
                            target="_blank"
                          >
                            <Download size={14} />
                          </a>
                          {canManageDocumentFiles && !isLockedAfterSubmit && (
                            <>
                              <label
                                className="secondary-button compact-button"
                                style={{ cursor: 'pointer', margin: 0 }}
                              >
                                <RefreshCw size={13} />
                                {replacingDocId === chosenDoc.id ? 'Replacing…' : 'Replace'}
                                <input
                                  accept=".pdf,.jpg,.jpeg,.png"
                                  hidden
                                  type="file"
                                  onChange={(e) => {
                                    const file = e.target.files?.[0]
                                    e.target.value = ''
                                    handleReplaceDocument(chosenDoc.id, file)
                                  }}
                                />
                              </label>
                              <button
                                type="button"
                                className="icon-danger-button"
                                title={`Remove ${slot.title}`}
                                disabled={deletingDocId === chosenDoc.id}
                                onClick={() =>
                                  handleRemoveOrDeleteDocument(chosenDoc, () =>
                                    setSupportingSelections((c) => ({ ...c, [slot.key]: '' })),
                                  )
                                }
                              >
                                <Trash2 size={14} />
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>

                    {!isLockedAfterSubmit && (
                      <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', marginTop: '10px' }}>
                        <select
                          aria-label={`Select document for ${slot.title}`}
                          className="toolbar-select"
                          style={{ flex: '1 1 260px' }}
                          value={chosenDocId}
                          onChange={(e) => {
                            const val = e.target.value
                            setSupportingSelections((c) => ({ ...c, [slot.key]: val }))
                          }}
                        >
                          <option value="">
                            {eligibleDocs.length
                              ? `Select existing ${slot.title}…`
                              : 'No existing document selected'}
                          </option>
                          {eligibleDocs.map((doc) => (
                            <option key={doc.id} value={doc.id}>
                              {doc.document_name}
                              {doc.original_filename ? ` (${doc.original_filename})` : ''}
                              {` · ${doc.verification_status}`}
                            </option>
                          ))}
                        </select>
                        {canManageDocumentFiles ? (
                          <label
                            className="secondary-button compact-button"
                            style={{ cursor: 'pointer', margin: 0 }}
                          >
                            <Upload size={14} />
                            {uploadingSlotKey === slot.key ? 'Uploading…' : 'Upload New'}
                            <input
                              accept=".pdf,.jpg,.jpeg,.png"
                              disabled={uploadingSlotKey === slot.key}
                              hidden
                              type="file"
                              onChange={(e) => {
                                const file = e.target.files?.[0]
                                e.target.value = ''
                                if (file) handleSupportingUpload(slot, file)
                              }}
                            />
                          </label>
                        ) : (
                          !eligibleDocs.length && (
                            <span className="muted-copy" style={{ fontSize: '12px' }}>
                              Ask the student to upload this document first.
                            </span>
                          )
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </section>

        {/* 06. Review & Submit */}
        <section className="panel app-section-card" id="sec-review-submit">
          <div className="app-section-head">
            <div className="app-section-title">
              <span className="app-section-icon is-green">
                <CheckCircle2 size={18} />
              </span>
              <div>
                <h3>06. Review &amp; Submit</h3>
                <p>Review all application sections and click any row to jump back and edit before submitting.</p>
              </div>
            </div>
          </div>

          <div className="app-review-layout">
            <div className="app-review-ring" aria-label={`Application completion ${completionSummary.percentage}%`}>
              <svg width="98" height="98" viewBox="0 0 98 98">
                <circle
                  cx="49"
                  cy="49"
                  r={ringRadius}
                  fill="none"
                  stroke="#e2e8f0"
                  strokeWidth="8"
                />
                <circle
                  cx="49"
                  cy="49"
                  r={ringRadius}
                  fill="none"
                  stroke="#16a34a"
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                />
              </svg>
              <div className="app-review-ring-label">
                <strong>{completionSummary.percentage}%</strong>
                <span>Complete</span>
              </div>
            </div>

            <div className="app-review-checklist">
              {[
                {
                  secId: 'sec-app-details',
                  label: 'Application Details',
                  ok: completionSummary.appDetailsOk,
                  statusText: completionSummary.appDetailsOk ? 'Completed' : 'Incomplete',
                },
                {
                  secId: 'sec-personal-details',
                  label: 'Personal Details',
                  ok: completionSummary.personalOk,
                  statusText: completionSummary.personalOk ? 'Completed' : 'Incomplete',
                },
                {
                  secId: 'sec-identity',
                  label: `Identity Verification${selectedIdentityTypeMeta ? ` (${selectedIdentityTypeMeta.label})` : ''}`,
                  ok: completionSummary.identityOk,
                  statusText: completionSummary.identityOk ? 'Uploaded' : 'Missing',
                },
                {
                  secId: 'sec-education-details',
                  label: `Education Details${eduReviewSummaryText ? ` (${eduReviewSummaryText})` : ''}`,
                  ok: completionSummary.eduDetailsOk,
                  statusText: completionSummary.eduDetailsOk ? 'Selected' : 'Incomplete',
                },
                {
                  secId: 'sec-attached-docs',
                  label: 'Supporting Documents',
                  ok: completionSummary.supportingAttachedDocs.length > 0,
                  statusText:
                    completionSummary.supportingAttachedDocs.length > 0
                      ? `${completionSummary.supportingAttachedDocs.length} Uploaded`
                      : 'Optional',
                },
              ].map((item) => (
                <button
                  key={item.secId}
                  type="button"
                  className="app-review-check-row"
                  onClick={() => scrollToSection(item.secId)}
                >
                  <span className="app-review-check-left">
                    {item.ok ? (
                      <CheckCircle2 size={16} color="#16a34a" />
                    ) : (
                      <Circle size={16} color="#d97706" />
                    )}
                    <span>{item.label}</span>
                  </span>
                  <span className={`app-review-check-status ${item.ok ? 'is-done' : 'is-pending'}`}>
                    {item.statusText}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="review-grid">
            <div className="review-item">
              <span>Applicant &amp; Course</span>
              <strong>
                {selectedStudent
                  ? `${[selectedStudent.first_name, selectedStudent.last_name].filter(Boolean).join(' ')} · `
                  : ''}
                {selectedCourse
                  ? `${selectedCourse.course_name} (${values.intake || '—'})`
                  : 'Select university & course'}
              </strong>
            </div>
            <div className="review-item">
              <span>Identity Document</span>
              <strong>
                {selectedIdDocObj
                  ? `${selectedIdDocObj.document_name} (${selectedIdDocObj.verification_status})`
                  : 'Not uploaded yet'}
              </strong>
            </div>
            <div className="review-item">
              <span>Education Level &amp; Qualifications</span>
              <strong>
                {completionSummary.selectedEduItems.length
                  ? completionSummary.selectedEduItems
                      .map(
                        ({ record, doc }) =>
                          `${record.education_level_label}: ${record.qualification_name} · ${record.institution_name || '—'}${record.board_university ? ` (${record.board_university})` : ''}${record.field_of_study ? ` · ${record.field_of_study}` : ''}${doc ? ` · Doc: ${doc.document_name} (${doc.verification_status})` : ''}`,
                      )
                      .join(' | ')
                  : 'No education qualification selected'}
              </strong>
            </div>
            <div className="review-item">
              <span>Supporting Documents</span>
              <strong>
                {completionSummary.supportingAttachedDocs.length
                  ? completionSummary.supportingAttachedDocs
                      .map(({ doc }) => `${doc.document_name} (${doc.verification_status})`)
                      .join(' · ')
                  : 'None attached (optional)'}
              </strong>
            </div>
          </div>

          <div className="form-actions">
            <Link className="secondary-button" to={isEdit ? `/applications/${id}` : '/applications'}>
              Cancel
            </Link>
            <button
              className="secondary-button"
              disabled={Boolean(savingMode)}
              type="button"
              onClick={() => saveApplication(false)}
            >
              <Save size={16} /> {savingMode === 'draft' ? 'Saving Draft…' : 'Save Draft'}
            </button>
            <button
              className="primary-button"
              disabled={Boolean(savingMode) || isLockedAfterSubmit}
              type="button"
              onClick={() => saveApplication(true)}
            >
              <Send size={16} /> {savingMode === 'submit' ? 'Submitting…' : 'Submit Application'}
            </button>
          </div>
        </section>
      </div>

      <DocumentPreviewModal
        doc={previewDoc}
        categoryName={previewDoc ? (categoryLabel[previewDoc.document_category] || previewDoc.document_category) : ''}
        onClose={() => setPreviewDoc(null)}
      />
    </div>
  )
}
