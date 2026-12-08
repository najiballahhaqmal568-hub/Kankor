const formSlug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const isEmpty = (value) => value == null || (typeof value === 'string' && !value.trim());

/** Shared by the Node ingest pipeline and the PWA's downloaded pack validator. */
export function normalizeQuestionSource(row) {
  const sourceType = row.source_type === undefined ? 'bank' : row.source_type;
  const fromForm = sourceType === 'kankor_form';
  const metadata = { source_type: fromForm ? 'kankor_form' : 'bank' };
  const errors = [];
  if (sourceType !== 'bank' && sourceType !== 'kankor_form') {
    errors.push('source_type باید bank یا kankor_form باشد');
  }

  const formId = typeof row.form_id === 'string' ? row.form_id.trim() : row.form_id;
  if (fromForm || !isEmpty(formId)) {
    if (typeof formId === 'string' && formSlug.test(formId)) metadata.form_id = formId;
    else errors.push('form_id باید شناسهٔ غیرخالی با حروف کوچک انگلیسی، رقم یا خط تیره باشد');
  }
  if (fromForm || !isEmpty(row.exam_year)) {
    if (Number.isInteger(row.exam_year) && row.exam_year >= 1380 && row.exam_year <= 1450) {
      metadata.exam_year = row.exam_year;
    } else errors.push('exam_year باید سال هجری خورشیدی به‌شکل عدد صحیح بین ۱۳۸۰ و ۱۴۵۰ باشد');
  }

  for (const field of ['form_title', 'exam_province', 'exam_round']) {
    const value = row[field];
    if (isEmpty(value)) continue;
    if (typeof value === 'string') metadata[field] = value.trim();
    else errors.push(`${field} باید متن باشد`);
  }
  const number = row.form_question_number;
  if (!isEmpty(number)) {
    if (Number.isInteger(number) && number >= 1 && number <= 160) metadata.form_question_number = number;
    else errors.push('form_question_number باید عدد صحیح بین ۱ و ۱۶۰ باشد');
  }
  return { metadata, errors };
}
