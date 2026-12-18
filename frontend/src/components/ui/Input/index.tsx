import { InputText } from 'primereact/inputtext';
import './styles.scss';
import { applyMask, type InputMask } from '../../../utils/mask';

export interface InputProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  placeholder?: string;
  type?: string;
  disabled?: boolean;
  required?: boolean;
  mask?: InputMask;
}

export const Input = ({
  id,
  label,
  value,
  onChange,
  error,
  placeholder,
  type = 'text',
  disabled,
  required,
  mask,
}: InputProps) => (
  <div className="ui-input">
    <label htmlFor={id} className="ui-input__label">
      {label}
      {required && <span className="ui-input__required">*</span>}
    </label>
    <InputText
      id={id}
      value={value}
      onChange={(e) => onChange(mask ? applyMask(e.target.value, mask) : e.target.value)}
      placeholder={placeholder}
      type={type}
      disabled={disabled}
      className={error ? 'p-invalid' : ''}
    />
    {error && <small className="ui-input__error">{error}</small>}
  </div>
);
