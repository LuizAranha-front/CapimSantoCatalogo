export function resumeIncompleteTotpConfiguration({
  auth,
  factor,
  clearCode,
  clearError,
}) {
  if (auth?.mfa?.isMutating || !factor) return false

  clearCode()
  clearError()
  return auth.resumeIncompleteTotpFactor(factor.id)
}
