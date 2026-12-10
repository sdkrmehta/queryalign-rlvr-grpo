export type SqlTokenKind =
  | 'keyword'
  | 'function'
  | 'string'
  | 'number'
  | 'comment'
  | 'operator'
  | 'ident'
  | 'plain';

export interface SqlToken {
  kind: SqlTokenKind;
  text: string;
}

const SQL_KEYWORDS = new Set([
  'SELECT',
  'FROM',
  'WHERE',
  'AND',
  'OR',
  'NOT',
  'IN',
  'IS',
  'NULL',
  'LIKE',
  'GLOB',
  'BETWEEN',
  'EXISTS',
  'JOIN',
  'INNER',
  'LEFT',
  'RIGHT',
  'FULL',
  'OUTER',
  'CROSS',
  'NATURAL',
  'ON',
  'USING',
  'GROUP',
  'BY',
  'HAVING',
  'ORDER',
  'ASC',
  'DESC',
  'LIMIT',
  'OFFSET',
  'UNION',
  'INTERSECT',
  'EXCEPT',
  'ALL',
  'DISTINCT',
  'AS',
  'CASE',
  'WHEN',
  'THEN',
  'ELSE',
  'END',
  'CAST',
  'WITH',
  'RECURSIVE',
  'OVER',
  'PARTITION',
  'FILTER',
  'WINDOW',
  'VALUES',
  'ROW',
  'ROWS',
  'RANGE',
  'UNBOUNDED',
  'PRECEDING',
  'FOLLOWING',
  'CURRENT',
  'COLLATE',
  'NOCASE',
  'ISNULL',
  'NOTNULL',
  'NULLS',
  'FIRST',
  'LAST',
  'INTEGER',
  'INT',
  'TEXT',
  'REAL',
  'NUMERIC',
  'BLOB',
  'BOOLEAN',
  'VARCHAR',
  'CHAR',
  'FLOAT',
  'DOUBLE',
  'DECIMAL',
  'TRUE',
  'FALSE',
]);

const SQL_FUNCTIONS = new Set([
  'COUNT',
  'SUM',
  'AVG',
  'MIN',
  'MAX',
  'COALESCE',
  'IFNULL',
  'NULLIF',
  'ABS',
  'ROUND',
  'LENGTH',
  'LOWER',
  'UPPER',
  'TRIM',
  'LTRIM',
  'RTRIM',
  'SUBSTR',
  'SUBSTRING',
  'INSTR',
  'REPLACE',
  'STRFTIME',
  'DATE',
  'DATETIME',
  'TIME',
  'JULIANDAY',
  'GROUP_CONCAT',
  'TOTAL',
  'TYPEOF',
  'PRINTF',
  'ROW_NUMBER',
  'RANK',
  'DENSE_RANK',
  'NTILE',
  'LAG',
  'LEAD',
  'FIRST_VALUE',
  'LAST_VALUE',
]);

/**
 * Lossless SQL tokenizer for SQLite/SQLGlot queries.
 * Concatenating all returned token texts reproduces the exact input string,
 * keeping overlaid textarea carets pixel-aligned.
 */
export function tokenizeSql(input: string): SqlToken[] {
  const tokens: SqlToken[] = [];
  let i = 0;
  const len = input.length;

  while (i < len) {
    const ch = input[i];

    // Whitespace
    if (/\s/.test(ch)) {
      let j = i + 1;
      while (j < len && /\s/.test(input[j])) j++;
      tokens.push({ kind: 'plain', text: input.slice(i, j) });
      i = j;
      continue;
    }

    // Line comment: -- ...
    if (ch === '-' && input[i + 1] === '-') {
      let j = i + 2;
      while (j < len && input[j] !== '\n') j++;
      tokens.push({ kind: 'comment', text: input.slice(i, j) });
      i = j;
      continue;
    }

    // Block comment: /* ... */
    if (ch === '/' && input[i + 1] === '*') {
      let j = i + 2;
      while (j < len && !(input[j] === '*' && input[j + 1] === '/')) j++;
      j = Math.min(len, j + 2);
      tokens.push({ kind: 'comment', text: input.slice(i, j) });
      i = j;
      continue;
    }

    // Single-quoted string literal
    if (ch === "'") {
      let j = i + 1;
      while (j < len) {
        if (input[j] === "'" && input[j + 1] === "'") {
          j += 2;
          continue;
        }
        if (input[j] === "'") {
          j++;
          break;
        }
        j++;
      }
      tokens.push({ kind: 'string', text: input.slice(i, j) });
      i = j;
      continue;
    }

    // Double-quoted or backtick identifier
    if (ch === '"' || ch === '`') {
      const quote = ch;
      let j = i + 1;
      while (j < len && input[j] !== quote) j++;
      j = Math.min(len, j + 1);
      tokens.push({ kind: 'ident', text: input.slice(i, j) });
      i = j;
      continue;
    }

    // Numeric literal
    if (/[0-9]/.test(ch)) {
      let j = i + 1;
      while (j < len && /[0-9.]/.test(input[j])) j++;
      tokens.push({ kind: 'number', text: input.slice(i, j) });
      i = j;
      continue;
    }

    // Word: keyword, function, or identifier
    if (/[A-Za-z_]/.test(ch)) {
      let j = i + 1;
      while (j < len && /[A-Za-z0-9_$]/.test(input[j])) j++;
      const word = input.slice(i, j);
      const upper = word.toUpperCase();

      // Peek past whitespace for '(' to classify SQL functions cleanly
      let peek = j;
      while (peek < len && (input[peek] === ' ' || input[peek] === '\t')) peek++;
      const isCall = input[peek] === '(';

      if (SQL_FUNCTIONS.has(upper) && isCall) {
        tokens.push({ kind: 'function', text: word });
      } else if (SQL_KEYWORDS.has(upper)) {
        tokens.push({ kind: 'keyword', text: word });
      } else {
        tokens.push({ kind: 'ident', text: word });
      }
      i = j;
      continue;
    }

    // Multi-char operators
    const two = input.slice(i, i + 2);
    if (['<=', '>=', '<>', '!=', '||'].includes(two)) {
      tokens.push({ kind: 'operator', text: two });
      i += 2;
      continue;
    }

    // Single-char operators & punctuation
    if ('=<>+-*/%(),.;'.includes(ch)) {
      tokens.push({ kind: 'operator', text: ch });
      i += 1;
      continue;
    }

    tokens.push({ kind: 'plain', text: ch });
    i += 1;
  }

  return tokens;
}

/**
 * Clean SQL formatter that preserves strings/comments while normalizing keyword casing
 * and breaking major clauses onto clean lines for readability.
 */
export function formatSqlText(sql: string): string {
  const tokens = tokenizeSql(sql);
  const cased = tokens
    .map(tok => {
      if (tok.kind === 'keyword' || tok.kind === 'function') {
        return tok.text.toUpperCase();
      }
      return tok.text;
    })
    .join('');

  // If the query is already multi-line, preserve user formatting with normalized casing.
  if (cased.includes('\n')) {
    return cased.trim();
  }

  const lineBreakKeywords = new Set([
    'FROM',
    'WHERE',
    'JOIN',
    'INNER',
    'LEFT',
    'RIGHT',
    'FULL',
    'OUTER',
    'CROSS',
    'GROUP',
    'HAVING',
    'ORDER',
    'LIMIT',
    'OFFSET',
    'UNION',
    'INTERSECT',
    'EXCEPT',
  ]);

  const formattedTokens = tokenizeSql(cased);
  let out = '';
  let parenDepth = 0;
  for (let i = 0; i < formattedTokens.length; i++) {
    const tok = formattedTokens[i];
    const prev = formattedTokens[i - 1];

    if (tok.kind === 'operator') {
      if (tok.text === '(') parenDepth += 1;
      else if (tok.text === ')' && parenDepth > 0) parenDepth -= 1;
    }

    if (tok.kind === 'plain') {
      if (out.length > 0 && !out.endsWith(' ') && !out.endsWith('\n')) {
        out += ' ';
      }
      continue;
    }

    if (tok.kind === 'keyword' && parenDepth === 0) {
      const upper = tok.text;
      const prevUpper = prev?.kind === 'plain' ? formattedTokens[i - 2]?.text?.toUpperCase() : '';
      const isSecondPartOfCompound =
        (upper === 'JOIN' &&
          ['LEFT', 'RIGHT', 'INNER', 'OUTER', 'FULL', 'CROSS', 'NATURAL'].includes(
            prevUpper || ''
          )) ||
        (upper === 'ALL' && prevUpper === 'UNION');

      if (lineBreakKeywords.has(upper) && !isSecondPartOfCompound && out.trim().length > 0) {
        out = out.replace(/[ \t]+$/, '') + '\n' + upper;
        continue;
      }
    }

    out += tok.text;
  }

  return out.trim();
}
