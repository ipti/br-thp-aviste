import { useEffect, useRef, useState } from 'react';
import { Menu } from 'primereact/menu';
import type { MenuItem } from 'primereact/menuitem';
import { useFormik } from 'formik';
import { pdf } from '@react-pdf/renderer';
import type { DocumentProps } from '@react-pdf/renderer';
import { useNavigate, useParams } from 'react-router-dom';
import * as yup from 'yup';
import {
  useClassroom,
  useUpdateClassroom,
  useDeleteClassroom,
  useMigrationProjects,
  useSendMigration,
} from './hooks/useClassrooms';
import { useStudents, useDeleteStudent } from '../students/hooks/useStudents';
import { ClassroomForm } from './components/ClassroomForm';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { useAuth } from '../../hooks/useAuth';
import type { Student } from '../students/api/studentsApi';
import {
  migrationErrorsStorage,
  getMigrationConflict,
  type SavedMigrationErrors,
  type MigrationStudentError,
  type MigrationConflict,
  type MigrationOption,
  type SendMigrationPayload,
} from './api/classroomsApi';
import { useConfirm } from '../../components/ui/ConfirmDialog/useConfirm';
import { ClassroomPrescriptionsPDF } from './components/pdf/ClassroomPrescriptionsPDF';
import { TermsBadges } from '../../features/terms/TermsBadges';
import { ClassroomTermsFilters } from '../../features/terms/ClassroomTermsFilters';
import { matchesTermFilter } from '../../features/terms/termsPresentation';
import { useClassroomTerms, useRefreshTerms, useTermsClock } from '../../features/terms/useTerms';
import './styles.scss';

const FIELD_LABELS: Record<string, string> = {
  // dados básicos
  name:        'Nome completo',
  birthday:    'Data de nascimento',
  cpf:         'CPF do aluno',
  sex:         'Sexo',
  color_race:  'Cor/Raça',
  zone:        'Zona (urbana ou rural)',
  deficiency:  'Informação de deficiência',
  // responsável e contato
  telephone:              'Telefone do aluno',
  responsable_name:       'Nome do responsável',
  responsable_cpf:        'CPF do responsável',
  responsable_telephone:  'Telefone do responsável',
  responsable_email:      'E-mail do responsável',
  is_legal_responsible:   'Responsável legal',
  image_sharing_not_authorized: 'Autorização de imagem',
};

function formatErrorTimestamp(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

function fieldLabel(field: string): string {
  return FIELD_LABELS[field] ?? field;
}

function isMigrationValidationError(error: unknown): error is { response: { data: { students: MigrationStudentError[] } } } {
  const data = (error as { response?: { data?: Record<string, unknown> } })?.response?.data;
  return Array.isArray(data?.students) && (data.students as unknown[]).length > 0;
}

function avatarVariant(student: Student): 'green' | 'yellow' | 'red' {
  if (student.points >= 10) return 'red';
  if (student.points >= 5)  return 'yellow';
  return 'green';
}

export const ClassroomDetailPage = () => {
  const { classroomId } = useParams<{ classroomId: string }>();
  const id = Number(classroomId);
  const navigate = useNavigate();
  const { isAdmin, isTriador } = useAuth();

  const actionsMenu = useRef<Menu>(null);
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [syncOnly, setSyncOnly] = useState(true);
  const [showMigrationModal, setShowMigrationModal] = useState(false);
  const [exportingPrescriptions, setExportingPrescriptions] = useState(false);
  const [migrationErrors, setMigrationErrors] = useState<SavedMigrationErrors | null>(null);
  const [migrationConflict, setMigrationConflict] = useState<{
    payload: SendMigrationPayload & { syncOnly: boolean }; conflict: MigrationConflict;
  } | null>(null);
  const { confirmNode, openConfirm } = useConfirm();

  const [termsFilters, setTermsFilters] = useState({ rule: '' });
  const termsQuery = useClassroomTerms(id);
  const refreshTerms = useRefreshTerms('classrooms', id);
  const termsById = new Map(termsQuery.data?.students.map(view => [view.studentId, view]) ?? []);
  const termsNow = useTermsClock(termsQuery.data?.students ?? []);
  const { data: classroom, isLoading } = useClassroom(id);
  const { data: students = [] } = useStudents({ classroomId: id });
  const { data: projects = [], isLoading: loadingProjects } = useMigrationProjects(showMigrationModal);
  const { mutate: updateClassroom, isPending: updating } = useUpdateClassroom();
  const { mutate: deleteClassroom } = useDeleteClassroom();
  const { mutate: deleteStudent } = useDeleteStudent();
  const { mutate: sendMigration, isPending: sendingMigration } = useSendMigration();

  useEffect(() => {
    if (id) setMigrationErrors(migrationErrorsStorage.load(id));
  }, [id]);

  const nowLabel = () =>
    new Date()
      .toLocaleDateString('pt-BR', {
        day: '2-digit', month: '2-digit', year: 'numeric',
        hour: '2-digit', minute: '2-digit',
      })
      .replace(',', ' -') + 'h';

  const downloadPdf = async (element: React.ReactElement<DocumentProps>, filename: string) => {
    const blob = await pdf(element).toBlob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const migrationSchema = yup.object({
    project: yup.number().typeError('Projeto obrigatório').required('Projeto obrigatório'),
    name: yup
      .string()
      .transform((value) => value?.trim())
      .required('Nome obrigatório'),
    year: yup
      .number()
      .typeError('Ano obrigatório')
      .required('Ano obrigatório')
      .integer('Ano inválido')
      .min(1900, 'Ano inválido')
      .max(new Date().getFullYear() + 1, 'Ano inválido'),
  });

  const migrationForm = useFormik({
    initialValues: {
      project: classroom?.meuben_project ? String(classroom.meuben_project) : '',
      name: classroom?.name === classroom?.meuben_source_name
        ? classroom?.meuben_name ?? classroom?.name ?? '' : classroom?.name ?? '',
      year: Number((classroom?.year === classroom?.meuben_source_year ? classroom?.meuben_year : classroom?.year) || classroom?.meuben_year || new Date().getFullYear()),
    },
    enableReinitialize: !showMigrationModal,
    validationSchema: migrationSchema,
    onSubmit: (values) => {
      submitMigration({
        id,
        syncOnly: syncOnly || !!classroom?.meuben_id,
        project: Number(values.project),
        name: values.name.trim(),
        year: Number(values.year),
      });
    },
  });

  function submitMigration(payload: SendMigrationPayload & { syncOnly: boolean }) {
    if (sendingMigration) return;
    setMigrationConflict(null);
    sendMigration(payload, {
      onSuccess: () => {
        migrationErrorsStorage.clear(id);
        setMigrationErrors(null);
        closeMigrationModal();
      },
      onError: (error) => {
        if (isMigrationValidationError(error)) {
          const saved = migrationErrorsStorage.save(id, error.response.data.students);
          setMigrationErrors(saved);
        }
        const conflict = getMigrationConflict(error);
        if (conflict) setMigrationConflict({ payload, conflict });
      },
    });
  }

  const handleMigrationOption = (option: MigrationOption) => {
    if (!migrationConflict) return;
    // Reenvia o payload original, sem repetir escolhas de tentativas anteriores.
    const payload = { ...migrationConflict.payload, idClassroom: undefined, forceCreate: undefined };
    if (option.action === 'FIX_DATA') {
      setMigrationConflict(null);
    } else if (option.action === 'LINK' && option.idClassroom) {
      submitMigration({ ...payload, idClassroom: option.idClassroom });
    } else if (option.action === 'FORCE_CREATE') {
      const affected = migrationConflict.conflict.candidates
        ?.flatMap(candidate => candidate.students?.map(student => student.name) ?? []) ?? [];
      openConfirm({
        title: 'Criar nova turma no MeuBen',
        message: `Será criada uma nova turma "${payload.name}" no MeuBen. Os alunos que já estão em outra turma `
          + 'do mesmo projeto e ano não serão duplicados, mas ficarão matriculados nas duas turmas'
          + (affected.length ? `: ${[...new Set(affected)].join(', ')}.` : '.')
          + ' Deseja continuar?',
        confirmLabel: 'Criar turma',
        // PUT /migration/sync nunca cria turma: a criação forçada sempre vai por POST /migration/send.
        onConfirm: () => submitMigration({ ...payload, syncOnly: false, forceCreate: true }),
      });
    }
  };

  const optionLabel = (option: MigrationOption) => {
    if (option.action === 'FIX_DATA') return 'Corrigir dados';
    if (option.action === 'FORCE_CREATE') return 'Criar nova turma mesmo assim';
    const candidate = migrationConflict?.conflict.candidates?.find(c => c.idClassroom === option.idClassroom);
    return `Vincular à turma ${candidate ? `"${candidate.name}" ` : ''}#${option.idClassroom}`;
  };

  const closeMigrationModal = () => {
    setMigrationConflict(null);
    setShowMigrationModal(false);
  };

  useEffect(() => {
    if (showMigrationModal) migrationForm.resetForm();
    // Reset to the latest initial values only when opening the modal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showMigrationModal]);

  const handleClearMigrationErrors = () => {
    migrationErrorsStorage.clear(id);
    setMigrationErrors(null);
  };

  const handleDeleteClassroom = () => {
    openConfirm({
      title: 'Excluir turma',
      message: 'Deseja excluir esta turma? Todos os alunos serão removidos permanentemente.',
      confirmLabel: 'Excluir',
      onConfirm: () =>
        deleteClassroom(id, {
          onSuccess: () =>
            navigate(classroom?.school_fk ? `/escolas/${classroom.school_fk}` : '/escolas'),
        }),
    });
  };

  const handleExportClassroomPrescriptions = async () => {
    const studentsWithPrescription = students.filter((s) => s.receita_oculos_concluida);
    if (studentsWithPrescription.length === 0) return;

    setExportingPrescriptions(true);
    try {
      await downloadPdf(
        <ClassroomPrescriptionsPDF students={studentsWithPrescription} emittedAt={nowLabel()} />,
        `receitas-turma-${id}-${Date.now()}.pdf`,
      );
    } finally {
      setExportingPrescriptions(false);
    }
  };

  if (isLoading) {
    return <div className="loading-center"><i className="pi pi-spin pi-spinner" /></div>;
  }

  const filteredStudents = students.filter(student => matchesTermFilter(termsById.get(student.id),
    termsFilters.rule, termsNow));
  const actionItems: MenuItem[] = [
    { label: refreshTerms.isPending ? 'Atualizando termos…' : 'Atualizar termos', icon: 'pi pi-refresh',
      disabled: refreshTerms.isPending || termsQuery.isFetching, command: () => refreshTerms.mutate() },
    { separator: true },
    {
      label: exportingPrescriptions ? 'Gerando receitas…' : 'Gerar receitas PDF',
      icon: exportingPrescriptions ? 'pi pi-spin pi-spinner' : 'pi pi-file-pdf',
      disabled: exportingPrescriptions || !students.some((student) => student.receita_oculos_concluida),
      command: () => { void handleExportClassroomPrescriptions(); },
    },
    { label: 'Editar turma', icon: 'pi pi-pencil', command: () => setShowEditModal(true) },
    ...(isAdmin ? [
      { separator: true },
      {
        label: classroom?.meuben_id ? 'Sincronizar MeuBen' : 'Vincular e sincronizar MeuBen',
        icon: 'pi pi-sync',
        command: () => { setSyncOnly(true); setShowMigrationModal(true); },
      },
      ...(!classroom?.meuben_id ? [{
        label: 'Migrar nova turma', icon: 'pi pi-send',
        command: () => { setSyncOnly(false); setShowMigrationModal(true); },
      }] : []),
      { separator: true },
      {
        label: 'Excluir turma', icon: 'pi pi-trash', className: 'classroom-actions-menu__danger',
        command: handleDeleteClassroom,
      },
    ] : []),
  ];

  const title = classroom
    ? [classroom.school?.name, classroom.name, classroom.year].filter(Boolean).join(' | ')
    : '';

  return (
    <div className="classroom-detail">
      <button
          className="classroom-detail__back"
          aria-label="Voltar para a escola"
          onClick={() =>
            navigate(classroom?.school_fk ? `/escolas/${classroom.school_fk}` : '/escolas')
          }
          type="button"
        >
          <i className="pi pi-arrow-left" aria-hidden="true" />
          <span>Voltar</span>
        </button>
      <div className="page-header">
        <div className="classroom-detail__heading">
          <h1 className="page-title" style={{ marginBottom: 4 }}>{title}</h1>
          <p className="classroom-detail__subtitle">Ano da Turma</p>
        </div>
        <div className="page-header__actions">
          {(isAdmin || isTriador) && (
            <Button
              label="Adicionar Aluno"
              icon="pi pi-plus"
              onClick={() => navigate(`/turmas/${id}/criar-aluno`)}
            />
          )}
          {(isAdmin || isTriador) && (
            <>
              <Menu
                ref={actionsMenu}
                id="classroom-actions-menu"
                model={actionItems}
                popup
                popupAlignment="right"
                className="classroom-actions-menu"
                aria-label="Ações da turma"
                onShow={() => setActionsMenuOpen(true)}
                onHide={() => setActionsMenuOpen(false)}
              />
              <button
                type="button"
                className="ui-btn ui-btn--secondary ui-btn--md classroom-detail__actions-trigger"
                aria-label="Ações da turma"
                aria-haspopup="menu"
                aria-controls="classroom-actions-menu"
                aria-expanded={actionsMenuOpen}
                onClick={(event) => actionsMenu.current?.toggle(event)}
              >
                <span>Ações</span>
                <i className="pi pi-chevron-down" aria-hidden="true" />
              </button>
            </>
          )}
        </div>
        {isAdmin && classroom?.meuben_id && (
          <p
            className="classroom-detail__sync-status"
            role="status"
            title={
              'Turma MeuBen #' + classroom.meuben_id +
              ' · Verificação diária à meia-noite (horário de São Paulo)'
            }
          >
            <span>MeuBen{classroom.meuben_synced_at
              ? ' · Último envio: ' + formatErrorTimestamp(classroom.meuben_synced_at)
              : ' · Aguardando sincronização'}</span>
            {classroom.meuben_sync_error && (
              <span className="classroom-detail__sync-error">{classroom.meuben_sync_error}</span>
            )}
          </p>
        )}
      </div>

      {isAdmin && migrationErrors && migrationErrors.students.length > 0 && (
        <button
          type="button"
          className="migration-error-banner"
          onClick={() => setShowMigrationModal(true)}
        >
          <i className="pi pi-exclamation-triangle" />
          <span>
            {migrationErrors.students.length} aluno{migrationErrors.students.length > 1 ? 's' : ''} com
            dados incompletos para migração — clique para ver
          </span>
          <i className="pi pi-chevron-right" style={{ marginLeft: 'auto' }} />
        </button>
      )}

      <h2 className="section-title">Matrículas</h2>
      <ClassroomTermsFilters views={students.map(student => termsById.get(student.id))}
        filters={termsFilters} onChange={setTermsFilters} now={termsNow}
        loading={termsQuery.isFetching || refreshTerms.isPending}
        error={termsQuery.isError || refreshTerms.isError || !!termsQuery.data?.error} />
      {students.length > 0 && filteredStudents.length === 0 && <p className="terms-note">Nenhum aluno corresponde aos filtros selecionados.</p>}

      {students.length === 0 ? (
        <div className="classroom-list__empty">
          <i className="pi pi-users" />
          <p>Nenhum aluno matriculado</p>
          {(isAdmin || isTriador) && (
            <p className="classroom-list__empty-hint">
              Clique no <strong>+</strong> para adicionar o primeiro aluno
            </p>
          )}
        </div>
      ) : (
        <div className="student-grid">
          {filteredStudents.map((student) => {
            const variant = avatarVariant(student);
            return (
              <div
                key={student.id}
                className="student-card"
                onClick={() => navigate(`/alunos/${student.id}`)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && navigate(`/alunos/${student.id}`)}
              >
                <div className="student-card__header">
                  <span className="student-card__label">Aluno - Matrícula</span>
                  {(isAdmin || isTriador) && (
                    <button
                      type="button"
                      className="student-card__delete"
                      onClick={(e) => {
                        e.stopPropagation();
                        openConfirm({
                          title: 'Remover aluno',
                          message: `Deseja remover "${student.name}" da turma?`,
                          confirmLabel: 'Remover',
                          onConfirm: () => deleteStudent(student.id),
                        });
                      }}
                      aria-label="Remover aluno"
                    >
                      ×
                    </button>
                  )}
                </div>
                <div className="student-card__body">
                  <span className={`student-card__avatar student-card__avatar--${variant}`}>
                    <i className="pi pi-user" />
                  </span>
                  <span className="student-card__name">{student.name}</span>
                </div>
                <TermsBadges compact view={termsById.get(student.id)} now={termsNow} loading={termsQuery.isFetching} />
              </div>
            );
          })}
        </div>
      )}

      <Modal visible={showEditModal} onHide={() => setShowEditModal(false)} title="Editar Turma">
        <ClassroomForm
          schoolId={classroom?.school_fk ?? 0}
          initialData={{ name: classroom?.name, year: classroom?.year }}
          onSubmit={(data) =>
            updateClassroom({ id, data }, { onSuccess: () => setShowEditModal(false) })
          }
          onCancel={() => setShowEditModal(false)}
          loading={updating}
        />
      </Modal>

      {confirmNode}

      <Modal
        visible={showMigrationModal}
        onHide={() => {
          if (sendingMigration) return;
          closeMigrationModal();
        }}
        title={syncOnly || classroom?.meuben_id ? "Sincronizar turma com MeuBen" : "Migrar nova turma para MeuBen"}
      >
        <form onSubmit={migrationForm.handleSubmit} noValidate>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <p>A lista completa de alunos será enviada. Alunos ausentes serão desvinculados desta turma no MeuBen.
              Após o primeiro envio, alterações serão verificadas diariamente à meia-noite (horário de São Paulo). Você também pode sincronizar pelo botão a qualquer momento.
              {students.length === 0 && ' A turma está vazia: todas as matrículas no MeuBen serão removidas.'}
            </p>
            {classroom?.meuben_id ? (
              <p>Turma vinculada no MeuBen: <strong>#{classroom.meuben_id}</strong>.
                O vínculo salvo será usado automaticamente.
              </p>
            ) : syncOnly && (
              <p>A turma será localizada automaticamente no MeuBen ao sincronizar.
                O vínculo será salvo para os próximos envios.
              </p>
            )}
            <div className="ui-input">
              <label htmlFor="migration-project" className="ui-input__label">
                Projeto
                <span className="ui-input__required">*</span>
              </label>
              <select
                id="migration-project"
                className={`p-inputtext ${migrationForm.touched.project && migrationForm.errors.project ? 'p-invalid' : ''}`}
                value={migrationForm.values.project}
                onChange={(e) => migrationForm.setFieldValue('project', e.target.value)}
                onBlur={() => migrationForm.setFieldTouched('project', true)}
                disabled={loadingProjects || sendingMigration || !!classroom?.meuben_id}
              >
                <option value="">Selecione um projeto</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
              {migrationForm.touched.project && migrationForm.errors.project && (
                <small className="ui-input__error">{migrationForm.errors.project}</small>
              )}
            </div>

            <Input
              id="migration-name"
              label="Nome da turma no MeuBen"
              value={migrationForm.values.name}
              onChange={(v) => migrationForm.setFieldValue('name', v)}
              error={migrationForm.touched.name ? migrationForm.errors.name : undefined}
              required
            />

            <Input
              id="migration-year"
              label="Ano"
              value={String(migrationForm.values.year ?? '')}
              onChange={(v) => migrationForm.setFieldValue('year', v)}
              error={migrationForm.touched.year ? migrationForm.errors.year : undefined}
              required
            />

            {migrationErrors && migrationErrors.students.length > 0 && (
              <div className="migration-error-panel">
                <div className="migration-error-panel__header">
                  <span>
                    <i className="pi pi-exclamation-triangle" />
                    {migrationErrors.students.length} aluno{migrationErrors.students.length > 1 ? 's' : ''} com
                    dados incompletos
                  </span>
                  <span className="migration-error-panel__time">
                    {formatErrorTimestamp(migrationErrors.timestamp)}
                  </span>
                </div>
                <ul className="migration-error-panel__list">
                  {migrationErrors.students.map((s) => (
                    <li key={s.student_id} className="migration-error-panel__item">
                      <span className="migration-error-panel__student-name">{s.name}</span>
                      <span className="migration-error-panel__fields">
                        {s.missing_or_invalid_fields.map(fieldLabel).join(', ')}
                      </span>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  className="migration-error-panel__clear"
                  onClick={handleClearMigrationErrors}
                >
                  Limpar registro de erros
                </button>
              </div>
            )}

            {migrationConflict && (
              <div className="migration-error-panel migration-conflict" role="alert">
                <div className="migration-error-panel__header">
                  <span>
                    <i className="pi pi-exclamation-triangle" />
                    {migrationConflict.conflict.lookupStatus === 'AMBIGUOUS'
                      ? 'Mais de uma turma corresponde no MeuBen'
                      : 'Turma não identificada no MeuBen'}
                  </span>
                </div>
                <p className="migration-conflict__message">{migrationConflict.conflict.message}</p>
                {!!migrationConflict.conflict.candidates?.length && (
                  <ul className="migration-error-panel__list">
                    {migrationConflict.conflict.candidates.map((candidate) => (
                      <li key={candidate.idClassroom} className="migration-conflict__candidate">
                        <span className="migration-error-panel__student-name">
                          {candidate.name} <span className="migration-conflict__meta">#{candidate.idClassroom}</span>
                        </span>
                        <span className="migration-conflict__meta">
                          {[candidate.projectName ?? (candidate.project ? `Projeto ${candidate.project}` : null),
                            candidate.year, candidate.active ? 'ativa' : 'inativa',
                            candidate.nameMatches ? 'mesmo nome' : null].filter(Boolean).join(' · ')}
                        </span>
                        <span className="migration-conflict__students">
                          {candidate.students?.length
                            ? `Alunos encontrados: ${candidate.students.map(student => student.name).join(', ')}`
                            : `${candidate.matchedRegistrations} aluno(s) encontrado(s)`}
                          {candidate.totalRegistrations != null && ` de ${candidate.totalRegistrations} na turma`}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="migration-conflict__options">
                  {migrationConflict.conflict.options.map((option) => (
                    <div key={option.action + (option.idClassroom ?? '')} className="migration-conflict__option">
                      <Button
                        size="sm"
                        variant={option.action === 'LINK' ? 'primary' : option.action === 'FORCE_CREATE' ? 'secondary' : 'ghost'}
                        label={optionLabel(option)}
                        onClick={() => handleMigrationOption(option)}
                        disabled={sendingMigration}
                      />
                      <small>{option.description}</small>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
              <Button
                label="Cancelar"
                variant="ghost"
                onClick={closeMigrationModal}
                disabled={sendingMigration}
              />
              <Button label={syncOnly || classroom?.meuben_id ? "Sincronizar" : "Migrar"} type="submit" loading={sendingMigration} />
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
};
