'use client';

import { getPasswordErrors } from '../lib/password.js';

export default function PasswordFields({ password, confirmation, onPasswordChange, onConfirmationChange, showPassword, submitted, idPrefix }) {
  const errors = getPasswordErrors(password);
  const requirementsId = `${idPrefix}-requirements`;
  const confirmationId = `${idPrefix}-confirmation`;

  return (
    <>
      <label>New password
        <input name="newPassword" type={showPassword ? 'text' : 'password'} autoComplete="new-password" required
          value={password} onChange={event => onPasswordChange(event.target.value)}
          aria-describedby={requirementsId} aria-invalid={(submitted || !!password) && errors.length > 0} />
      </label>
      <div id={requirementsId} aria-live="polite">
        {errors.length ? (
          <ul className="password-requirements">{errors.map(item => <li key={item}>{item}</li>)}</ul>
        ) : <p className="password-valid">Password meets the requirements.</p>}
      </div>
      <label>Repeat new password
        <input name="confirmPassword" type={showPassword ? 'text' : 'password'} autoComplete="new-password" required
          value={confirmation} onChange={event => onConfirmationChange(event.target.value)}
          aria-describedby={confirmationId} aria-invalid={(submitted || !!confirmation) && password !== confirmation} />
      </label>
      <div id={confirmationId} aria-live="polite">
        {(submitted || confirmation) && password !== confirmation &&
          <p className="alert password-feedback">Passwords do not match.</p>}
      </div>
    </>
  );
}
