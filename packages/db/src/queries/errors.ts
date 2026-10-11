/** Ein Plan-Limit aus packages/shared/src/limits.ts ist erreicht. */
export class LimitError extends Error {
  constructor(public readonly limit: string) {
    super(`Limit erreicht: ${limit}`);
    this.name = "LimitError";
  }
}
