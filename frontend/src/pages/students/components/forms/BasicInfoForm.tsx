import { useFormik } from 'formik';
import * as yup from 'yup';
import { Input } from '../../../../components/ui/Input';
import { applyMask } from '../../../../utils/mask';
import { Select } from '../../../../components/ui/Select';
import { Button } from '../../../../components/ui/Button';
import type { Student } from '../../api/studentsApi';
import { isMinorFromBirthday } from '../../utils/age';
import { brToIso, isoToBr, isValidBrDate } from '../../../../utils/formatDate';
import { KINSHIP_OPTIONS, KINSHIP_VALUES, STATUS_OPTIONS } from '../../utils/profileOptions';
import { AddressFields } from '../AddressFields';
import { addressPayload, addressSchema, type AddressValues } from '../../utils/address';

const SEX_OPTIONS     = [{ label: 'Masculino', value: 0 }, { label: 'Feminino', value: 1 }];
const COLOR_OPTIONS   = [
  { label: 'Branca', value: 0 }, { label: 'Preta', value: 1 }, { label: 'Amarela', value: 2 },
  { label: 'Parda', value: 3 }, { label: 'Indígena', value: 4 }, { label: 'Não declarado', value: 5 },
];
const ZONE_OPTIONS    = [{ label: 'Urbana', value: 0 }, { label: 'Rural', value: 1 }];
const TURNO_OPTIONS   = [
  { label: 'Manhã', value: 'Manhã' }, { label: 'Tarde', value: 'Tarde' },
  { label: 'Noite', value: 'Noite' }, { label: 'Integral', value: 'Integral' },
];

const DATE_RE  = /^\d{2}\/\d{2}\/\d{4}$/;
const CPF_RE   = /^\d{3}\.\d{3}\.\d{3}-\d{2}$/;
const PHONE_RE = /^\(\d{2}\) \d{4,5}-\d{4}$/;

const schema = yup.object({
  name:       yup.string().required('Obrigatório'),
  birthday:   yup.string().matches(DATE_RE, 'Use DD/MM/AAAA')
    .test('valid-date', 'Data inexistente', (v) => !v || isValidBrDate(v)).required('Obrigatório'),
  cpf:        yup.string().optional().test('cpf', 'CPF inválido', (v) => !v || CPF_RE.test(v)),
  sex:        yup.number().min(0).required('Obrigatório'),
  color_race: yup.number().min(0).required('Obrigatório'),
  zone:       yup.number().min(0).required('Obrigatório'),
  turno:      yup.string().nullable().optional(),

  telephone: yup.string().when('birthday', ([birthday], s) =>
    isMinorFromBirthday(birthday)
      ? s.test('phone', 'Use (11) 99999-9999', (v) => !v || PHONE_RE.test(v))
      : s.required('Obrigatório').matches(PHONE_RE, 'Use (11) 99999-9999'),
  ),

  responsable_name: yup.string().when('birthday', ([birthday], s) =>
    isMinorFromBirthday(birthday)
      ? s.required('Obrigatório').min(2, 'Nome muito curto')
      : s.optional(),
  ),

  responsable_cpf: yup.string().when('birthday', ([birthday], s) =>
    isMinorFromBirthday(birthday)
      ? s.required('Obrigatório').matches(CPF_RE, 'CPF inválido')
      : s.test('cpf', 'CPF inválido', (v) => !v || CPF_RE.test(v)),
  ),

  responsable_telephone: yup.string().when('birthday', ([birthday], s) =>
    isMinorFromBirthday(birthday)
      ? s.required('Obrigatório').matches(PHONE_RE, 'Use (11) 99999-9999')
      : s.test('phone', 'Use (11) 99999-9999', (v) => !v || PHONE_RE.test(v)),
  ),

  responsable_email: yup.string().when('birthday', ([birthday], s) =>
    isMinorFromBirthday(birthday)
      ? s.required('Obrigatório').email('E-mail inválido')
      : s.email('E-mail inválido').optional(),
  ),

  kinship: yup.string().nullable().when('birthday', ([birthday], s) =>
    isMinorFromBirthday(birthday)
      ? s.required('Obrigatório').oneOf(KINSHIP_VALUES, 'Obrigatório')
      : s.optional(),
  ),
  kinship_description:    yup.string(),
  deficiency_description: yup.string(),
  status:                 yup.string().required('Obrigatório'),

  is_legal_responsible:         yup.boolean(),
  image_sharing_not_authorized: yup.boolean(),
  ...addressSchema,
});

interface Props {
  student: Student;
  onSubmit: (data: Record<string, unknown>) => void;
  loading?: boolean;
  onCancel: () => void;
}

export const BasicInfoForm = ({ student, onSubmit, loading, onCancel }: Props) => {
  const formik = useFormik({
    initialValues: {
      name:       student.name,
      birthday:   isoToBr(student.birthday),
      cpf:        applyMask(student.cpf, 'cpf'),
      sex:        student.sex,
      color_race: student.color_race,
      zone:       student.zone,
      deficiency: student.deficiency,
      deficiency_description: student.deficiency_description ?? '',
      turno:      student.turno ?? null,
      status:     student.status ?? 'ACTIVE',
      telephone:                    applyMask(student.telephone, 'phone'),
      responsable_name:             student.responsable_name             ?? '',
      responsable_cpf:              applyMask(student.responsable_cpf, 'cpf'),
      responsable_telephone:        applyMask(student.responsable_telephone, 'phone'),
      responsable_email:            student.responsable_email            ?? '',
      is_legal_responsible:         student.is_legal_responsible         ?? false,
      image_sharing_not_authorized: student.image_sharing_not_authorized ?? false,
      kinship:                      student.kinship === 'NAO_DEFINIDO' ? null : (student.kinship ?? null),
      kinship_description:          student.kinship_description          ?? '',
      cep:          applyMask(student.cep, 'cep'),
      address:      student.address      ?? '',
      number:       student.number       ?? '',
      complement:   student.complement   ?? '',
      neighborhood: student.neighborhood ?? '',
      state_fk:     student.state_fk     ?? null,
      city_fk:      student.city_fk      ?? null,
    },
    validationSchema: schema,
    // CPF, telefone e CEP vão com máscara; o backend grava somente os dígitos.
    onSubmit: (v) => onSubmit({
      ...v,
      birthday:               brToIso(v.birthday),
      cpf:                    v.cpf || null,
      telephone:              v.telephone || null,
      responsable_cpf:        v.responsable_cpf || null,
      responsable_telephone:  v.responsable_telephone || null,
      deficiency_description: v.deficiency ? v.deficiency_description || null : null,
      kinship:                v.kinship || null,
      kinship_description:    v.kinship_description || null,
      ...addressPayload(v),
    }),
  });

  const isMinor = isMinorFromBirthday(formik.values.birthday);
  const setAddressField = (field: keyof AddressValues, value: unknown) => formik.setFieldValue(field, value);

  return (
    <form onSubmit={formik.handleSubmit} noValidate className="detail-form">
      <div className="detail-form__grid">
        <Input
          id="bi-name"
          label="Nome completo"
          value={formik.values.name}
          onChange={(v) => formik.setFieldValue('name', v)}
          error={formik.touched.name ? formik.errors.name : undefined}
          required
        />
        <Input
          id="bi-birthday"
          label="Data de nascimento"
          value={formik.values.birthday}
          onChange={(v) => formik.setFieldValue('birthday', v)}
          error={formik.touched.birthday ? formik.errors.birthday : undefined}
          placeholder="DD/MM/AAAA"
          mask="date"
          required
        />
        <Input
          id="bi-cpf"
          label="CPF"
          value={formik.values.cpf}
          onChange={(v) => formik.setFieldValue('cpf', v)}
          error={formik.touched.cpf ? formik.errors.cpf : undefined}
          placeholder="000.000.000-00"
          mask="cpf"
        />
        <Select
          id="bi-sex"
          label="Sexo"
          value={formik.values.sex}
          onChange={(v) => formik.setFieldValue('sex', v)}
          options={SEX_OPTIONS}
          error={formik.touched.sex ? formik.errors.sex : undefined}
          required
        />
        <Select
          id="bi-color_race"
          label="Cor/Raça"
          value={formik.values.color_race}
          onChange={(v) => formik.setFieldValue('color_race', v)}
          options={COLOR_OPTIONS}
          error={formik.touched.color_race ? formik.errors.color_race : undefined}
          required
        />
        <Select
          id="bi-zone"
          label="Zona"
          value={formik.values.zone}
          onChange={(v) => formik.setFieldValue('zone', v)}
          options={ZONE_OPTIONS}
          error={formik.touched.zone ? formik.errors.zone : undefined}
          required
        />
        <Select
          id="bi-turno"
          label="Turno"
          value={formik.values.turno}
          onChange={(v) => formik.setFieldValue('turno', v)}
          options={TURNO_OPTIONS}
          error={formik.touched.turno ? formik.errors.turno : undefined}
          required
        />
        <Select
          id="bi-status"
          label="Situação do cadastro"
          value={formik.values.status}
          onChange={(v) => formik.setFieldValue('status', v)}
          options={STATUS_OPTIONS}
          error={formik.touched.status ? formik.errors.status : undefined}
          required
        />
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', paddingTop: '1.5rem' }}>
          <input
            type="checkbox"
            id="bi-deficiency"
            checked={formik.values.deficiency}
            onChange={(e) => formik.setFieldValue('deficiency', e.target.checked)}
          />
          <label htmlFor="bi-deficiency" style={{ fontSize: '0.875rem', cursor: 'pointer' }}>
            Possui deficiência
          </label>
        </div>
        {formik.values.deficiency && (
          <Input
            id="bi-deficiency_description"
            label="Descrição da deficiência"
            value={formik.values.deficiency_description}
            onChange={(v) => formik.setFieldValue('deficiency_description', v)}
            placeholder="Ex.: deficiência visual"
          />
        )}
      </div>

      <h3 style={{ fontSize: '0.875rem', fontWeight: 600, margin: '1.5rem 0 0.75rem', color: 'var(--color-text-secondary, #666)' }}>
        Endereço
      </h3>
      <div className="detail-form__grid">
        <AddressFields
          idPrefix="bi"
          values={formik.values}
          errors={formik.errors}
          touched={formik.touched}
          setField={setAddressField}
        />
      </div>

      <h3 style={{ fontSize: '0.875rem', fontWeight: 600, margin: '1.5rem 0 0.75rem', color: 'var(--color-text-secondary, #666)' }}>
        Responsável e contato
      </h3>
      <div className="detail-form__grid">
        {!isMinor && (
          <Input
            id="bi-telephone"
            label="Telefone"
            value={formik.values.telephone}
            onChange={(v) => formik.setFieldValue('telephone', v)}
            error={formik.touched.telephone ? formik.errors.telephone : undefined}
            placeholder="(11) 99999-9999"
            mask="phone"
            required
          />
        )}

        {isMinor && (
          <>
            <Input
              id="bi-responsable_name"
              label="Nome do responsável"
              value={formik.values.responsable_name}
              onChange={(v) => formik.setFieldValue('responsable_name', v)}
              error={formik.touched.responsable_name ? formik.errors.responsable_name : undefined}
              placeholder="Nome completo"
              required
            />
            <Select
              id="bi-kinship"
              label="Parentesco"
              value={formik.values.kinship}
              onChange={(v) => formik.setFieldValue('kinship', v)}
              options={KINSHIP_OPTIONS}
              error={formik.touched.kinship ? formik.errors.kinship : undefined}
              required
            />
            <Input
              id="bi-kinship_description"
              label="Descrição do parentesco"
              value={formik.values.kinship_description}
              onChange={(v) => formik.setFieldValue('kinship_description', v)}
              placeholder="Opcional"
            />
            <Input
              id="bi-responsable_cpf"
              label="CPF do responsável"
              value={formik.values.responsable_cpf}
              onChange={(v) => formik.setFieldValue('responsable_cpf', v)}
              error={formik.touched.responsable_cpf ? formik.errors.responsable_cpf : undefined}
              placeholder="000.000.000-00"
              mask="cpf"
              required
            />
            <Input
              id="bi-responsable_telephone"
              label="Telefone do responsável"
              value={formik.values.responsable_telephone}
              onChange={(v) => formik.setFieldValue('responsable_telephone', v)}
              error={formik.touched.responsable_telephone ? formik.errors.responsable_telephone : undefined}
              placeholder="(11) 99999-9999"
              mask="phone"
              required
            />
            <Input
              id="bi-responsable_email"
              label="E-mail do responsável"
              value={formik.values.responsable_email}
              onChange={(v) => formik.setFieldValue('responsable_email', v)}
              error={formik.touched.responsable_email ? formik.errors.responsable_email : undefined}
              placeholder="email@exemplo.com"
              required
            />
            <Input
              id="bi-telephone"
              label="Telefone do aluno"
              value={formik.values.telephone}
              onChange={(v) => formik.setFieldValue('telephone', v)}
              error={formik.touched.telephone ? formik.errors.telephone : undefined}
              placeholder="(11) 99999-9999"
              mask="phone"
            />
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <input
                type="checkbox"
                id="bi-is_legal_responsible"
                checked={formik.values.is_legal_responsible}
                onChange={(e) => formik.setFieldValue('is_legal_responsible', e.target.checked)}
              />
              <label htmlFor="bi-is_legal_responsible" style={{ fontSize: '0.875rem', cursor: 'pointer' }}>
                É responsável legal
              </label>
            </div>
          </>
        )}

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <input
            type="checkbox"
            id="bi-image_sharing_not_authorized"
            checked={formik.values.image_sharing_not_authorized}
            onChange={(e) => formik.setFieldValue('image_sharing_not_authorized', e.target.checked)}
          />
          <label htmlFor="bi-image_sharing_not_authorized" style={{ fontSize: '0.875rem', cursor: 'pointer' }}>
            Não autoriza compartilhamento de imagem
          </label>
        </div>
      </div>

      <div className="detail-form__actions">
        <Button label="Cancelar" variant="ghost" onClick={onCancel} type="button" />
        <Button label="Salvar" type="submit" loading={loading} />
      </div>
    </form>
  );
};
