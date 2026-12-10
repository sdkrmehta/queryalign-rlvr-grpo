import React from 'react';
import { tokenizeSql, SqlTokenKind } from '../../utils/sqlSyntax';

const TOKEN_CLASS: Record<SqlTokenKind, string> = {
  keyword: 'qa-tok-keyword',
  function: 'qa-tok-function',
  string: 'qa-tok-string',
  number: 'qa-tok-number',
  comment: 'qa-tok-comment',
  operator: 'qa-tok-operator',
  ident: 'qa-tok-ident',
  plain: '',
};

interface SqlCodeBlockProps {
  sql: string;
  trailingSpaceForCaret?: boolean;
}

export const SqlCodeTokens: React.FC<SqlCodeBlockProps> = ({
  sql,
  trailingSpaceForCaret = false,
}) => {
  const tokens = tokenizeSql(sql);
  const needsTrailingSpace = trailingSpaceForCaret && sql.endsWith('\n');

  return (
    <>
      {tokens.map((tok, idx) => {
        const cls = TOKEN_CLASS[tok.kind];
        return cls ? (
          <span key={idx} className={cls}>
            {tok.text}
          </span>
        ) : (
          <React.Fragment key={idx}>{tok.text}</React.Fragment>
        );
      })}
      {needsTrailingSpace ? ' ' : null}
    </>
  );
};
