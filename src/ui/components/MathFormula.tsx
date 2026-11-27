import React, { useMemo } from 'react';
import katex from 'katex';

/**
 * Synchronous, offline KaTeX math formula component (ADR-12).
 * Only receives trusted internal LaTeX templates — never untrusted user input.
 */
export const MathFormula: React.FC<{
  tex: string;
  displayMode?: boolean;
  className?: string;
}> = ({ tex, displayMode = false, className = '' }) => {
  const html = useMemo(() => {
    try {
      return katex.renderToString(tex, {
        displayMode,
        throwOnError: false,
        strict: false,
      });
    } catch {
      return tex;
    }
  }, [tex, displayMode]);

  return (
    <span
      className={className}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};
