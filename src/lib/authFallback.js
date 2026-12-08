// Whether a failed POST /v1/auth/login means "there is no company account with this email" -
// specifically, and only that - as opposed to a wrong password, a locked/disabled account, a
// rate limit, a suspended company, or a network failure. This is the one case where the unified
// sign-in form may also try the internal staff login (/internal/v1/auth/login) with the same
// typed credentials, so a super admin never has to find a separate login page.
//
// There is currently no machine-readable signal for this on the API: lib/api.js's ApiError only
// carries a human-readable `.message` string copied from the backend's `detail` field, and the
// same generic wording is very likely used on purpose for "no such email" and "wrong password"
// alike, to avoid account enumeration. Guessing from that text (or from the email address itself)
// would be fragile, would risk quietly breaking if the backend's wording ever changes, and would
// work against the very enumeration protection it's supposed to respect - so this stays
// conservative (never falls back) until the backend adds a reliable, machine-readable signal,
// e.g. a distinct `error.code === 'account_not_found'` field or a dedicated status code that is
// never also used for a wrong password. Once that exists, this is the only place that needs to
// change - everything that depends on it (the unified login form, the internal 2FA hand-off,
// routing into /internal) is already wired and ready.
export function isCompanyAccountNotFoundError(_error) {
  return false;
}
