/**
 * Validators
 *
 * URL rules:
 *  - Must be http:// or https://
 *  - Max length: 2048 characters
 *  - Must be parseable by the URL constructor
 *
 * Array rules:
 *  - Max 20 URLs per array per request
 */

const MAX_URL_LENGTH = 2048;
const MAX_URLS_PER_ARRAY = 20;

function isValidUrl(str) {
  if (typeof str !== "string") return false;
  if (str.length > MAX_URL_LENGTH) return false;

  try {
    const url = new URL(str);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Validate an array of URL strings.
 * Returns { valid: true } or { valid: false, error: string }
 */
function validateUrlArray(arr, fieldName) {
  if (!Array.isArray(arr)) {
    return { valid: false, error: `${fieldName} must be an array` };
  }
  if (arr.length > MAX_URLS_PER_ARRAY) {
    return {
      valid: false,
      error: `${fieldName} exceeds maximum of ${MAX_URLS_PER_ARRAY} URLs per request`,
    };
  }
  for (const url of arr) {
    if (!isValidUrl(url)) {
      return {
        valid: false,
        error: `Invalid URL in ${fieldName}: "${url}". Must be http/https, max ${MAX_URL_LENGTH} chars.`,
      };
    }
  }
  return { valid: true };
}

module.exports = { isValidUrl, validateUrlArray, MAX_URLS_PER_ARRAY, MAX_URL_LENGTH };
