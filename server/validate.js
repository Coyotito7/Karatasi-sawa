/**
 * validate.js - input validation for the API.
 * Each validator returns { value, errors }. `errors` is an object keyed by
 * field name, empty when the input is valid. The client-side checks in the
 * browser are a convenience; these are the checks that actually protect the data.
 */
'use strict';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const str = (v) => (typeof v === 'string' ? v.trim() : '');

/** Keep an array of non-empty trimmed strings; anything else becomes []. */
function strList(v, max = 30, maxLen = 300) {
  if (!Array.isArray(v)) return null;
  return v.map(str).filter(Boolean).slice(0, max).map((s) => s.slice(0, maxLen));
}

function validateContact(body = {}) {
  const value = {
    name: str(body.name),
    email: str(body.email),
    subject: str(body.subject),
    message: str(body.message),
  };
  const errors = {};

  if (!value.name) errors.name = 'Please enter your name.';
  else if (value.name.length > 100) errors.name = 'Name is too long (100 characters max).';

  if (!value.email) errors.email = 'Please enter your email.';
  else if (!EMAIL_RE.test(value.email) || value.email.length > 254)
    errors.email = 'Enter a valid email like name@example.com.';

  if (!value.subject) errors.subject = 'Please add a subject.';
  else if (value.subject.length > 150) errors.subject = 'Subject is too long (150 characters max).';

  if (value.message.length < 10) errors.message = 'Message should be at least 10 characters.';
  else if (value.message.length > 2000) errors.message = 'Message is too long (2000 characters max).';

  return { value, errors };
}

/** @param {boolean} partialId  when true the id is taken from the URL, not the body */
function validateService(body = {}, { requireId = true } = {}) {
  const errors = {};
  const value = {
    id: str(body.id),
    title: str(body.title),
    category: str(body.category),
    summary: str(body.summary),
    what_to_pay: str(body.what_to_pay),
    cost: str(body.cost),
    where_to_go: str(body.where_to_go),
    official_link: str(body.official_link),
    last_verified: str(body.last_verified) || null,
    keywords: strList(body.keywords ?? []),
    what_to_carry: strList(body.what_to_carry),
    pro_tips: strList(body.pro_tips ?? []),
  };

  if (requireId) {
    if (!value.id) errors.id = 'id is required.';
    else if (!ID_RE.test(value.id) || value.id.length > 60)
      errors.id = 'id must be a lowercase slug such as "good-conduct".';
  }
  if (!value.title) errors.title = 'title is required.';
  if (!value.category) errors.category = 'category is required.';
  if (!value.what_to_pay) errors.what_to_pay = 'what_to_pay is required.';
  if (!value.where_to_go) errors.where_to_go = 'where_to_go is required.';
  if (!value.what_to_carry || value.what_to_carry.length === 0)
    errors.what_to_carry = 'what_to_carry must be a non-empty array of strings.';
  if (!value.keywords) errors.keywords = 'keywords must be an array of strings.';
  if (!value.pro_tips) errors.pro_tips = 'pro_tips must be an array of strings.';
  if (value.official_link && !/^https:\/\//i.test(value.official_link))
    errors.official_link = 'official_link must start with https://';
  if (value.last_verified && !/^\d{4}-\d{2}-\d{2}$/.test(value.last_verified))
    errors.last_verified = 'last_verified must look like 2026-12-01.';

  return { value, errors };
}

module.exports = { validateContact, validateService, ID_RE };
