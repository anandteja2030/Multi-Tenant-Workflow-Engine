import { NodeExecutionError } from './execution.errors.js';

const EXPRESSION_PATTERN =
  /^([A-Za-z_][A-Za-z0-9_.-]*)\s*(===|!==|==|!=|>=|<=|>|<)\s*(.+)$/;

function parseLiteral(raw) {
  const value = raw.trim();

  if (
    (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
    (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
  ) {
    return value.slice(1, -1);
  }
  if (/^-?\d+(?:\.\d+)?$/.test(value)) {
    return Number(value);
  }
  if (value === 'true') {
    return true;
  }
  if (value === 'false') {
    return false;
  }
  if (value === 'null') {
    return null;
  }

  throw new NodeExecutionError(
    'INVALID_CONDITION_EXPRESSION',
    'The right side of a condition must be a quoted string, number, true, false, or null.',
  );
}

/**
 * Parses a deliberately small expression language: `path operator literal`.
 * It never evaluates JavaScript and cannot call functions or access globals.
 */
export function parseConditionExpression(expression) {
  if (typeof expression !== 'string' || expression.trim().length === 0) {
    throw new NodeExecutionError(
      'INVALID_CONDITION_EXPRESSION',
      'A condition expression is required.',
    );
  }

  const trimmed = expression.trim();
  if (trimmed.length > 1000) {
    throw new NodeExecutionError(
      'INVALID_CONDITION_EXPRESSION',
      'Condition expression must be at most 1000 characters.',
    );
  }

  const match = EXPRESSION_PATTERN.exec(trimmed);
  if (!match) {
    throw new NodeExecutionError(
      'INVALID_CONDITION_EXPRESSION',
      'Condition expression must use: path operator literal (for example order.total > 100).',
    );
  }

  const [, path, rawOperator, rawLiteral] = match;
  const operator = rawOperator === '===' ? '==' : rawOperator === '!==' ? '!=' : rawOperator;

  return {
    path,
    operator,
    right: parseLiteral(rawLiteral),
  };
}

function resolvePath(input, path) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    return undefined;
  }

  const parts = path.startsWith('input.') ? path.slice('input.'.length).split('.') : path.split('.');
  let current = input;

  for (const part of parts) {
    if (current === null || current === undefined || typeof current !== 'object') {
      return undefined;
    }
    if (!Object.prototype.hasOwnProperty.call(current, part)) {
      return undefined;
    }
    current = current[part];
  }

  return current;
}

export function evaluateCondition(parsedExpression, input) {
  const left = resolvePath(input, parsedExpression.path);
  const right = parsedExpression.right;

  if (left === undefined) {
    return false;
  }

  switch (parsedExpression.operator) {
    case '==':
      return left === right;
    case '!=':
      return left !== right;
    case '>':
      return typeof left === 'number' && typeof right === 'number' && left > right;
    case '>=':
      return typeof left === 'number' && typeof right === 'number' && left >= right;
    case '<':
      return typeof left === 'number' && typeof right === 'number' && left < right;
    case '<=':
      return typeof left === 'number' && typeof right === 'number' && left <= right;
    default:
      return false;
  }
}
