import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../../services/api';
import type { StudentTerms } from './types';
export interface ClassroomTerms { classroomId: number; checkedAt: string | null; error: string | null; students: StudentTerms[] }
const key = (kind: 'classrooms' | 'students', id: number) => ['terms', kind, id];
const freshFor = (views: StudentTerms[], updatedAt: number) => {
  const expiry = Math.min(updatedAt + 15 * 60000, ...views.map(view =>
    view.refreshing ? updatedAt : view.error ? updatedAt + 60000 : view.expiresAt ? Date.parse(view.expiresAt) : updatedAt + 60000));
  return Math.max(0, expiry - updatedAt);
};
export function useClassroomTerms(id: number) {
  const qc = useQueryClient();
  return useQuery({ queryKey: key('classrooms', id), enabled: !!id,
    queryFn: async () => {
      const data = (await api.get<ClassroomTerms>('/terms/classrooms/' + id)).data;
      for (const view of data.students) qc.invalidateQueries({ queryKey: key('students', view.studentId), refetchType: 'none' });
      return data;
    },
    staleTime: query => freshFor(query.state.data?.students ?? [], query.state.dataUpdatedAt),
    refetchOnWindowFocus: false, retry: false,
  });
}
export function useStudentTerms(id: number) {
  return useQuery({ queryKey: key('students', id), enabled: !!id,
    queryFn: () => api.get<StudentTerms>('/terms/students/' + id).then(r => r.data),
    staleTime: query => freshFor(query.state.data ? [query.state.data] : [], query.state.dataUpdatedAt),
    refetchOnWindowFocus: false, retry: false,
  });
}
export function useRefreshTerms(kind: 'classrooms' | 'students', id: number) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: () => api.post<StudentTerms | ClassroomTerms>('/terms/' + kind + '/' + id + '/refresh').then(r => r.data),
    onSuccess: data => {
      qc.setQueryData(key(kind, id), data);
      if ('students' in data) {
        for (const view of data.students) qc.invalidateQueries({ queryKey: key('students', view.studentId) });
      } else {
        // A classroom response will reuse the newer shared student snapshot in the backend.
        qc.invalidateQueries({ queryKey: ['terms', 'classrooms'] });
      }
    },
  });
}
// Update labels at the cached validity boundary, without polling the integration.
export function useTermsClock(views: StudentTerms[]): number {
  const [now, setNow] = useState(Date.now);
  const deadlines = views.flatMap(view => [view.expiresAt,
    ...(view.data?.terms.filter(term => term.type.code === 'UNSPECIFIED').flatMap(term => [term.dateTerm, term.dateValid ? new Date(Date.parse(term.dateValid) + 1).toISOString() : null]) ?? [])])
    .filter((value): value is string => !!value).map(Date.parse).filter(Number.isFinite);
  const observed = Math.max(now, ...views.map(view => Date.parse(view.checkedAt ?? '')).filter(Number.isFinite));
  const next = Math.min(...deadlines.filter(date => date > observed));
  useEffect(() => {
    if (!Number.isFinite(next)) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(1, Math.min(next - Date.now(), 2147483647)));
    return () => clearTimeout(timer);
  }, [next]);
  return observed;
}
