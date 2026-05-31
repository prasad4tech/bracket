import type { APIGatewayProxyEvent } from 'aws-lambda';
import { ErrorCode } from '@worldcup/shared';
import { withErrorHandler, AppError } from './error-handler.js';

function makeEvent(overrides: Partial<APIGatewayProxyEvent> = {}): APIGatewayProxyEvent {
  return {
    httpMethod: 'GET',
    path: '/',
    headers: {},
    multiValueHeaders: {},
    queryStringParameters: null,
    multiValueQueryStringParameters: null,
    pathParameters: null,
    stageVariables: null,
    requestContext: {} as any,
    body: null,
    isBase64Encoded: false,
    resource: '',
    ...overrides,
  };
}

describe('withErrorHandler', () => {
  it('passes through successful responses', async () => {
    const handler = withErrorHandler(async () => ({
      statusCode: 200,
      body: JSON.stringify({ ok: true }),
    }));

    const result = await handler(makeEvent());
    expect(result.statusCode).toBe(200);
    expect(JSON.parse(result.body)).toEqual({ ok: true });
  });

  it('maps VALIDATION_ERROR to 400', async () => {
    const handler = withErrorHandler(async () => {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'Bad input');
    });

    const result = await handler(makeEvent());
    expect(result.statusCode).toBe(400);
    const body = JSON.parse(result.body);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.error.message).toBe('Bad input');
  });

  it('maps AUTH_ERROR to 401', async () => {
    const handler = withErrorHandler(async () => {
      throw new AppError(ErrorCode.AUTH_ERROR, 'Unauthorized');
    });

    const result = await handler(makeEvent());
    expect(result.statusCode).toBe(401);
  });

  it('maps FORBIDDEN to 403', async () => {
    const handler = withErrorHandler(async () => {
      throw new AppError(ErrorCode.FORBIDDEN, 'Forbidden');
    });

    const result = await handler(makeEvent());
    expect(result.statusCode).toBe(403);
  });

  it('maps NOT_FOUND to 404', async () => {
    const handler = withErrorHandler(async () => {
      throw new AppError(ErrorCode.NOT_FOUND, 'Not found');
    });

    const result = await handler(makeEvent());
    expect(result.statusCode).toBe(404);
  });

  it('maps CONFLICT to 409', async () => {
    const handler = withErrorHandler(async () => {
      throw new AppError(ErrorCode.CONFLICT, 'Conflict');
    });

    const result = await handler(makeEvent());
    expect(result.statusCode).toBe(409);
  });

  it('maps DynamoDB ConditionalCheckFailedException to 409', async () => {
    const handler = withErrorHandler(async () => {
      const err = new Error('Conditional check failed');
      err.name = 'ConditionalCheckFailedException';
      throw err;
    });

    const result = await handler(makeEvent());
    expect(result.statusCode).toBe(409);
    const body = JSON.parse(result.body);
    expect(body.error.code).toBe('CONFLICT');
  });

  it('maps unknown errors to 500 with generic message', async () => {
    const consoleSpy = jest.spyOn(console, 'error').mockImplementation();
    const handler = withErrorHandler(async () => {
      throw new Error('Something broke');
    });

    const result = await handler(makeEvent());
    expect(result.statusCode).toBe(500);
    const body = JSON.parse(result.body);
    expect(body.error.code).toBe('INTERNAL_ERROR');
    expect(body.error.message).toBe('An unexpected error occurred.');
    consoleSpy.mockRestore();
  });

  it('sets Content-Type header on error responses', async () => {
    const handler = withErrorHandler(async () => {
      throw new AppError(ErrorCode.NOT_FOUND, 'Missing');
    });

    const result = await handler(makeEvent());
    expect(result.headers).toEqual({ 'Content-Type': 'application/json' });
  });
});
