export function getPasswordErrors(password) {
  const errors = [];
  if ([...password].length < 8) errors.push('Use at least 8 characters.');
  if (!/\p{L}/u.test(password)) errors.push('Include at least one letter.');
  if (!/\p{N}/u.test(password)) errors.push('Include at least one number.');
  if (!/[\p{P}\p{S}]/u.test(password)) errors.push('Include at least one special character.');
  return errors;
}
