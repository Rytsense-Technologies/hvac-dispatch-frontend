// Who is signed in to the internal (super admin) console. Set by InternalAuth.jsx after sign-in;
// screens read it to decide what to show. Entirely separate from the company console's session.js.
export const internalSession = { staff: null };

// Show or hide by capability, never by role name - the server checks again on every request anyway.
export const canInternal = (...capabilities) => {
  const have = internalSession.staff?.capabilities || [];
  return capabilities.some((c) => have.includes(c));
};
