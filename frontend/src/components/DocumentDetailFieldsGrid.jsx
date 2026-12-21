import { categoryLabel, DOCUMENT_DETAIL_FIELDS } from '../constants/documentFields'

export default function DocumentDetailFieldsGrid({
  category,
  details,
  setDetails,
  idPrefix = 'detail',
}) {
  const fields = DOCUMENT_DETAIL_FIELDS[category]
  if (!fields) {
    return (
      <p className="muted-copy" style={{ gridColumn: '1 / -1' }}>
        No additional structured details are required for this category.
      </p>
    )
  }

  return (
    <section style={{ gridColumn: '1 / -1' }}>
      <div className="form-section-heading">
        <h3>{categoryLabel[category] || category} details</h3>
        <p className="muted-copy">
          Enter the information related to the selected document.
        </p>
      </div>

      <div className="form-grid">
        {fields
          .filter((field) => {
            if (category !== 'EDUCATION') return true
            if (field.whenLevel && details.education_level !== field.whenLevel) return false
            if (field.whenNotLevel && details.education_level === field.whenNotLevel) return false
            return true
          })
          .map((field) => {
            const fieldId = `${idPrefix}-${field.key}`

            if (field.type === 'checkbox') {
              return (
                <label className="form-field" htmlFor={fieldId} key={field.key}>
                  <span>
                    <input
                      id={fieldId}
                      type="checkbox"
                      checked={Boolean(details[field.key])}
                      onChange={(event) => {
                        const checked = event.target.checked
                        setDetails((current) => ({
                          ...current,
                          [field.key]: checked,
                          ...(field.key === 'currently_employed' && checked ? { end_date: '' } : {}),
                        }))
                      }}
                    />
                    {' '}{field.label}
                  </span>
                </label>
              )
            }

            const isConditionallyRequired =
              category === 'IDENTITY' &&
              field.key === 'issuing_country' &&
              details.document_type === 'PASSPORT'
            const isRequiredField = Boolean(field.required) || isConditionallyRequired
            const isDisabled =
              category === 'WORK_EXPERIENCE' &&
              field.key === 'end_date' &&
              Boolean(details.currently_employed)

            return (
              <label className="form-field" htmlFor={fieldId} key={field.key}>
                <span>
                  {field.label}
                  {isRequiredField && <b aria-hidden="true"> *</b>}
                </span>

                {field.type === 'select' ? (
                  <select
                    id={fieldId}
                    disabled={isDisabled}
                    required={isRequiredField}
                    value={details[field.key] ?? ''}
                    onChange={(event) => {
                      const nextValue = event.target.value
                      setDetails((current) => {
                        if (category === 'EDUCATION' && field.key === 'education_level') {
                          const next = { ...current, education_level: nextValue }
                          if (nextValue === 'SECONDARY') {
                            delete next.institution_name
                            delete next.institution_country
                          } else {
                            delete next.school_name
                            delete next.country_of_study
                          }
                          return next
                        }
                        return { ...current, [field.key]: nextValue }
                      })
                    }}
                  >
                    {!field.options.some(([value]) => value === '') && (
                      <option value="">Choose an option</option>
                    )}
                    {field.options.map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id={fieldId}
                    disabled={isDisabled}
                    min={field.min}
                    type={field.type || 'text'}
                    step={field.step}
                    required={isRequiredField}
                    value={details[field.key] ?? ''}
                    onChange={(event) =>
                      setDetails((current) => ({
                        ...current,
                        [field.key]: event.target.value,
                      }))
                    }
                  />
                )}
              </label>
            )
          })}
      </div>
    </section>
  )
}
