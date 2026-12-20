import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { AlertTriangleIcon } from './Icons';

type BaseFieldProps = {
  label: string;
  hint?: string;
  error?: string;
  className?: string;
};

type InputFieldProps = BaseFieldProps & Omit<InputHTMLAttributes<HTMLInputElement>, 'className'>;
type SelectFieldProps = BaseFieldProps & Omit<SelectHTMLAttributes<HTMLSelectElement>, 'className'> & { children: ReactNode };
type TextareaFieldProps = BaseFieldProps & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'className'>;

export function InputField({ label, hint, error, className = '', id, ...props }: InputFieldProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const hintId = hint ? `${fieldId}-hint` : undefined;
  const errorId = error ? `${fieldId}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className={`field ${className}`.trim()}>
      <label className="field-label" htmlFor={fieldId}>{label}</label>
      <input
        id={fieldId}
        className="field-control"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        {...props}
      />
      {hint && <span id={hintId} className="field-hint">{hint}</span>}
      {error && (
        <span id={errorId} className="field-error" role="alert">
          <AlertTriangleIcon size={14} />
          <span>{error}</span>
        </span>
      )}
    </div>
  );
}

export function SelectField({ label, hint, error, className = '', id, children, ...props }: SelectFieldProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const hintId = hint ? `${fieldId}-hint` : undefined;
  const errorId = error ? `${fieldId}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className={`field ${className}`.trim()}>
      <label className="field-label" htmlFor={fieldId}>{label}</label>
      <select
        id={fieldId}
        className="field-control"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        {...props}
      >
        {children}
      </select>
      {hint && <span id={hintId} className="field-hint">{hint}</span>}
      {error && (
        <span id={errorId} className="field-error" role="alert">
          <AlertTriangleIcon size={14} />
          <span>{error}</span>
        </span>
      )}
    </div>
  );
}

export function TextareaField({ label, hint, error, className = '', id, ...props }: TextareaFieldProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const hintId = hint ? `${fieldId}-hint` : undefined;
  const errorId = error ? `${fieldId}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className={`field ${className}`.trim()}>
      <label className="field-label" htmlFor={fieldId}>{label}</label>
      <textarea
        id={fieldId}
        className="field-control"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        {...props}
      />
      {hint && <span id={hintId} className="field-hint">{hint}</span>}
      {error && (
        <span id={errorId} className="field-error" role="alert">
          <AlertTriangleIcon size={14} />
          <span>{error}</span>
        </span>
      )}
    </div>
  );
}
