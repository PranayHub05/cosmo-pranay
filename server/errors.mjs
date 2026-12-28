/** Something the user can put right. The message is shown to them as it is. */
export class UserError extends Error {
  constructor(message, status = 400) { super(message); this.status = status }
}

export function need(ok, message, status) {
  if (!ok) throw new UserError(message, status)
}
