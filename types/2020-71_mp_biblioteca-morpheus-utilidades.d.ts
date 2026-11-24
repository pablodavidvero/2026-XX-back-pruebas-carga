// src/types/2020-71_mp_biblioteca-morpheus-utilidades.d.ts
declare module '2020-71_mp_biblioteca-morpheus-utilidades' {
  // ─────────────────────────────────────────────────────────────────────────────
  // Tipos base de respuestas 
  export type ErrorResponse = {
    valid: false;
    msg: string;
  };

  export type SuccessResponse<T extends object = Record<string, any>> = {
    valid: true;
    msg: string;
    data: T;
  } & Partial<{
    permision_level: number | string | null;
  }>;

  // ─────────────────────────────────────────────────────────────────────────────
  // Controlador OAuth 
  export const oauthController: {
    verify: (req: any, res: any, next: any) => void;
    /**
     * Token de sistema (`grant_type=client_credentials`), ya descifrado.
     * `status: false` si el SSO no lo entregó.
     */
    getDecryptedToken: (dataToken: {
      user: string;
      pass: string;
      system: string;
      key: string;
    }) => Promise<{ status: boolean; accessToken?: string }>;
  };

  /** AES de la librería. La usa el SSO para entregar el token cifrado. */
  export const cryptoServices: {
    encrypt: (text: string, privateKey?: string) => string;
    decrypt: (cipherText: string, privateKey?: string) => string;
  };

  // ─────────────────────────────────────────────────────────────────────────────
  // Servicios de respuesta 
  export const responsesServices: {
    error: (msg?: string) => ErrorResponse;
    success: <T extends object = Record<string, any>>(
      data?: T,
      msg?: string,
      permision_level?: number | string | null
    ) => SuccessResponse<T>;
    getErrorMessage: (error?: any, msg?: string) => ErrorResponse;
  };

  // ─────────────────────────────────────────────────────────────────────────────
  // Logger middlewares y utilidades 
  // Tipamos como RequestHandler de Express para autocompletado en app.use(...)
  export type RequestLogMiddleware = import('express').RequestHandler;

  /**
   * Middleware de logging principal (express-winston) → app.use(requestLog)
   */
  export const requestLog: RequestLogMiddleware;

  /**
   * Middleware de logging alterno para reportería → app.use(requestLogReportes)
   */
  export const requestLogReportes: RequestLogMiddleware;

  /**
   * Valida variables de configuración. Imprime tabla y puede hacer process.exit(1)
   * si hay faltantes. Recibe un objeto de configuración llave/valor.
   */
  export function checkAttributeValues(cf: Record<string, any>): void;

  /**
   * Así lo consume `app.ts`: `loggerController.requestLog` y
   * `loggerController.checkAttributeValues(config)`.
   */
  export const loggerController: {
    requestLog: RequestLogMiddleware;
    requestLogReportes: RequestLogMiddleware;
    checkAttributeValues: (cf: object) => void;
  };
}
