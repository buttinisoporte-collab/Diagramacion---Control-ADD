import { supabase } from './supabase';
import { normalizeName } from './utils';
import { Usuario } from '../context/AuthContext';

export interface ActiveLavaderoShift {
  fecha: string;
  grupo: string;
  turno: string;
  hora_inicio: string;
  hora_fin: string;
  cruza_medianoche: boolean;
}

export function getLocalDateStr(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export async function getActiveLavaderoShiftForUser(user: Usuario | null): Promise<{
  isDiagramadoAhora: boolean;
  activeShift: ActiveLavaderoShift | null;
  legajo: string;
  todayShifts: string[];
}> {
  if (!user) return { isDiagramadoAhora: false, activeShift: null, legajo: '', todayShifts: [] };

  const userNorm = normalizeName(user.nombre_apellido);
  let legajoUsuario = '';

  if (supabase) {
    const { data: mantList } = await supabase
      .from('nomina_mantenimiento')
      .select('id_mecanico, legajo, apellido_nombre, area');
    if (mantList) {
      const matched = mantList.find((m: any) => normalizeName(m.apellido_nombre || '') === userNorm);
      if (matched) legajoUsuario = matched.legajo || '';
    }
  }

  const now = new Date();
  const todayStr = getLocalDateStr(now);
  const yesterdayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const yesterdayStr = getLocalDateStr(yesterdayDate);

  let rows: any[] = [];
  if (supabase) {
    const { data } = await supabase
      .from('diagramacion_lavadero')
      .select('*')
      .in('fecha', [yesterdayStr, todayStr]);
    if (data) rows = data;
  }

  if (rows.length === 0) {
    try {
      const localAll = JSON.parse(localStorage.getItem('app_diagramacion_lavadero') || '[]');
      if (Array.isArray(localAll)) {
        rows = localAll.filter((r: any) => r.fecha === yesterdayStr || r.fecha === todayStr);
      }
    } catch {}
  }

  let activeShift: ActiveLavaderoShift | null = null;
  const todayShifts: string[] = [];

  for (const row of rows) {
    if (!row.turno || !row.hora_inicio || !row.hora_fin || !Array.isArray(row.personal)) continue;

    const estaAsignado = row.personal.some((p: any) => {
      const matchNom = normalizeName(p.apellido_nombre || '') === userNorm;
      const matchLeg = legajoUsuario && p.legajo && String(p.legajo) === String(legajoUsuario);
      return matchNom || matchLeg;
    });

    if (!estaAsignado) continue;

    const [sy, sm, sd] = String(row.fecha).split('-').map(Number);
    const [sh, smin] = String(row.hora_inicio).split(':').map(Number);
    const [eh, emin] = String(row.hora_fin).split(':').map(Number);

    const startDt = new Date(sy, sm - 1, sd, sh, smin, 0, 0);
    const endDt = new Date(sy, sm - 1, sd, eh, emin, 59, 999);
    const cruzaMedianoche = Boolean(row.cruza_medianoche) || (eh * 60 + emin) <= (sh * 60 + smin);
    if (cruzaMedianoche) {
      endDt.setDate(endDt.getDate() + 1);
    }

    todayShifts.push(
      `${row.grupo} — Turno ${row.turno} (${String(row.hora_inicio).substring(0, 5)} a ${String(row.hora_fin).substring(0, 5)}${cruzaMedianoche ? ' del día sig.' : ''}) [${row.fecha.split('-').reverse().join('/')}]`
    );

    if (now >= startDt && now <= endDt && !activeShift) {
      activeShift = {
        fecha: row.fecha,
        grupo: row.grupo,
        turno: row.turno,
        hora_inicio: String(row.hora_inicio).substring(0, 5),
        hora_fin: String(row.hora_fin).substring(0, 5),
        cruza_medianoche: cruzaMedianoche
      };
    }
  }

  return {
    isDiagramadoAhora: Boolean(activeShift),
    activeShift,
    legajo: legajoUsuario,
    todayShifts
  };
}