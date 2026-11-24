import {
    responsesServices,
} from '2020-71_mp_biblioteca-morpheus-utilidades';
import { IApiAstreaErrorResponse, IApiAstreaResponse } from '../../interfaces';
import Joi from 'joi';

export const getHeader = (
    headers: Record<string, string | string[] | undefined>,
    name: string
): string | undefined => {
    const value = headers[name.toLowerCase()];
    return Array.isArray(value) ? value[0] : value;
};

export const responsesServicesError = (
    msg: string
): IApiAstreaErrorResponse => {
    return responsesServices.error(msg) as IApiAstreaErrorResponse;
};

export const responsesServicesSuccess = <T extends Record<string, any>>(
  object: T,
  msg = 'Operación exitosa'
): IApiAstreaResponse<T> => {
  return responsesServices.success(object, msg) as IApiAstreaResponse<T>;
};

export const getJoiErrorMessage = (error?: Joi.ValidationError | null): string => {
    const details = error?.details;
    if (!details) return 'Error desconocido';
    return details.map((e: any) => e.message).join(', ');
};