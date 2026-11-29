import React, { useState, useEffect, useMemo } from 'react';
import Header from '../components/Header';
import { supabase } from '../lib/supabase';
import { normalizeName } from '../lib/utils';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  Droplets,
  Plus,
  Save,
  Trash2,
  Users,
  AlertTriangle,
  CheckCircle2,
  Moon,
  Sun,
  Sunset
} from 'lucide-react';

type GrupoNombre = 'GRUPO ROJO' | 'GRUPO AMARILLO' | 'GRUPO AZUL' | 'GRUPO VERDE';
type TurnoNombre = '' | 'Mañana' | 'Tarde' | 'Noche' | 'Full';

interface PersonaLavadero {
  id_mecanico: string;
  legajo: string;
  apellido_nombre: string;
  area?: string;
}

interface GrupoDiagramacion {
  grupo: GrupoNombre;
  turno: TurnoNombre;
  hora_inicio: string;
  hora_fin: string;
  cruza_medianoche: boolean;
  personal: PersonaLavadero[];
}

const GRUPOS_CONFIG: {
  nombre: GrupoNombre;
  bgHeader: string;
  border: string;
  badge: string;
  dot: string;
}[] = [
  {
    nombre: 'GRUPO ROJO',
    bgHeader: 'bg-rose-600 text-white',
    border: 'border-rose-200',
    badge: 'bg-rose-100 text-rose-800 border-rose-200',
    dot: 'bg-rose-500'
  },
  {
    nombre: 'GRUPO AMARILLO',
    bgHeader: 'bg-amber-500 text-white',
    border: 'border-amber-200',
    badge: 'bg-amber-100 text-amber-900 border-amber-200',
    dot: 'bg-amber-400'
  },
  {
    nombre: 'GRUPO AZUL',
    bgHeader: 'bg-blue-600 text-white',
    border: 'border-blue-200',
    badge: 'bg-blue-100 text-blue-800 border-blue-200',
    dot: 'bg-blue-500'
  },
  {
    nombre: 'GRUPO VERDE',
    bgHeader: 'bg-emerald-600 text-white',
    border: 'border-emerald-200',
    badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    dot: 'bg-emerald-500'
  }
];

const MESES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

function getLocalDateStr(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDaysStr(fechaStr: string, days: number): string {
  const [y, m, d] = fechaStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days, 12, 0, 0);
  return getLocalDateStr(dt);
}

function formatFechaAR(fechaStr: string): string {
  if (!fechaStr) return '';
  const [y, m, d] = fechaStr.split('-');
  return `${d}/${m}/${y}`;
}

function buildEmptyGroups(): Record<GrupoNombre, GrupoDiagramacion> {
  return {
    'GRUPO ROJO': { grupo: 'GRUPO ROJO', turno: '', hora_inicio: '', hora_fin: '', cruza_medianoche: false, personal: [] },
    'GRUPO AMARILLO': { grupo: 'GRUPO AMARILLO', turno: '', hora_inicio: '', hora_fin: '', cruza_medianoche: false, personal: [] },
    'GRUPO AZUL': { grupo: 'GRUPO AZUL', turno: '', hora_inicio: '', hora_fin: '', cruza_medianoche: false, personal: [] },
    'GRUPO VERDE': { grupo: 'GRUPO VERDE', turno: '', hora_inicio: '', hora_fin: '', cruza_medianoche: false, personal: [] }
  };
}

export default function DiagramacionLavadero() {
  const todayStr = getLocalDateStr();
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [calYear, setCalYear] = useState<number>(new Date().getFullYear());
  const [calMonth, setCalMonth] = useState<number>(new Date().getMonth());

  // Datos maestros
  const [personalLavadero, setPersonalLavadero] = useState<PersonaLavadero[]>([]);
  const [vacacionesAprobadas, setVacacionesAprobadas] = useState<any[]>([]);
  const [monthDiagramaciones, setMonthDiagramaciones] = useState<Record<string, any[]>>({});

  // Grilla del día seleccionado
  const [gruposState, setGruposState] = useState<Record<GrupoNombre, GrupoDiagramacion>>(buildEmptyGroups);
  const [selectedPersonaAdd, setSelectedPersonaAdd] = useState<Record<GrupoNombre, string>>({
    'GRUPO ROJO': '',
    'GRUPO AMARILLO': '',
    'GRUPO AZUL': '',
    'GRUPO VERDE': ''
  });

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    loadMasterData();
  }, []);

  useEffect(() => {
    loadMonthDiagramaciones(calYear, calMonth);
  }, [calYear, calMonth]);

  useEffect(() => {
    loadDayFromMonthOrDb(selectedDate);
  }, [selectedDate, monthDiagramaciones]);

  const showStatus = (type: 'success' | 'error', text: string) => {
    setStatusMsg({ type, text });
    setTimeout(() => setStatusMsg(null), 4500);
  };

  const loadMasterData = async () => {
    setLoading(true);
    try {
      let mantList: any[] = [];
      let vacList: any[] = [];

      if (supabase) {
        const [mRes, vRes] = await Promise.all([
          supabase.from('nomina_mantenimiento').select('id_mecanico, legajo, apellido_nombre, area').order('apellido_nombre'),
          supabase
            .from('vacaciones_solicitudes')
            .select('legajo, apellido_nombre, fecha_inicio, fecha_fin, estado')
            .in('estado', ['Aprobado_Sector', 'Aprobado_Empleado', 'Impreso', 'Archivado', 'Liquidado'])
        ]);
        if (mRes.data) mantList = mRes.data;
        if (vRes.data) vacList = vRes.data;
      }

      // Filtrar estrictamente al personal de nomina_mantenimiento cuya área sea Lavadero
      const soloLavadero = mantList.filter((m) =>
        String(m.area || '').trim().toLowerCase().includes('lavadero')
      );

      setPersonalLavadero(soloLavadero);
      setVacacionesAprobadas(vacList);
    } catch (e) {
      console.error('Error cargando personal de Lavadero:', e);
    } finally {
      setLoading(false);
    }
  };

  const loadMonthDiagramaciones = async (year: number, month: number) => {
    const startStr = `${year}-${String(month + 1).padStart(2, '0')}-01`;
    const lastDay = new Date(year, month + 1, 0).getDate();
    const endStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;

    const groupedByDate: Record<string, any[]> = {};

    // LocalStorage fallback
    try {
      const localAll = JSON.parse(localStorage.getItem('app_diagramacion_lavadero') || '[]');
      if (Array.isArray(localAll)) {
        localAll.forEach((row: any) => {
          if (row.fecha >= startStr && row.fecha <= endStr) {
            if (!groupedByDate[row.fecha]) groupedByDate[row.fecha] = [];
            groupedByDate[row.fecha].push(row);
          }
        });
      }
    } catch {}

    if (supabase) {
      const { data, error } = await supabase
        .from('diagramacion_lavadero')
        .select('*')
        .gte('fecha', startStr)
        .lte('fecha', endStr);

      if (!error && data) {
        // Reemplazar fechas que vienen de Supabase
        const dbByDate: Record<string, any[]> = {};
        data.forEach((row: any) => {
          if (!dbByDate[row.fecha]) dbByDate[row.fecha] = [];
          dbByDate[row.fecha].push(row);
        });
        Object.keys(dbByDate).forEach((f) => {
          groupedByDate[f] = dbByDate[f];
        });
      }
    }

    setMonthDiagramaciones(groupedByDate);
  };

  const loadDayFromMonthOrDb = (fechaStr: string) => {
    const base = buildEmptyGroups();
    const rows = monthDiagramaciones[fechaStr] || [];

    rows.forEach((r: any) => {
      const gName = r.grupo as GrupoNombre;
      if (base[gName]) {
        const hi = r.hora_inicio ? String(r.hora_inicio).substring(0, 5) : '';
        const hf = r.hora_fin ? String(r.hora_fin).substring(0, 5) : '';
        base[gName] = {
          grupo: gName,
          turno: (r.turno || '') as TurnoNombre,
          hora_inicio: hi,
          hora_fin: hf,
          cruza_medianoche: Boolean(r.cruza_medianoche || (hi && hf && hf <= hi)),
          personal: Array.isArray(r.personal) ? r.personal : []
        };
      }
    });

    setGruposState(base);
    setSelectedPersonaAdd({
      'GRUPO ROJO': '',
      'GRUPO AMARILLO': '',
      'GRUPO AZUL': '',
      'GRUPO VERDE': ''
    });
  };

  // Verificar personal en vacaciones para selectedDate
  const { disponiblesDelDia, enVacacionesDelDia } = useMemo(() => {
    const disponibles: PersonaLavadero[] = [];
    const enVacaciones: PersonaLavadero[] = [];

    personalLavadero.forEach((p) => {
      const pNorm = normalizeName(p.apellido_nombre);
      const tieneVacacion = vacacionesAprobadas.some((v) => {
        if (v.fecha_inicio > selectedDate || v.fecha_fin < selectedDate) return false;
        const matchLegajo = p.legajo && v.legajo && String(p.legajo) === String(v.legajo);
        const matchNombre = normalizeName(v.apellido_nombre || '') === pNorm;
        return matchLegajo || matchNombre;
      });

      if (tieneVacacion) enVacaciones.push(p);
      else disponibles.push(p);
    });

    return { disponiblesDelDia: disponibles, enVacacionesDelDia: enVacaciones };
  }, [personalLavadero, vacacionesAprobadas, selectedDate]);

  // IDs ya asignados en el día (para evitar duplicar a la misma persona en dos grupos el mismo día)
  const asignadosHoyIds = useMemo(() => {
    const set = new Set<string>();
    Object.values(gruposState).forEach((g) => {
      g.personal.forEach((p) => set.add(String(p.id_mecanico)));
    });
    return set;
  }, [gruposState]);

  const handleTurnoChange = (grupo: GrupoNombre, nuevoTurno: TurnoNombre) => {
    setGruposState((prev) => {
      let hi = '';
      let hf = '';
      let cruza = false;

      if (nuevoTurno === 'Mañana') {
        hi = '06:00';
        hf = '14:00';
      } else if (nuevoTurno === 'Tarde') {
        hi = '14:00';
        hf = '22:00';
      } else if (nuevoTurno === 'Noche') {
        hi = '22:00';
        hf = '06:00';
        cruza = true;
      } else if (nuevoTurno === 'Full') {
        hi = prev[grupo].hora_inicio || '08:00';
        hf = prev[grupo].hora_fin || '20:00';
        cruza = hf <= hi;
      }

      return {
        ...prev,
        [grupo]: {
          ...prev[grupo],
          turno: nuevoTurno,
          hora_inicio: hi,
          hora_fin: hf,
          cruza_medianoche: cruza
        }
      };
    });
  };

  const handleFullTimeChange = (grupo: GrupoNombre, field: 'hora_inicio' | 'hora_fin', value: string) => {
    setGruposState((prev) => {
      const nextHi = field === 'hora_inicio' ? value : prev[grupo].hora_inicio;
      const nextHf = field === 'hora_fin' ? value : prev[grupo].hora_fin;
      const cruza = Boolean(nextHi && nextHf && nextHf <= nextHi);
      return {
        ...prev,
        [grupo]: {
          ...prev[grupo],
          [field]: value,
          cruza_medianoche: cruza
        }
      };
    });
  };

  const handleAgregarPersona = (grupo: GrupoNombre) => {
    const idMec = selectedPersonaAdd[grupo];
    if (!idMec) return;

    const persona = disponiblesDelDia.find((p) => String(p.id_mecanico) === String(idMec));
    if (!persona) return;

    setGruposState((prev) => {
      const yaExiste = prev[grupo].personal.some((p) => String(p.id_mecanico) === String(idMec));
      if (yaExiste) return prev;
      return {
        ...prev,
        [grupo]: {
          ...prev[grupo],
          personal: [...prev[grupo].personal, persona]
        }
      };
    });

    setSelectedPersonaAdd((prev) => ({ ...prev, [grupo]: '' }));
  };

  const handleQuitarPersona = (grupo: GrupoNombre, idMecanico: string) => {
    setGruposState((prev) => ({
      ...prev,
      [grupo]: {
        ...prev[grupo],
        personal: prev[grupo].personal.filter((p) => String(p.id_mecanico) !== String(idMecanico))
      }
    }));
  };

  const handleGuardarDia = async () => {
    // Validar Full
    for (const cfg of GRUPOS_CONFIG) {
      const g = gruposState[cfg.nombre];
      if (g.turno === 'Full' && (!g.hora_inicio || !g.hora_fin)) {
        showStatus('error', `Debe configurar la hora de inicio y fin para el turno Full de ${cfg.nombre}.`);
        return;
      }
      if (g.personal.length > 0 && !g.turno) {
        showStatus('error', `Debe seleccionar un turno para ${cfg.nombre} o quitar el personal asignado.`);
        return;
      }
    }

    setSaving(true);
    try {
      const rowsToSave = GRUPOS_CONFIG.map((cfg) => {
        const g = gruposState[cfg.nombre];
        const cruza = g.turno === 'Noche' || (g.turno === 'Full' && Boolean(g.hora_inicio && g.hora_fin && g.hora_fin <= g.hora_inicio));
        return {
          fecha: selectedDate,
          grupo: g.grupo,
          turno: g.turno || null,
          hora_inicio: g.turno ? g.hora_inicio : null,
          hora_fin: g.turno ? g.hora_fin : null,
          cruza_medianoche: cruza,
          personal: g.turno ? g.personal : [],
          updated_at: new Date().toISOString()
        };
      });

      // Guardar en localStorage como respaldo y sincronización
      try {
        const existingLocal = JSON.parse(localStorage.getItem('app_diagramacion_lavadero') || '[]');
        const filtered = Array.isArray(existingLocal)
          ? existingLocal.filter((r: any) => r.fecha !== selectedDate)
          : [];
        const updatedLocal = [...filtered, ...rowsToSave.filter((r) => r.turno)];
        localStorage.setItem('app_diagramacion_lavadero', JSON.stringify(updatedLocal));
      } catch {}

      if (supabase) {
        const activeRows = rowsToSave.filter((r) => r.turno);
        const emptyGroups = rowsToSave.filter((r) => !r.turno).map((r) => r.grupo);

        if (activeRows.length > 0) {
          const { error: upErr } = await supabase
            .from('diagramacion_lavadero')
            .upsert(activeRows, { onConflict: 'fecha,grupo' });
          if (upErr) throw upErr;
        }

        if (emptyGroups.length > 0) {
          await supabase
            .from('diagramacion_lavadero')
            .delete()
            .eq('fecha', selectedDate)
            .in('grupo', emptyGroups);
        }
      }

      await loadMonthDiagramaciones(calYear, calMonth);
      showStatus('success', `Diagramación de Lavadero para el ${formatFechaAR(selectedDate)} guardada correctamente.`);
    } catch (err: any) {
      console.error('Error guardando diagramación de lavadero:', err);
      showStatus('error', 'Error al guardar: ' + (err.message || 'Verifique la tabla diagramacion_lavadero en Supabase.'));
    } finally {
      setSaving(false);
    }
  };

  const handleSelectDay = (dateStr: string) => {
    setSelectedDate(dateStr);
  };

  const handlePrevMonth = () => {
    if (calMonth === 0) {
      setCalMonth(11);
      setCalYear((y) => y - 1);
    } else {
      setCalMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (calMonth === 11) {
      setCalMonth(0);
      setCalYear((y) => y + 1);
    } else {
      setCalMonth((m) => m + 1);
    }
  };

  const firstDayOfMonth = new Date(calYear, calMonth, 1).getDay();
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const selectedDateLabel = new Date(selectedDate + 'T12:00:00').toLocaleDateString('es-AR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });

  return (
    <div className="flex-1 bg-slate-50 flex flex-col h-full overflow-hidden">
      <Header title="Diagramación de Lavadero" subtitle="Planificación mensual y diaria por grupos y turnos">
        <button
          onClick={handleGuardarDia}
          disabled={saving}
          className="flex items-center gap-1.5 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-lg shadow-sm transition-colors cursor-pointer disabled:opacity-50"
        >
          <Save className="w-4 h-4 text-emerald-400" />
          <span>{saving ? 'Guardando...' : 'Guardar Diagramación del Día'}</span>
        </button>
      </Header>

      <div className="flex-1 overflow-y-auto p-4 md:p-6">
        <div className="max-w-7xl mx-auto space-y-5">

          {statusMsg && (
            <div className={`p-3.5 rounded-xl border text-xs font-bold flex items-center gap-2 shadow-sm ${
              statusMsg.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}>
              {statusMsg.type === 'success' ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <AlertTriangle className="w-4 h-4 text-red-600" />}
              <span>{statusMsg.text}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">

            {/* COLUMNA IZQUIERDA: CALENDARIO MENSUAL */}
            <div className="lg:col-span-4 space-y-4">
              <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-4 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <CalendarIcon className="w-5 h-5 text-blue-600" />
                    <h3 className="text-sm font-bold text-slate-800">Calendario Mensual</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const now = new Date();
                      setCalYear(now.getFullYear());
                      setCalMonth(now.getMonth());
                      setSelectedDate(getLocalDateStr(now));
                    }}
                    className="px-2.5 py-1 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded text-[11px] font-bold cursor-pointer"
                  >
                    Hoy
                  </button>
                </div>

                {/* Selectores de Año y Mes */}
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={handlePrevMonth}
                    className="p-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-600 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  <div className="flex items-center gap-2 flex-1">
                    <select
                      value={calMonth}
                      onChange={(e) => setCalMonth(Number(e.target.value))}
                      className="flex-1 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-800 focus:outline-none focus:border-blue-500 cursor-pointer"
                    >
                      {MESES.map((m, idx) => (
                        <option key={m} value={idx}>{m}</option>
                      ))}
                    </select>

                    <select
                      value={calYear}
                      onChange={(e) => setCalYear(Number(e.target.value))}
                      className="w-24 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-800 focus:outline-none focus:border-blue-500 cursor-pointer"
                    >
                      {[calYear - 1, calYear, calYear + 1, calYear + 2].map((y) => (
                        <option key={y} value={y}>{y}</option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={handleNextMonth}
                    className="p-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-600 cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                {/* Grilla de días */}
                <div className="grid grid-cols-7 gap-1 text-center">
                  {['Do', 'Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá'].map((d) => (
                    <div key={d} className="text-[10px] font-bold text-slate-400 uppercase py-1">
                      {d}
                    </div>
                  ))}

                  {Array.from({ length: firstDayOfMonth }).map((_, i) => (
                    <div key={`empty-${i}`} className="p-2" />
                  ))}

                  {Array.from({ length: daysInMonth }).map((_, i) => {
                    const dayNum = i + 1;
                    const dateStr = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
                    const isSelected = dateStr === selectedDate;
                    const isTodayCell = dateStr === todayStr;
                    const dayRows = monthDiagramaciones[dateStr] || [];

                    return (
                      <button
                        key={dayNum}
                        type="button"
                        onClick={() => handleSelectDay(dateStr)}
                        className={`p-1.5 rounded-lg border text-xs font-bold flex flex-col items-center justify-between min-h-[46px] transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                            : isTodayCell
                            ? 'bg-blue-50 text-blue-700 border-blue-300 hover:bg-blue-100'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <span>{dayNum}</span>
                        {dayRows.length > 0 && (
                          <div className="flex items-center gap-0.5 mt-1">
                            {GRUPOS_CONFIG.map((cfg) => {
                              const found = dayRows.find((r) => r.grupo === cfg.nombre && r.turno);
                              if (!found) return null;
                              return (
                                <span
                                  key={cfg.nombre}
                                  className={`w-1.5 h-1.5 rounded-full ${isSelected ? 'bg-white' : cfg.dot}`}
                                  title={`${cfg.nombre}: ${found.turno}`}
                                />
                              );
                            })}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Resumen de Dotación de Lavadero para el día */}
              <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-4 space-y-3">
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                  <Droplets className="w-4 h-4 text-blue-600" /> Personal Área Lavadero ({formatFechaAR(selectedDate)})
                </h4>

                <div className="grid grid-cols-2 gap-2 text-center">
                  <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-2.5">
                    <span className="block text-[10px] font-bold text-emerald-700 uppercase">Disponibles</span>
                    <span className="text-lg font-black text-emerald-800">{disponiblesDelDia.length}</span>
                  </div>
                  <div className="bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                    <span className="block text-[10px] font-bold text-amber-700 uppercase">En Vacaciones</span>
                    <span className="text-lg font-black text-amber-800">{enVacacionesDelDia.length}</span>
                  </div>
                </div>

                {personalLavadero.length === 0 && !loading && (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-800">
                    No se encontró personal en <strong>Nómina de Mantenimiento</strong> con el área <strong>"Lavadero"</strong>. Configúralo en Nómina Mecánicos / Mantenimiento.
                  </div>
                )}

                {enVacacionesDelDia.length > 0 && (
                  <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] space-y-1">
                    <span className="font-bold text-slate-700 block">Excluidos por Vacaciones en esta fecha:</span>
                    <ul className="space-y-0.5 text-amber-700 font-medium">
                      {enVacacionesDelDia.map((p) => (
                        <li key={p.id_mecanico}>• {p.apellido_nombre} (Leg. {p.legajo})</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>

            {/* COLUMNA DERECHA: GRILLA DIARIA DE GRUPOS Y TURNOS */}
            <div className="lg:col-span-8 space-y-4">
              <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="text-[10px] font-black text-blue-600 uppercase tracking-widest block">Fecha Seleccionada</span>
                  <h2 className="text-lg font-black text-slate-800 capitalize">{selectedDateLabel}</h2>
                </div>
                <div className="text-xs text-slate-500 flex items-center gap-2">
                  <Users className="w-4 h-4 text-slate-400" />
                  <span>Total asignados en el día: <strong className="text-slate-800">{asignadosHoyIds.size}</strong></span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {GRUPOS_CONFIG.map((cfg) => {
                  const gData = gruposState[cfg.nombre];
                  const nextDayStr = addDaysStr(selectedDate, 1);
                  const opcionesDisponibles = disponiblesDelDia.filter(
                    (p) => !asignadosHoyIds.has(String(p.id_mecanico))
                  );

                  return (
                    <div key={cfg.nombre} className={`bg-white border ${cfg.border} rounded-xl shadow-sm overflow-hidden flex flex-col`}>
                      {/* Header Grupo */}
                      <div className={`${cfg.bgHeader} px-4 py-3 flex items-center justify-between`}>
                        <span className="text-sm font-black tracking-wide">{cfg.nombre}</span>
                        <span className="text-[11px] font-bold bg-black/20 px-2.5 py-0.5 rounded-full">
                          {gData.personal.length} {gData.personal.length === 1 ? 'persona' : 'personas'}
                        </span>
                      </div>

                      <div className="p-4 space-y-4 flex-1 flex flex-col">
                        {/* Selector de Turno */}
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1.5 flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-slate-400" /> Turno del Grupo
                          </label>
                          <select
                            value={gData.turno}
                            onChange={(e) => handleTurnoChange(cfg.nombre, e.target.value as TurnoNombre)}
                            className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-xs font-bold text-slate-800 focus:outline-none focus:border-blue-500 cursor-pointer"
                          >
                            <option value="">-- Sin Turno / Franco --</option>
                            <option value="Mañana">Mañana (06:00 a 14:00)</option>
                            <option value="Tarde">Tarde (14:00 a 22:00)</option>
                            <option value="Noche">Noche (22:00 a 06:00 del día siguiente)</option>
                            <option value="Full">Full (Horario particular configurable)</option>
                          </select>
                        </div>

                        {/* Configuración horaria si es Full, o indicador visual del turno */}
                        {gData.turno === 'Full' && (
                          <div className="grid grid-cols-2 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3">
                            <div>
                              <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Hora Inicio *</label>
                              <input
                                type="time"
                                value={gData.hora_inicio}
                                onChange={(e) => handleFullTimeChange(cfg.nombre, 'hora_inicio', e.target.value)}
                                className="w-full bg-white border border-slate-300 rounded px-2 py-1.5 text-xs font-mono font-bold"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Hora Fin *</label>
                              <input
                                type="time"
                                value={gData.hora_fin}
                                onChange={(e) => handleFullTimeChange(cfg.nombre, 'hora_fin', e.target.value)}
                                className="w-full bg-white border border-slate-300 rounded px-2 py-1.5 text-xs font-mono font-bold"
                              />
                            </div>
                          </div>
                        )}

                        {gData.turno && (
                          <div className={`px-3 py-2 rounded-lg text-[11px] font-semibold flex items-center gap-2 border ${
                            gData.cruza_medianoche
                              ? 'bg-indigo-50 border-indigo-200 text-indigo-800'
                              : 'bg-slate-50 border-slate-200 text-slate-700'
                          }`}>
                            {gData.turno === 'Mañana' && <Sun className="w-4 h-4 text-amber-500 flex-shrink-0" />}
                            {gData.turno === 'Tarde' && <Sunset className="w-4 h-4 text-orange-500 flex-shrink-0" />}
                            {(gData.turno === 'Noche' || gData.cruza_medianoche) && <Moon className="w-4 h-4 text-indigo-600 flex-shrink-0" />}
                            <span>
                              {gData.cruza_medianoche ? (
                                <>Inicia <strong>{formatFechaAR(selectedDate)} {gData.hora_inicio}</strong> y termina <strong>{formatFechaAR(nextDayStr)} {gData.hora_fin}</strong> (cruza 00:00 hs)</>
                              ) : (
                                <>Vigencia: <strong>{formatFechaAR(selectedDate)}</strong> de <strong>{gData.hora_inicio}</strong> a <strong>{gData.hora_fin} hs</strong></>
                              )}
                            </span>
                          </div>
                        )}

                        {/* Agregar persona al grupo */}
                        <div className="pt-2 border-t border-slate-100">
                          <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1.5">
                            Agregar Personal (Área Lavadero)
                          </label>
                          <div className="flex gap-2">
                            <select
                              disabled={!gData.turno}
                              value={selectedPersonaAdd[cfg.nombre]}
                              onChange={(e) => setSelectedPersonaAdd((prev) => ({ ...prev, [cfg.nombre]: e.target.value }))}
                              className="flex-1 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-blue-500 disabled:bg-slate-100 disabled:text-slate-400"
                            >
                              <option value="">
                                {!gData.turno
                                  ? 'Primero seleccione un turno...'
                                  : opcionesDisponibles.length === 0
                                  ? 'Sin personal disponible'
                                  : '-- Seleccionar colaborador --'}
                              </option>
                              {opcionesDisponibles.map((p) => (
                                <option key={p.id_mecanico} value={p.id_mecanico}>
                                  {p.apellido_nombre} (Leg. {p.legajo})
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={!gData.turno || !selectedPersonaAdd[cfg.nombre]}
                              onClick={() => handleAgregarPersona(cfg.nombre)}
                              className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold flex items-center gap-1 disabled:opacity-40 cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" /> Agregar
                            </button>
                          </div>
                        </div>

                        {/* Lista de personas diagramadas en el grupo */}
                        <div className="flex-1 space-y-1.5 pt-1">
                          {gData.personal.length === 0 ? (
                            <p className="text-[11px] text-slate-400 italic py-2 text-center bg-slate-50 rounded-lg border border-dashed border-slate-200">
                              Sin personal asignado a este grupo.
                            </p>
                          ) : (
                            gData.personal.map((p) => (
                              <div
                                key={p.id_mecanico}
                                className="flex items-center justify-between px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                              >
                                <div>
                                  <span className="font-bold text-slate-800">{p.apellido_nombre}</span>
                                  <span className="text-[10px] text-slate-400 font-mono ml-2">Leg. {p.legajo}</span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleQuitarPersona(cfg.nombre, p.id_mecanico)}
                                  className="text-slate-400 hover:text-red-600 p-1 rounded hover:bg-red-50 transition-colors cursor-pointer"
                                  title="Quitar del grupo"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

          </div>
        </div>
      </div>
    </div>
  );
}