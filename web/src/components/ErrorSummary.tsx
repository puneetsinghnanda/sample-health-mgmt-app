import { useEffect, useRef } from 'react';

interface Props {
  /** Field errors by field key, from the form's own checks or the API's 400 answer. */
  errors: Record<string, string>;
  /** Field key to its label, in form order. */
  labels: Record<string, string>;
}

/** Id of the control for a field key; forms give their controls this id so the summary can link to them. */
export const fieldId = (key: string) => `field-${key}`;

/** "Choose a doctor" reads on its own; an API message such as "must be a valid email" gets its label. */
function summaryText(label: string | undefined, message: string): string {
  return label && /^[a-z]/.test(message) ? `${label}: ${message}` : message;
}

/**
 * HMS-49 REQ-9: after a failed submit, a summary at the top lists every field error and links to the
 * field. Errors not tied to a field stay in the ErrorBanner.
 */
export function ErrorSummary({ errors, labels }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const keys = [...Object.keys(labels).filter((k) => errors[k]), ...Object.keys(errors).filter((k) => !(k in labels))];
  const signature = keys.map((k) => `${k}:${errors[k]}`).join('|');
  useEffect(() => {
    if (signature) ref.current?.focus();
  }, [signature]);
  if (keys.length === 0) return null;
  return (
    <div className="error-summary" role="alert" tabIndex={-1} ref={ref}>
      <h2>{keys.length === 1 ? 'There is a problem' : 'There are problems'}</h2>
      <ul>
        {keys.map((k) => (
          <li key={k}>
            <a
              href={`#${fieldId(k)}`}
              onClick={(e) => {
                const el = document.getElementById(fieldId(k));
                if (el) {
                  e.preventDefault();
                  el.focus();
                }
              }}
            >
              {summaryText(labels[k], errors[k]!)}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
