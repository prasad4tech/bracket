import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { ErrorCode } from '@worldcup/shared';
import type { ErrorCodeType } from '@worldcup/shared';

/** Map error codes to HTTP status codes */
const ERROR_STATUS_MAP: Record<ErrorCodeType, number> = {
  [ErrorCode.VALIDATION_ERROR]: 400,
  [ErrorCode.AUTH_ERROR]: 401,
  [ErrorCode.FORBIDDEN]: 403,
  [ErrorCode.NOT_FOUND]: 404,
  [ErrorCode.CONFLICT]: 409,
};

export type LambdaHandler = (
  event: APIGatewayProxyEvent,
) => Promise<APIGatewayProxyResult>;

/**
 * Application error thrown by handlers.
 * Maps directly to an ErrorResponse with a known error code.
 */
export class AppError extends Error {
  constructor(
    public readonly code: ErrorCodeType,
    message: string,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

/**
 * Wraps a Lambda handler with error handling.
 * Catches AppError instances and DynamoDB conditional check failures,
 * mapping them to the appropriate HTTP status codes.
 */
export function withErrorHandler(handler: LambdaHandler): LambdaHandler {
  return async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    try {
      return await handler(event);
    } catch (err: unknown) {
      if (err instanceof AppError) {
        const statusCode = ERROR_STATUS_MAP[err.code] ?? 500;
        return {
          statusCode,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            error: { code: err.code, message: err.message },
          }),
        };
      }

      // DynamoDB ConditionalCheckFailedException → 409
      if (isDynamoConditionalCheckError(err)) {
        return {
          statusCode: 409,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            error: {
              code: ErrorCode.CONFLICT,
              message: 'A conflicting operation occurred. The resource may already exist.',
            },
          }),
        };
      }

      // Unknown errors → 500 with generic message
      console.error('Unhandled error:', err);
      return {
        statusCode: 500,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          error: {
            code: 'INTERNAL_ERROR',
            message: 'An unexpected error occurred.',
          },
        }),
      };
    }
  };
}

function isDynamoConditionalCheckError(err: unknown): boolean {
  if (err && typeof err === 'object' && 'name' in err) {
    return (err as { name: string }).name === 'ConditionalCheckFailedException';
  }
  return false;
}
