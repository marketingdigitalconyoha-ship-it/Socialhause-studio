/** An error whose message is safe and meaningful to show the user (in Spanish). */
export class UserError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UserError";
  }
}

export const userMessage = (e: unknown): string =>
  e instanceof UserError ? e.message : "Algo falló al procesar. Intenta de nuevo en unos minutos.";
