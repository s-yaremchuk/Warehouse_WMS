export class AppError extends Error {
  constructor(message: string, public readonly statusCode = 409) {
    super(message);
    this.name = 'AppError';
  }
}
