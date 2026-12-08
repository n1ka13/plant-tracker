export class NotFoundError extends Error {
  constructor(message) {
    super(message);
    this.name = "NotFoundError";
  }
}

export class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = "ValidationError";
  }
}

export class DatabaseUnavailableError extends Error {
  constructor(options) {
    super("Database unavailable", options);
    this.name = "DatabaseUnavailableError";
  }
}
