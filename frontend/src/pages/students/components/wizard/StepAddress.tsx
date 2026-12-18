import { useFormik } from 'formik';
import * as yup from 'yup';
import { Button } from '../../../../components/ui/Button';
import { AddressFields } from '../AddressFields';
import { addressSchema, type AddressValues } from '../../utils/address';

interface Props {
  onNext: (data: Record<string, unknown>) => void;
  initial: Record<string, unknown>;
  loading?: boolean;
}

export const StepAddress = ({ onNext, initial, loading }: Props) => {
  const formik = useFormik<AddressValues>({
    initialValues: {
      cep:          (initial.cep as string)          ?? '',
      address:      (initial.address as string)      ?? '',
      number:       (initial.number as string)       ?? '',
      complement:   (initial.complement as string)   ?? '',
      neighborhood: (initial.neighborhood as string) ?? '',
      state_fk:     (initial.state_fk as number)     ?? null,
      city_fk:      (initial.city_fk as number)      ?? null,
    },
    validationSchema: yup.object(addressSchema),
    onSubmit: (values) => onNext(values as unknown as Record<string, unknown>),
  });

  return (
    <form onSubmit={formik.handleSubmit} noValidate className="wizard-step">
      <h2 className="wizard-step__title">Endereço</h2>

      <div className="wizard-step__grid">
        <AddressFields
          idPrefix="addr"
          values={formik.values}
          errors={formik.errors}
          touched={formik.touched}
          setField={(field, value) => formik.setFieldValue(field, value)}
        />
      </div>

      <div className="wizard-step__footer">
        <Button label="Continuar" type="submit" fullWidth size="lg" loading={loading} />
      </div>
    </form>
  );
};
