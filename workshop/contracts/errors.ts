export class ContractError extends Error {
  constructor(readonly protocol: string, readonly path: string, readonly code: string, detail: string) {
    super(`${protocol} ${path || '/'} ${code}: ${detail}`)
  }
}
