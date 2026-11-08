import type { DocumentDef, DocumentScript } from '@content/schemas/document.schema';
import type { CSSProperties, ReactElement, ReactNode, Ref } from 'react';
import styles from './DocumentSheet.module.css';
import { fontStack, PAPER_FONTS } from './document-fonts';

export type DocumentSheetProps = {
  readonly def: DocumentDef;
  readonly script: DocumentScript;
  /** No laying-down or ink fade (Reduce Motion). */
  readonly still: boolean;
  /** The paper (it scrolls and takes focus). */
  readonly paperRef: Ref<HTMLElement>;
};

const paragraphs = (body: readonly string[]): ReactNode =>
  body.map((text) => <p key={text}>{text}</p>);

/** What is on the page, laid out as that kind of paper has it. */
function pageContent(def: DocumentDef, script: DocumentScript): ReactElement {
  const body = def.body[script];
  switch (def.style) {
    case 'handwritten':
      return (
        <>
          {def.date && <p className={styles.date}>{def.date}</p>}
          <div className={styles.lines}>{paragraphs(body)}</div>
          {def.from && <p className={styles.signature}>{def.from[script]}</p>}
        </>
      );
    case 'typed':
      return (
        <>
          {def.from && <p className={styles.letterhead}>{def.from[script]}</p>}
          {def.date && <p className={styles.date}>{def.date}</p>}
          <p className={styles.subject}>{def.title[script]}</p>
          <div className={styles.typescript}>{paragraphs(body)}</div>
          {def.date && (
            <span className={styles.stamp} aria-hidden="true">
              {def.date}
            </span>
          )}
        </>
      );
    case 'printed':
      return (
        <>
          {def.from && (
            <header className={styles.masthead}>
              <p className={styles.paperName}>{def.from[script]}</p>
              {def.date && <p className={styles.dateline}>{def.date}</p>}
            </header>
          )}
          <h3 className={styles.headline}>{def.title[script]}</h3>
          <div className={styles.columns}>{paragraphs(body)}</div>
        </>
      );
  }
}

/**
 * One document as its paper (P11.6, GDD §10): handwritten (ruled, foxed, ink a little uneven),
 * typed (a carbon copy's grey ribbon on thin paper, punched and stamped) or printed (newsprint
 * in columns under a masthead). The text is real DOM text in `script`'s language, selectable and
 * zoomable, in the paper's faces (`PAPER_FONTS`); switching script fades the ink in place.
 */
export function DocumentSheet({ def, script, still, paperRef }: DocumentSheetProps): ReactElement {
  const fonts = PAPER_FONTS[def.style];
  // Custom properties aren't in React's CSSProperties type; the stacks come from the registry.
  const faces = {
    '--doc-body': fontStack(fonts.body, fonts.generic),
    '--doc-heading': fontStack(fonts.heading, fonts.generic),
  } as CSSProperties;
  return (
    <article
      ref={paperRef}
      className={[styles.paper, styles[def.style], still ? styles.still : ''].join(' ')}
      style={faces}
      lang={script}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: a page that scrolls must take focus, so keys scroll it and screen readers start on it
      tabIndex={0}
      aria-label={def.title[script]}
      data-testid="document-sheet"
      data-style={def.style}
      data-script={script}
    >
      <div key={script} className={styles.ink}>
        {pageContent(def, script)}
      </div>
    </article>
  );
}
