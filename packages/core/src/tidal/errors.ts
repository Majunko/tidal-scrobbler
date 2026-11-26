export class TidalApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'TidalApiError';
    this.status = status;
  }
}
