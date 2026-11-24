export const loggerController = {
  requestLog: (req: any, res: any, next: any) => next(),
  checkAttributeValues: () => console.log('[MOCK] checkAttributeValues'),
};

export const oauthController = {
  verify: (req: any, res: any, next: any) => next(), // mock del middleware que deja pasar
};

export const responsesServices = {
  success: (obj: any, msg = '') => ({ valid: true, msg, data: obj }),
  error: (msg: string) => ({ valid: false, msg }),
};

export const generalServices = {
  validarCamposRequeridos: jest.fn(),
};