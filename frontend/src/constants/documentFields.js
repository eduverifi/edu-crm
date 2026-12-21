import { countryOptions } from './countries'

export const CATEGORIES = [
  ['IDENTITY', 'Identity'],
  ['EDUCATION', 'Education'],
  ['ENGLISH_TEST', 'English Test'],
  ['WORK_EXPERIENCE', 'Work Experience'],
  ['SUPPORTING', 'Supporting Documents'],
  ['ADDITIONAL_SUPPORTING', 'Additional Supporting Documents'],
  ['OTHER', 'Other'],
]

export const EDUCATION_CATEGORY_VALUES = new Set([
  'EDUCATION',
  'SECONDARY_EDUCATION',
  'TERTIARY_EDUCATION',
])

export const EDUCATION_LEVEL_OPTIONS = [
  ['', 'Choose education level'],
  ['SSLC', 'SSLC'],
  ['HIGHER_SECONDARY', 'Higher Secondary'],
  ['SECONDARY', 'Secondary / High School'],
  ['CERTIFICATE', 'Certificate'],
  ['DIPLOMA', 'Diploma'],
  ['UNDERGRADUATE', 'Undergraduate'],
  ['POSTGRADUATE', 'Postgraduate'],
  ['DOCTORAL', 'Doctoral'],
  ['OTHER', 'Other'],
]

export const EDUCATION_LEVEL_LABELS = {
  ...Object.fromEntries(EDUCATION_LEVEL_OPTIONS.filter(([key]) => key)),
  TERTIARY: 'University / Tertiary',
}

export const categoryLabel = {
  ...Object.fromEntries(CATEGORIES),
  SECONDARY_EDUCATION: 'Education (Secondary)',
  TERTIARY_EDUCATION: 'Education (Tertiary)',
}

export function normalizeCategoryKey(categoryValue) {
  if (EDUCATION_CATEGORY_VALUES.has(categoryValue)) return 'EDUCATION'
  return categoryValue
}

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024
export const ALLOWED_DOCUMENT_EXTENSIONS = new Set(['pdf', 'jpg', 'jpeg', 'png'])

export const COURSE_EDUCATION_RULES = {
  Certificate: {
    acceptedLevels: ['SSLC', 'HIGHER_SECONDARY', 'SECONDARY', 'CERTIFICATE', 'DIPLOMA', 'UNDERGRADUATE', 'POSTGRADUATE', 'DOCTORAL', 'TERTIARY', 'OTHER'],
    recommendedLevel: 'SECONDARY',
    requiredLabel: 'Secondary / High School or higher',
  },
  Diploma: {
    acceptedLevels: ['SSLC', 'HIGHER_SECONDARY', 'SECONDARY', 'CERTIFICATE', 'DIPLOMA', 'UNDERGRADUATE', 'POSTGRADUATE', 'DOCTORAL', 'TERTIARY', 'OTHER'],
    recommendedLevel: 'SECONDARY',
    requiredLabel: 'Secondary / High School or higher',
  },
  Undergraduate: {
    acceptedLevels: ['SSLC', 'HIGHER_SECONDARY', 'SECONDARY', 'CERTIFICATE', 'DIPLOMA', 'UNDERGRADUATE', 'POSTGRADUATE', 'DOCTORAL', 'TERTIARY'],
    recommendedLevel: 'SECONDARY',
    requiredLabel: 'Secondary / High School or higher',
  },
  Postgraduate: {
    acceptedLevels: ['UNDERGRADUATE', 'POSTGRADUATE', 'DOCTORAL', 'TERTIARY'],
    recommendedLevel: 'UNDERGRADUATE',
    requiredLabel: 'Undergraduate degree or higher',
  },
  Doctoral: {
    acceptedLevels: ['POSTGRADUATE', 'DOCTORAL', 'TERTIARY'],
    recommendedLevel: 'POSTGRADUATE',
    requiredLabel: 'Postgraduate degree or higher',
  },
}

export function getCourseEducationRule(qualificationLevel) {
  const key = String(qualificationLevel || '').trim()
  return (
    COURSE_EDUCATION_RULES[key] || {
      acceptedLevels: ['SSLC', 'HIGHER_SECONDARY', 'SECONDARY', 'CERTIFICATE', 'DIPLOMA', 'UNDERGRADUATE', 'POSTGRADUATE', 'DOCTORAL', 'TERTIARY', 'OTHER'],
      recommendedLevel: 'UNDERGRADUATE',
      requiredLabel: 'Education qualification document',
    }
  )
}

export const DOCUMENT_DETAIL_FIELDS = {
  IDENTITY: [
    {
      key: 'document_type',
      label: 'Document type',
      type: 'select',
      required: true,
      options: [
        ['PASSPORT', 'Passport'],
        ['NATIONAL_ID', 'National ID'],
        ['BIRTH_CERTIFICATE', 'Birth Certificate'],
        ['OTHER', 'Other'],
      ],
    },
    { key: 'document_number', label: 'Document number', required: true },
    { key: 'full_name_on_document', label: 'Name on document' },
    { key: 'issuing_country', label: 'Issuing country', type: 'select', options: countryOptions },
    { key: 'date_of_birth_on_document', label: 'Date of birth on document', type: 'date' },
    { key: 'document_issue_date', label: 'Issue date', type: 'date' },
    { key: 'document_expiry_date', label: 'Expiry date', type: 'date' },
  ],

  ENGLISH_TEST: [
    {
      key: 'english_test_type',
      label: 'Test type',
      type: 'select',
      required: true,
      options: [
        ['IELTS', 'IELTS'],
        ['PTE', 'PTE Academic'],
        ['TOEFL', 'TOEFL'],
        ['DUOLINGO', 'Duolingo English Test'],
        ['OTHER', 'Other'],
      ],
    },
    { key: 'test_date', label: 'Test date', type: 'date' },
    { key: 'test_registration_reference_number', label: 'Registration reference' },
    { key: 'overall_score', label: 'Overall score', type: 'number', step: '0.01', min: '0' },
    { key: 'listening_score', label: 'Listening score', type: 'number', step: '0.01', min: '0' },
    { key: 'reading_score', label: 'Reading score', type: 'number', step: '0.01', min: '0' },
    { key: 'writing_score', label: 'Writing score', type: 'number', step: '0.01', min: '0' },
    { key: 'speaking_score', label: 'Speaking score', type: 'number', step: '0.01', min: '0' },
  ],

  EDUCATION: [
    {
      key: 'education_level',
      label: 'Education level',
      type: 'select',
      required: true,
      options: EDUCATION_LEVEL_OPTIONS,
    },
    { key: 'country_of_study', label: 'Country of study', type: 'select', options: countryOptions, whenLevel: 'SECONDARY' },
    { key: 'school_name', label: 'School name', required: true, whenLevel: 'SECONDARY' },
    { key: 'institution_name', label: 'Institution name', required: true, whenNotLevel: 'SECONDARY' },
    { key: 'institution_country', label: 'Institution country', type: 'select', options: countryOptions, whenNotLevel: 'SECONDARY' },
    { key: 'qualification_name', label: 'Qualification', required: true },
    { key: 'field_of_study', label: 'Field of study' },
    { key: 'start_date', label: 'Start date', type: 'date' },
    {
      key: 'completed_status',
      label: 'Completed',
      type: 'select',
      options: [
        ['', 'Choose status'],
        ['true', 'Yes'],
        ['false', 'No'],
      ],
    },
    { key: 'completion_date', label: 'Completion date', type: 'date' },
    { key: 'grade_percentage_score', label: 'Percentage / grade' },
    { key: 'gpa_cgpa_final_grade', label: 'GPA / final grade' },
  ],

  WORK_EXPERIENCE: [
    { key: 'employer_company_name', label: 'Employer / company', required: true },
    { key: 'job_title', label: 'Job title', required: true },
    { key: 'country_of_employment', label: 'Country of employment', type: 'select', options: countryOptions },
    { key: 'employment_type', label: 'Employment type' },
    { key: 'start_date', label: 'Start date', type: 'date' },
    { key: 'end_date', label: 'End date', type: 'date' },
    { key: 'currently_employed', label: 'Currently employed', type: 'checkbox' },
  ],
}

export function validateDocumentDetailsAndFile({ category, details, documentName, file }) {
  const categoryFields = DOCUMENT_DETAIL_FIELDS[category] || []
  for (const field of categoryFields) {
    if (category === 'EDUCATION') {
      if (field.whenLevel && details.education_level !== field.whenLevel) continue
      if (field.whenNotLevel && details.education_level === field.whenNotLevel) continue
    }
    const isConditionallyRequired =
      category === 'IDENTITY' &&
      field.key === 'issuing_country' &&
      details.document_type === 'PASSPORT'
    if ((field.required || isConditionallyRequired) && !String(details[field.key] ?? '').trim()) {
      return `${field.label} is required.`
    }
    if (field.type === 'number' && String(details[field.key] ?? '').trim() !== '') {
      if (Number(details[field.key]) < 0) {
        return `${field.label} cannot be negative.`
      }
    }
  }
  const todayIso = new Date().toISOString().slice(0, 10)
  if (category === 'IDENTITY') {
    if (details.date_of_birth_on_document && details.date_of_birth_on_document >= todayIso) {
      return 'Date of birth on document must be in the past.'
    }
    if (
      details.document_issue_date &&
      details.document_expiry_date &&
      details.document_expiry_date <= details.document_issue_date
    ) {
      return 'Document expiry date must be after issue date.'
    }
  }
  if (category === 'ENGLISH_TEST' && details.test_date && details.test_date > todayIso) {
    return 'Test date cannot be in the future.'
  }
  if (
    EDUCATION_CATEGORY_VALUES.has(category) &&
    details.start_date &&
    details.completion_date &&
    details.completion_date < details.start_date
  ) {
    return 'Completion date cannot be earlier than start date.'
  }
  if (
    category === 'WORK_EXPERIENCE' &&
    !details.currently_employed &&
    details.start_date &&
    details.end_date &&
    details.end_date < details.start_date
  ) {
    return 'End date cannot be earlier than start date.'
  }
  if (!String(documentName || '').trim()) {
    return 'Document name is required.'
  }
  if (!file) {
    return 'Please choose a PDF, JPG, JPEG, or PNG file to upload.'
  }
  const ext = file.name.split('.').pop()?.toLowerCase() || ''
  if (!ALLOWED_DOCUMENT_EXTENSIONS.has(ext)) {
    return 'Unsupported file format. Upload a PDF, JPG, JPEG, or PNG file.'
  }
  if (file.size > MAX_DOCUMENT_BYTES) {
    return 'Document file size cannot exceed 10 MB.'
  }
  return ''
}

export function buildCourseChecklist(qualificationLevel) {
  const level = String(qualificationLevel || '').trim()
  const rule = getCourseEducationRule(level)
  const items = [
    {
      key: 'identity_proof',
      title: 'Identity Proof',
      subtitle: 'Primary identity document (Passport / National ID / Aadhaar)',
      category: 'IDENTITY',
      accepted_levels: [],
      recommended_level: '',
      required: true,
    },
    {
      key: 'tenth_certificate',
      title: '10th / Secondary Certificate',
      subtitle: 'Secondary school marksheet or certificate',
      category: 'EDUCATION',
      accepted_levels: ['SECONDARY'],
      recommended_level: 'SECONDARY',
      required: level === 'Certificate' || level === 'Diploma' || level === 'Undergraduate',
    },
    {
      key: 'twelfth_certificate',
      title: '12th / Higher Secondary Certificate',
      subtitle: 'Higher secondary or equivalent certificate',
      category: 'EDUCATION',
      accepted_levels: ['SECONDARY', 'CERTIFICATE'],
      recommended_level: 'SECONDARY',
      required: level === 'Diploma' || level === 'Undergraduate',
    },
  ]

  if (level === 'Postgraduate') {
    items.push({
      key: 'undergraduate_degree',
      title: 'Undergraduate Degree & Transcripts',
      subtitle: "Bachelor's degree certificate and academic transcripts",
      category: 'EDUCATION',
      accepted_levels: rule.acceptedLevels,
      recommended_level: 'UNDERGRADUATE',
      required: true,
    })
  } else if (level === 'Doctoral') {
    items.push(
      {
        key: 'undergraduate_degree',
        title: 'Undergraduate Degree & Transcripts',
        subtitle: "Bachelor's degree certificate and academic transcripts",
        category: 'EDUCATION',
        accepted_levels: ['UNDERGRADUATE', 'TERTIARY'],
        recommended_level: 'UNDERGRADUATE',
        required: false,
      },
      {
        key: 'postgraduate_degree',
        title: 'Postgraduate Degree & Transcripts',
        subtitle: "Master's degree certificate and transcripts",
        category: 'EDUCATION',
        accepted_levels: rule.acceptedLevels,
        recommended_level: 'POSTGRADUATE',
        required: true,
      },
    )
  } else if (!level || level === 'Other') {
    items.push({
      key: 'education_certificate',
      title: 'Education Qualification Certificate',
      subtitle: 'Highest completed academic certificate / transcript',
      category: 'EDUCATION',
      accepted_levels: rule.acceptedLevels,
      recommended_level: rule.recommendedLevel,
      required: true,
    })
  }

  items.push({
    key: 'transfer_certificate',
    title: 'Transfer / Supporting Document',
    subtitle: 'Course-specific supporting document (Transfer Certificate / Resume / CV)',
    category: 'SUPPORTING',
    accepted_levels: [],
    recommended_level: '',
    required: false,
  })
  return items
}
