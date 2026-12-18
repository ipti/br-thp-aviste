import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsDate, ValidateBy } from 'class-validator';
import { parseDateOnly, todayDateOnly } from '../dates';

/**
 * Campo "somente data". Aceita "YYYY-MM-DD" (padrão da API) e, durante a
 * transição, "DD/MM/YYYY"; entrega um Date à meia-noite UTC, pronto para colunas DATE.
 * Formato ou data inexistente (ex.: 31/02) é recusado com 400.
 */
export const DateOnly = (options: { notFuture?: boolean } = {}) =>
  applyDecorators(
    Transform(({ value }) =>
      typeof value === 'string' ? parseDateOnly(value) ?? value : value,
    ),
    IsDate({
      message: ({ property }) => `${property} deve ser uma data válida no formato YYYY-MM-DD`,
    }),
    ...(options.notFuture
      ? [
          ValidateBy({
            name: 'notFutureDate',
            validator: {
              validate: (value) =>
                !(value instanceof Date) || value.getTime() <= todayDateOnly().getTime(),
              defaultMessage: (args) => `${args?.property} não pode ser uma data futura`,
            },
          }),
        ]
      : []),
  );
