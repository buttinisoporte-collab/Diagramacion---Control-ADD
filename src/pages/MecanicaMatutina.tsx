// REEMPLAZAR POR:
import { useState, useEffect, useMemo } from 'react';
import Header from '../components/Header';
import { supabase } from '../lib/supabase';
import Select from 'react-select';
import { normalizeName } from '../lib/utils';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Save,
  Wrench,
  CheckCircle2,
  AlertTriangle,
  CalendarCheck
} from 'lucide-react';

interface Option {
  value: string;
  label: string;
}

const MESES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

const DIAS_SEMANA_NOMBRES = [
  'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'
];

function getLocalDateStr(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatFechaAR(fechaStr: string): string {
  if (!fechaStr) return '';
  const [y, m, d] = fechaStr.split('-');
  return `${d}/${m}/${y}`;
}

function getMondayToSundayWeek(fechaStr: string): { dateStr: string; dayName: string }[] {
  const [y, m, d] = fechaStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d, 12, 0, 0);
  const dow = dt.getDay(); // 0 = Domingo, 1 = Lunes, ... 6 = Sábado
  const diffToMonday = dow === 0 ? -6 : 1 - dow;
  const monday = new Date(y, m - 1, d + diffToMonday, 12, 0, 0);

  return DIAS_SEMANA_NOMBRES.map((dayName, idx) => {
    const current = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + idx, 12, 0, 0);
    return {
      dateStr: getLocalDateStr(current),
      dayName
    };
  });
}

export default function MecanicaMatutina() {
  const todayStr = getLocalDateStr();
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [calYear, setCalYear] = useState<number>(new Date().getFullYear());
  const [calMonth, setCalMonth] = useState<number>(new Date().getMonth());

  const [mecanicosDb, setMecanicosDb] = useState<any[]>([]);
  const [vacaciones, setVacaciones] = useState<any[]>([]);
  const [assignmentsByDate, setAssignmentsByDate] = useState<Record<string, string>>({});
  const [weekEdits, setWeekEdits] = useState<Record<string, string>>({});

  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Semana de Lunes a Domingo que contiene el día seleccionado
  const weekDays = useMemo(() => getMondayToSundayWeek(selectedDate), [selectedDate]);
  const weekDateSet = useMemo(() => new Set(weekDays.map((w) => w.dateStr)), [weekDays]);

  useEffect(() => {
    loadMasterData();
  }, []);

  useEffect(() => {
    loadDiagramacionesRango();
  }, [calYear, calMonth, selectedDate]);

  useEffect(() => {
    // Sincronizar los edits de la semana actual con lo guardado en DB
    const initialWeek: Record<string, string> = {};
    weekDays.forEach((w) => {
      initialWeek[w.dateStr] = assignmentsByDate[w.dateStr] || '';
    });
    setWeekEdits(initialWeek);
  }, [weekDays, assignmentsByDate]);

  const loadMasterData = async () => {
    setLoading(true);
    try {
      let mantList: any[] = [];
      let vacList: any[] = [];

      if (supabase) {
        const { data: mData, error: mErr } = await supabase
          .from('nomina_mantenimiento')
          .select('id_mecanico, legajo, apellido_nombre, area')
          .order('apellido_nombre');

        if (!mErr && mData && mData.length > 0) {
          mantList = mData;
        } else {
          const { data: fallbackM } = await supabase
            .from('nomina_mecanicos')
            .select('id_mecanico, legajo, apellido_nombre')
            .order('apellido_nombre');
          if (fallbackM) mantList = fallbackM;
        }

        const { data: vacData } = await supabase
          .from('vacaciones_solicitudes')
          .select('legajo, apellido_nombre, fecha_inicio, fecha_fin')
          .in('estado', ['Aprobado_Sector', 'Aprobado_Empleado', 'Impreso', 'Archivado', 'Liquidado']);
        if (vacData) vacList = vacData;
      }

      // Excluir al personal cuya área sea específicamente Lavadero (se diagrama en DiagramacionLavadero)
      const soloMecanicos = mantList.filter(
        (m) => !String(m.area || '').trim().toLowerCase().includes('lavadero')
      );

      setMecanicosDb(soloMecanicos);
      setVacaciones(vacList);
    } catch (e) {
      console.error('Error cargando nómina de mantenimiento:', e);
    } finally {
      setLoading(false);
    }
  };

  const loadDiagramacionesRango = async () => {
    if (!supabase) return;
    const monthStart = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-01`;
    const lastDay = new Date(calYear, calMonth + 1, 0).getDate();
    const monthEnd = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;

    const weekStart = weekDays[0]?.dateStr || monthStart;
    const weekEnd = weekDays[6]?.dateStr || monthEnd;

    const minDate = monthStart < weekStart ? monthStart : weekStart;
    const maxDate = monthEnd > weekEnd ? monthEnd : weekEnd;

    const { data } = await supabase
      .from('diagramacion_mecanicos')
      .select('fecha, id_mecanico')
      .gte('fecha', minDate)
      .lte('fecha', maxDate);

    const map: Record<string, string> = {};
    if (data) {
      data.forEach((r: any) => {
        if (r.fecha && r.id_mecanico) map[r.fecha] = r.id_mecanico;
      });
    }
    setAssignmentsByDate(map);
  };

  const isMecanicoEnVacaciones = (m: any, dateStr: string): boolean => {
    const mNorm = normalizeName(m.apellido_nombre || '');
    return vacaciones.some((v) => {
      if (v.fecha_inicio > dateStr || v.fecha_fin < dateStr) return false;
      const matchLeg = Boolean(m.legajo && v.legajo && String(m.legajo).trim() === String(v.legajo).trim());
      const matchNom = Boolean(mNorm && normalizeName(v.apellido_nombre || '') === mNorm);
      return matchLeg || matchNom;
    });
  };

  const getMecanicosDisponiblesDia = (dateStr: string): Option[] => {
    return mecanicosDb
      .filter((m) => !isMecanicoEnVacaciones(m, dateStr))
      .map((m) => ({
        value: m.id_mecanico,
        label: `${m.apellido_nombre}${m.area ? ` (${m.area})` : ''}`
      }));
  };

  const getMecanicosEnVacacionesDia = (dateStr: string): any[] => {
    return mecanicosDb.filter((m) => isMecanicoEnVacaciones(m, dateStr));
  };

  const handleSaveWeek = async () => {
    if (!supabase) return;
    setIsSaving(true);
    setMessage(null);

    try {
      const toUpsert: { fecha: string; id_mecanico: string }[] = [];
      const toDelete: string[] = [];

      weekDays.forEach((w) => {
        const idMec = weekEdits[w.dateStr];
        if (idMec) {
          toUpsert.push({ fecha: w.dateStr, id_mecanico: idMec });
        } else if (assignmentsByDate[w.dateStr]) {
          toDelete.push(w.dateStr);
        }
      });

      if (toUpsert.length > 0) {
        const { error } = await supabase
          .from('diagramacion_mecanicos')
          .upsert(toUpsert, { onConflict: 'fecha' });
        if (error) throw error;
      }

      if (toDelete.length > 0) {
        const { error: delErr } = await supabase
          .from('diagramacion_mecanicos')
          .delete()
          .in('fecha', toDelete);
        if (delErr) throw delErr;
      }

      await loadDiagramacionesRango();
      setMessage({
        type: 'success',
        text: `Semana del ${formatFechaAR(weekDays[0].dateStr)} al ${formatFechaAR(weekDays[6].dateStr)} guardada exitosamente.`
      });
      setTimeout(() => setMessage(null), 4500);
    } catch (err: any) {
      console.error(err);
      setMessage({ type: 'error', text: err.message || 'Error al guardar la semana.' });
    } finally {
      setIsSaving(false);
    }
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

  // Resumen de mecánicos en vacaciones en algún día de la semana visible
  const vacacionesSemanaResumen = useMemo(() => {
    const map = new Map<string, { nombre: string; dias: string[] }>();
    weekDays.forEach((w) => {
      mecanicosDb.forEach((m) => {
        if (isMecanicoEnVacaciones(m, w.dateStr)) {
          const entry = map.get(m.id_mecanico) || { nombre: m.apellido_nombre, dias: [] };
          entry.dias.push(`${w.dayName.substring(0, 3)} ${formatFechaAR(w.dateStr).substring(0, 5)}`);
          map.set(m.id_mecanico, entry);
        }
      });
    });
    return Array.from(map.values());
  }, [weekDays, mecanicosDb, vacaciones]);

  return (
    <div className="flex-1 bg-slate-50 flex flex-col h-full overflow-hidden">
      <Header title="Mecánica Matutina" subtitle="Diagramación Semanal de Controles Matutinos">
        <button
          onClick={handleSaveWeek}
          disabled={isSaving}
          className="flex items-center gap-1.5 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-lg shadow-sm transition-colors cursor-pointer disabled:opacity-50"
        >
          <Save className="w-4 h-4 text-emerald-400" />
          <span>{isSaving ? 'Guardando...' : 'Guardar Semana'}</span>
        </button>
      </Header>

      <div className="flex-1 overflow-y-auto p-4 md:p-6">
        <div className="max-w-7xl mx-auto space-y-5">

          {message && (
            <div className={`p-3.5 rounded-xl border text-xs font-bold flex items-center gap-2 shadow-sm ${
              message.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}>
              {message.type === 'success' ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <AlertTriangle className="w-4 h-4 text-red-600" />}
              <span>{message.text}</span>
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

                {/* Selectores de Mes y Año */}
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
                    const isInWeek = weekDateSet.has(dateStr);
                    const hasAssigned = Boolean(assignmentsByDate[dateStr]);

                    return (
                      <button
                        key={dayNum}
                        type="button"
                        onClick={() => setSelectedDate(dateStr)}
                        className={`p-1.5 rounded-lg border text-xs font-bold flex flex-col items-center justify-between min-h-[44px] transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                            : isInWeek
                            ? 'bg-blue-50 text-blue-800 border-blue-300 hover:bg-blue-100'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <span>{dayNum}</span>
                        <span
                          className={`w-1.5 h-1.5 rounded-full mt-1 ${
                            hasAssigned
                              ? isSelected
                                ? 'bg-white'
                                : 'bg-emerald-500'
                              : 'bg-transparent'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>

                <p className="text-[11px] text-slate-500 text-center">
                  Haga clic en cualquier día para visualizar su semana completa (<strong>Lunes a Domingo</strong>).
                </p>
              </div>

              {/* Resumen de Vacaciones de la Semana */}
              <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-4 space-y-3">
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                  <CalendarCheck className="w-4 h-4 text-blue-600" /> Dotación Mantenimiento ({mecanicosDb.length})
                </h4>

                {vacacionesSemanaResumen.length === 0 ? (
                  <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-[11px] text-emerald-800 font-semibold">
                    Todo el personal mecánico está disponible durante esta semana (sin vacaciones).
                  </div>
                ) : (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-[11px] space-y-1.5">
                    <span className="font-bold text-amber-900 block">Excluidos por Vacaciones en esta semana:</span>
                    <ul className="space-y-1 text-amber-800">
                      {vacacionesSemanaResumen.map((v, idx) => (
                        <li key={idx}>
                          • <strong>{v.nombre}</strong> ({v.dias.join(', ')})
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>

            {/* COLUMNA DERECHA: VISUALIZACIÓN SEMANAL LUNES A DOMINGO */}
            <div className="lg:col-span-8 space-y-4">
              <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="text-[10px] font-black text-blue-600 uppercase tracking-widest block">
                    Semana Seleccionada (Lunes a Domingo)
                  </span>
                  <h2 className="text-base md:text-lg font-black text-slate-800">
                    Del {formatFechaAR(weekDays[0].dateStr)} al {formatFechaAR(weekDays[6].dateStr)}
                  </h2>
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <Wrench className="w-4 h-4 text-slate-400" />
                  <span>
                    Días diagramados:{' '}
                    <strong className="text-slate-800">
                      {weekDays.filter((w) => weekEdits[w.dateStr]).length} / 7
                    </strong>
                  </span>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl shadow-sm divide-y divide-slate-100">
                {loading ? (
                  <div className="p-12 text-center text-slate-400 font-bold text-sm animate-pulse">
                    Cargando mecánicos y diagramación semanal...
                  </div>
                ) : (
                  weekDays.map((w) => {
                    const optionsDia = getMecanicosDisponiblesDia(w.dateStr);
                    const excluidosDia = getMecanicosEnVacacionesDia(w.dateStr);
                    const assignedId = weekEdits[w.dateStr] || '';

                    const selectedObj = assignedId
                      ? optionsDia.find((o) => o.value === assignedId) ||
                        (() => {
                          const found = mecanicosDb.find((m) => m.id_mecanico === assignedId);
                          return found ? { value: found.id_mecanico, label: `${found.apellido_nombre} (⚠️ En vacaciones)` } : null;
                        })()
                      : null;

                    const isSelectedDay = w.dateStr === selectedDate;
                    const isTodayDay = w.dateStr === todayStr;

                    return (
                      <div
                        key={w.dateStr}
                        className={`p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 transition-colors ${
                          isSelectedDay ? 'bg-blue-50/40' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="md:w-48 flex-shrink-0">
                          <div className="flex items-center gap-2">
                            <span className={`text-sm font-black ${isSelectedDay ? 'text-blue-700' : 'text-slate-800'}`}>
                              {w.dayName}
                            </span>
                            {isTodayDay && (
                              <span className="px-1.5 py-0.5 text-[9px] font-black uppercase bg-emerald-100 text-emerald-800 rounded">
                                Hoy
                              </span>
                            )}
                            {isSelectedDay && (
                              <span className="px-1.5 py-0.5 text-[9px] font-black uppercase bg-blue-100 text-blue-700 rounded">
                                Seleccionado
                              </span>
                            )}
                          </div>
                          <span className="text-xs font-mono font-bold text-slate-500">
                            {formatFechaAR(w.dateStr)}
                          </span>
                        </div>

                        <div className="flex-1 space-y-1.5">
                          <Select
                            options={optionsDia}
                            value={selectedObj}
                            onChange={(val) =>
                              setWeekEdits((prev) => ({
                                ...prev,
                                [w.dateStr]: val ? val.value : ''
                              }))
                            }
                            isClearable
                            placeholder="-- Sin mecánico asignado --"
                            noOptionsMessage={() => 'No hay mecánicos disponibles'}
                            menuPortalTarget={document.body}
                            styles={{
                              control: (base) => ({
                                ...base,
                                minHeight: '38px',
                                fontSize: '13px',
                                fontWeight: 'bold',
                                borderColor: selectedObj ? '#93c5fd' : '#cbd5e1',
                                borderRadius: '0.5rem'
                              }),
                              menuPortal: (base) => ({ ...base, zIndex: 9999 })
                            }}
                          />

                          {excluidosDia.length > 0 && (
                            <p className="text-[10px] text-amber-700 font-medium">
                              En vacaciones este día: {excluidosDia.map((e) => e.apellido_nombre).join(', ')}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

          </div>
        </div>
      </div>
    </div>
  );
}