import { useId, type ReactElement, type ReactNode } from 'react';
import { cloneElement, isValidElement } from 'react';

interface Props {
  label: string;
  error?: string;
  hint?: ReactNode;
  required?: boolean;
  optional?: boolean;
  children: ReactElement;
}

/** A labelled form control with its field error (PRD NFR-8: labelled fields). */
export function Field({ label, error, hint, required, optional, children }: Props) {
  const id = useId();
  const errorId = `${id}-error`;
  const labelId = `${id}-label`;
  // Custom controls (Select, DatePicker) render a button, so they are named from the label by id as well.
  const custom = isValidElement(children) && typeof children.type !== 'string';
  const control = isValidElement<Record<string, unknown>>(children)
    ? cloneElement(children, {
        id,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': error ? errorId : undefined,
        ...(custom ? { 'aria-labelledby': labelId } : {}),
      })
    : children;
  return (
    <div className="field">
      <label id={labelId} htmlFor={id}>
        {label}
        {required && <span aria-hidden="true"> *</span>}
        {optional && <span className="label-optional"> (optional)</span>}
      </label>
      {control}
      {hint && <small className="muted">{hint}</small>}
      {error && (
        <small id={errorId} className="field-error">
          {error}
        </small>
      )}
    </div>
  );
}
