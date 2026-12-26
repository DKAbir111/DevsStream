import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';

// bad input = 400
export function validate<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;

  const issue = result.error.issues[0];
  const field = issue?.path.join('.');
  throw new BadRequestException(field ? `${field}: ${issue?.message}` : issue?.message);
}

export const idSchema = z.coerce.number().int().positive();
