import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import Header from '../components/Header';
import Select from 'react-select';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { getActiveLavaderoShiftForUser, getLocalDateStr, ActiveLavaderoShift } from '../lib/lavaderoService';
import {
  CheckCircle2,
  AlertTriangle,
  Clock,
  CalendarCheck,
  Sparkles,
  ExternalLink,
  ShieldAlert,
  Bus,
  User
} from 'lucide-react';

type Calificacion = '1' | '2' | '3' | '4' | '5' | 'N/A';

const OPCIONES_ESCALA: Calificacion[] = ['1', '2', '3', '4', '5', 'N/A'];

const INTERIOR_ITEMS = [
  { key: 'torpedo_y_cabina', label: 'Torpedo y cabina' },
  { key: 'vidrios', label: 'Vidrios' },
  { key: 'bauleras', label: 'Bauleras' },
  { key: 'calefacciones', label: 'Calefacciones' },
  { key: 'bano', label: 'Baño' },
  { key: 'piso', label: 'Piso' },
  { key: 'escalera', label: 'Escalera' },
  { key: 'puerta_y_parantes', label: 'Puerta y parantes' },
  { key: 'asientos', label: 'Asientos' },
  { key: 'pasamanos', label: 'Pasamanos' },
  { key: 'carga_bano_y_lavamanos', label: 'Carga de baño y lavamanos' }
];

const FRENTE_ITEMS = [
  { key: 'parabrisas', label: 'Parabrisas' },
  { key: 'parantes', label: 'Parantes' },
  { key: 'espejos', label: 'Espejos' },
  { key: 'paragolpes', label: 'Paragolpes' },
  { key: 'cola_completa', label: 'Cola completa' }
];

const LATERALES_ITEMS = [
  { key: 'vidrios', label: 'Vidrios' },
  { key: 'chapas', label: 'Chapas' },
  { key: 'ruedas_limpias', label: 'Ruedas limpias' },
  { key: 'barreros', label: 'Barreros' },
  { key: 'bodegas', label: 'Bodegas' },
  { key: 'ruedas_pintadas', label: 'Ruedas pintadas' }
];

function formatFechaAR(fechaStr: string): string {
  if (!fechaStr) return '';
  const [y, m, d] = fechaStr.split('-');
  return `${d}/${m}/${y}`;
}

export default function ControlLimpieza() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [checkingShift, setCheckingShift] = useState(true);
  const [isAllowed, setIsAllowed] = useState(false);
  const [activeShift, setActiveShift] = useState<ActiveLavaderoShift | null>(null);
  const [legajo, setLegajo] = useState('');
  const [todayShifts, setTodayShifts] = useState<string[]>([]);

  // Fecha y Hora bloqueadas al día de ejecución
  const [fechaHoy, setFechaHoy] = useState(() => getLocalDateStr());
  const [horaActual, setHoraActual] = useState(() => new Date().toTimeString().substring(0, 5));

  // Fallback para Administrador en vista previa
  const [adminGrupo, setAdminGrupo] = useState('GRUPO ROJO');
  const [adminTurno, setAdminTurno] = useState('Mañana');

  // Selector de Unidad
  const [flotaOptions, setFlotaOptions] = useState<{ value: string; label: string }[]>([]);
  const [selectedUnidad, setSelectedUnidad] = useState<{ value: string; label: string } | null>(null);

  // Respuestas del formulario
  const [interior, setInterior] = useState<Record<string, Calificacion>>({});
  const [frente, setFrente] = useState<Record<string, Calificacion>>({});
  const [laterales, setLaterales] = useState<Record<string, Calificacion>>({});
  const [observacion, setObservacion] = useState('');

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successPopup, setSuccessPopup] = useState<any | null>(null);

  useEffect(() => {
    const timer = setInterval(() => {
      const now = new Date();
      setFechaHoy(getLocalDateStr(now));
      setHoraActual(now.toTimeString().substring(0, 5));
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    async function init() {
      if (!user) return;
      setCheckingShift(true);

      const shiftRes = await getActiveLavaderoShiftForUser(user);
      setActiveShift(shiftRes.activeShift);
      setLegajo(shiftRes.legajo);
      setTodayShifts(shiftRes.todayShifts);

      const puedeEntrar = shiftRes.isDiagramadoAhora || user.rol === 'Administrador';
      setIsAllowed(puedeEntrar);
      setCheckingShift(false);

      if (puedeEntrar) {
        loadFlota();
      }
    }
    init();
  }, [user]);

  const loadFlota = async () => {
    try {
      let lista: any[] = [];
      if (supabase) {
        const { data } = await supabase.from('flota_activa').select('unidad, patente').order('unidad');
        if (data && data.length > 0) lista = data;
      }
      if (lista.length === 0) {
        const local = localStorage.getItem('ext_store_flota_activa');
        if (local) lista = Object.values(JSON.parse(local));
      }
      setFlotaOptions(
        lista
          .filter((u) => u.unidad)
          .sort((a, b) => String(a.unidad).localeCompare(String(b.unidad), undefined, { numeric: true }))
          .map((u) => ({
            value: u.unidad,
            label: `${u.unidad}${u.patente ? ` (${u.patente})` : ''}`
          }))
      );
    } catch (e) {
      console.error('Error cargando flota:', e);
    }
  };

  const totalItems = INTERIOR_ITEMS.length + FRENTE_ITEMS.length + LATERALES_ITEMS.length;
  const completedItems =
    Object.keys(interior).length + Object.keys(frente).length + Object.keys(laterales).length;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!selectedUnidad) {
      setErrorMsg('Debe seleccionar la Unidad / Interno controlada.');
      return;
    }

    const faltanInterior = INTERIOR_ITEMS.some((i) => !interior[i.key]);
    const faltanFrente = FRENTE_ITEMS.some((i) => !frente[i.key]);
    const faltanLaterales = LATERALES_ITEMS.some((i) => !laterales[i.key]);

    if (faltanInterior || faltanFrente || faltanLaterales) {
      setErrorMsg('Debe calificar todos los ítems obligatorios (*) en las tres secciones antes de guardar.');
      return;
    }

    const now = new Date();
    const fechaEjecucion = getLocalDateStr(now);
    const horaEjecucion = now.toTimeString().substring(0, 5);
    const grupoFinal = activeShift ? activeShift.grupo : adminGrupo;
    const turnoFinal = activeShift
      ? `${activeShift.turno} (${activeShift.hora_inicio} a ${activeShift.hora_fin})`
      : adminTurno;

    setSaving(true);
    try {
      const payload = {
        fecha: fechaEjecucion,
        hora: horaEjecucion,
        fecha_turno: activeShift ? activeShift.fecha : fechaEjecucion,
        usuario_id: user?.id || null,
        colaborador: user?.nombre_apellido || 'Colaborador',
        legajo: legajo || null,
        grupo: grupoFinal,
        turno: turnoFinal,
        unidad: selectedUnidad.value,
        respuestas_interior: interior,
        respuestas_exterior_frente: frente,
        respuestas_exterior_laterales: laterales,
        observaciones: observacion.trim() || null
      };

      if (supabase) {
        const { error } = await supabase.from('control_limpieza_unidades').insert([payload]);
        if (error) throw error;
      }

      try {
        const local = JSON.parse(localStorage.getItem('app_control_limpieza') || '[]');
        local.unshift({ ...payload, id: `local_${Date.now()}` });
        localStorage.setItem('app_control_limpieza', JSON.stringify(local));
      } catch {}

      setSuccessPopup({
        unidad: selectedUnidad.value,
        colaborador: payload.colaborador,
        grupo: grupoFinal,
        turno: turnoFinal,
        fecha: formatFechaAR(fechaEjecucion),
        hora: horaEjecucion
      });

      setSelectedUnidad(null);
      setInterior({});
      setFrente({});
      setLaterales({});
      setObservacion('');
    } catch (err: any) {
      console.error('Error guardando control de limpieza:', err);
      setErrorMsg('Error al guardar en la base de datos: ' + (err.message || err));
    } finally {
      setSaving(false);
    }
  };

  if (checkingShift) {
    return (
      <div className="flex-1 flex items-center justify-center bg-slate-50 p-4">
        <p className="text-slate-500 font-bold text-sm animate-pulse">Verificando diagramación de Lavadero...</p>
      </div>
    );
  }

  if (!isAllowed) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-slate-50 p-4">
        <div className="bg-white p-6 rounded-xl shadow-lg text-center max-w-md w-full border border-slate-200 space-y-5">
          <div className="w-14 h-14 bg-amber-100 text-amber-600 rounded-full flex items-center justify-center mx-auto">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-800 mb-2">Acceso Restringido</h2>
            <p className="text-slate-600 text-xs sm:text-sm leading-relaxed">
              La pantalla <strong>Control de Limpieza de Unidades</strong> solo está visible y habilitada para el personal diagramado en Lavadero en la fecha y turno actual.
            </p>
          </div>
          {todayShifts.length > 0 && (
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-left text-xs space-y-1">
              <span className="font-bold text-slate-700 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-blue-600" /> Sus turnos programados:
              </span>
              {todayShifts.map((s, idx) => (
                <p key={idx} className="text-slate-600">• {s}</p>
              ))}
            </div>
          )}
          <button
            onClick={() => navigate('/mis-vacaciones')}
            className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg transition-colors flex items-center justify-center gap-2 text-sm cursor-pointer"
          >
            <CalendarCheck className="w-4 h-4" /> Ir a Mis Vacaciones
          </button>
        </div>
      </div>
    );
  }

  const renderMatrixSection = (
    title: string,
    items: { key: string; label: string }[],
    values: Record<string, Calificacion>,
    setValues: React.Dispatch<React.SetStateAction<Record<string, Calificacion>>>
  ) => (
    <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden w-full">
      <div className="p-3.5 sm:p-5 border-b border-slate-100 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm sm:text-base font-bold text-slate-800 flex items-center gap-1">
            <span className="truncate">{title}</span>
            <span className="text-red-500 font-black">*</span>
          </h3>
          <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 leading-snug">
            Califique del 1 al 5 (1 menor valor, 5 mayor valor de satisfacción) o N/A
          </p>
        </div>
        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 whitespace-nowrap flex-shrink-0">
          {items.filter((i) => values[i.key]).length} / {items.length}
        </span>
      </div>

      {/* VISTA MÓVIL (< 640px): Sin scroll horizontal, todo visible en pantalla */}
      <div className="sm:hidden divide-y divide-slate-100">
        {items.map((item, idx) => {
          const selected = values[item.key];
          return (
            <div
              key={item.key}
              className={`p-3 space-y-2 ${idx % 2 === 0 ? 'bg-slate-50/60' : 'bg-white'}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800 leading-tight">{item.label}</span>
                {selected ? (
                  <span className="text-[10px] font-black px-2 py-0.5 rounded bg-blue-100 text-blue-700 flex-shrink-0">
                    {selected}
                  </span>
                ) : (
                  <span className="text-[10px] font-medium text-slate-400 flex-shrink-0">Pendiente</span>
                )}
              </div>

              <div className="grid grid-cols-6 gap-1.5 w-full">
                {OPCIONES_ESCALA.map((op) => {
                  const isChecked = selected === op;
                  return (
                    <button
                      key={op}
                      type="button"
                      onClick={() => setValues((prev) => ({ ...prev, [item.key]: op }))}
                      className={`h-9 rounded-lg border font-bold text-xs flex items-center justify-center transition-all cursor-pointer active:scale-95 ${
                        isChecked
                          ? 'bg-blue-600 border-blue-600 text-white shadow-sm'
                          : 'bg-white border-slate-300 text-slate-600 hover:border-blue-400'
                      }`}
                    >
                      {op}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* VISTA TABLET / ESCRITORIO (>= 640px): Matriz de círculos */}
      <div className="hidden sm:block p-4 md:p-5">
        <table className="w-full text-xs md:text-sm border-collapse table-fixed">
          <thead>
            <tr className="text-slate-600 font-bold border-b border-slate-200">
              <th className="text-left py-2.5 px-2 w-[40%]">Ítem a controlar</th>
              {OPCIONES_ESCALA.map((op) => (
                <th key={op} className="text-center py-2.5 px-1 w-[10%]">
                  {op}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((item, idx) => {
              const selected = values[item.key];
              return (
                <tr key={item.key} className={idx % 2 === 0 ? 'bg-slate-50/70' : 'bg-white'}>
                  <td className="py-3 px-2 font-semibold text-slate-800">{item.label}</td>
                  {OPCIONES_ESCALA.map((op) => {
                    const isChecked = selected === op;
                    return (
                      <td key={op} className="py-2.5 px-1 text-center">
                        <button
                          type="button"
                          onClick={() => setValues((prev) => ({ ...prev, [item.key]: op }))}
                          aria-label={`${item.label} calificación ${op}`}
                          className={`w-8 h-8 rounded-full border-2 inline-flex items-center justify-center transition-all cursor-pointer ${
                            isChecked
                              ? 'border-blue-600 bg-blue-600 text-white font-black shadow-sm scale-105'
                              : 'border-slate-300 bg-white text-slate-400 hover:border-blue-400'
                          }`}
                        >
                          <span className={`w-2.5 h-2.5 rounded-full ${isChecked ? 'bg-white' : 'bg-transparent'}`} />
                        </button>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <div className="flex-1 bg-slate-50 flex flex-col h-full overflow-hidden w-full max-w-full">
      <Header title="Control Limpieza" subtitle="Control de Limpieza de Unidades">
        <span className="text-[11px] font-bold px-2.5 py-1 bg-blue-50 text-blue-700 border border-blue-200 rounded-full whitespace-nowrap">
          {completedItems} / {totalItems}
        </span>
      </Header>

      <div className="flex-1 overflow-y-auto overflow-x-hidden p-3 sm:p-6 lg:p-8 w-full">
        <form onSubmit={handleSave} className="max-w-3xl mx-auto space-y-4 pb-24 sm:pb-12 w-full">

          {/* Tarjeta de Cabecera compacta para móviles */}
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5 gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles className="w-4 h-4 sm:w-5 sm:h-5 text-cyan-600 flex-shrink-0" />
                <h2 className="text-xs sm:text-sm font-black text-slate-800 uppercase tracking-wide truncate">
                  Control de Limpieza de Unidades
                </h2>
              </div>
              {!activeShift && user?.rol === 'Administrador' && (
                <span className="text-[10px] font-bold bg-amber-100 text-amber-800 px-2 py-0.5 rounded flex-shrink-0">
                  Admin
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <div className="col-span-2 sm:col-span-1">
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Colaborador</label>
                <div className="bg-slate-100 border border-slate-200 rounded-lg px-2.5 py-2 text-xs font-bold text-slate-800 flex items-center gap-1.5 truncate">
                  <User className="w-3.5 h-3.5 text-slate-500 flex-shrink-0" />
                  <span className="truncate">{user?.nombre_apellido}</span>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Fecha (Hoy)</label>
                <div className="bg-slate-100 border border-slate-200 rounded-lg px-2.5 py-2 text-xs font-mono font-bold text-slate-700 text-center sm:text-left">
                  {formatFechaAR(fechaHoy)}
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Hora Actual</label>
                <div className="bg-slate-100 border border-slate-200 rounded-lg px-2.5 py-2 text-xs font-mono font-bold text-slate-700 text-center sm:text-left">
                  {horaActual} hs
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Grupo</label>
                {activeShift ? (
                  <div className="bg-blue-50 border border-blue-200 rounded-lg px-2.5 py-2 text-xs font-black text-blue-800 truncate">
                    {activeShift.grupo}
                  </div>
                ) : (
                  <select
                    value={adminGrupo}
                    onChange={(e) => setAdminGrupo(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-lg px-2 py-2 text-xs font-bold"
                  >
                    <option value="GRUPO ROJO">GRUPO ROJO</option>
                    <option value="GRUPO AMARILLO">GRUPO AMARILLO</option>
                    <option value="GRUPO AZUL">GRUPO AZUL</option>
                    <option value="GRUPO VERDE">GRUPO VERDE</option>
                  </select>
                )}
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Turno</label>
                {activeShift ? (
                  <div className="bg-blue-50 border border-blue-200 rounded-lg px-2.5 py-2 text-xs font-bold text-blue-800 truncate">
                    {activeShift.turno} ({activeShift.hora_inicio}-{activeShift.hora_fin})
                  </div>
                ) : (
                  <select
                    value={adminTurno}
                    onChange={(e) => setAdminTurno(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-lg px-2 py-2 text-xs font-bold"
                  >
                    <option value="Mañana">Mañana (06:00-14:00)</option>
                    <option value="Tarde">Tarde (14:00-22:00)</option>
                    <option value="Noche">Noche (22:00-06:00)</option>
                    <option value="Full">Full</option>
                  </select>
                )}
              </div>

              <div className="col-span-2 sm:col-span-1">
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1 flex items-center gap-1">
                  <Bus className="w-3 h-3 text-blue-600" /> Unidad / Interno *
                </label>
                <Select
                  value={selectedUnidad}
                  onChange={(val) => setSelectedUnidad(val)}
                  options={flotaOptions}
                  placeholder="Seleccionar unidad..."
                  menuPortalTarget={document.body}
                  className="text-xs font-bold"
                  styles={{
                    control: (base) => ({ ...base, minHeight: '36px', borderRadius: '0.5rem' }),
                    menuPortal: (base) => ({ ...base, zIndex: 9999 })
                  }}
                />
              </div>
            </div>
          </div>

          {/* SECCIÓN 1: Básico Interior */}
          {renderMatrixSection('Básico Interior', INTERIOR_ITEMS, interior, setInterior)}

          {/* SECCIÓN 2: Básico Exterior-FRENTE */}
          {renderMatrixSection('Básico Exterior-FRENTE', FRENTE_ITEMS, frente, setFrente)}

          {/* SECCIÓN 3: Básico Exterior- LATERALES */}
          {renderMatrixSection('Básico Exterior- LATERALES', LATERALES_ITEMS, laterales, setLaterales)}

          {/* Observación */}
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-5 shadow-sm">
            <label className="block text-xs sm:text-sm font-bold text-slate-800 mb-2">Observación:</label>
            <textarea
              rows={3}
              value={observacion}
              onChange={(e) => setObservacion(e.target.value)}
              placeholder="Ingrese observaciones adicionales sobre la limpieza de la unidad..."
              className="w-full bg-slate-50 border border-slate-300 rounded-lg p-3 text-xs sm:text-sm focus:outline-none focus:border-blue-500 focus:bg-white"
            />
          </div>

          {errorMsg && (
            <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs sm:text-sm font-bold text-red-700 flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 flex-shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* BOTÓN 1: GUARDAR RESPUESTAS (AZUL) */}
          <button
            type="submit"
            disabled={saving}
            className="w-full bg-blue-600 hover:bg-blue-700 active:scale-[0.99] text-white font-black py-3.5 sm:py-4 rounded-xl shadow-md shadow-blue-600/25 text-sm sm:text-base uppercase tracking-wider transition-all cursor-pointer disabled:opacity-50"
          >
            {saving ? 'GUARDANDO...' : '1 - GUARDAR RESPUESTAS'}
          </button>

          {/* SECCIÓN INFERIOR: CARGA DE NOVEDAD SGM (BOTÓN ROJO) */}
          <div className="pt-3 text-center space-y-2.5">
            <h4 className="text-xs sm:text-base font-black text-slate-900 uppercase tracking-tight leading-snug">
              REGISTRO DE FALLA O NOVEDAD PARA SER TRABAJADA POR MANTENIMIENTO
            </h4>
            <p className="text-[11px] sm:text-xs text-slate-500 leading-snug">
              Si encontró fallas de mecánica ligera o requiere reparaciones, por favor ingrese al sistema de mantenimiento.
            </p>
            <button
              type="button"
              onClick={() => window.open('http://buttini.sgm.lym.com.ar/Account/Login', '_blank', 'noopener,noreferrer')}
              className="w-full sm:w-auto px-6 sm:px-10 py-3.5 bg-red-600 hover:bg-red-700 active:scale-[0.99] text-white font-black text-xs sm:text-sm uppercase tracking-wider rounded-xl shadow-md shadow-red-600/25 transition-all inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>2 - CARGAR PARTE DE NOVEDAD SGM</span>
              <ExternalLink className="w-4 h-4 flex-shrink-0" />
            </button>
          </div>

        </form>
      </div>

      {/* POPUP DE CONFIRMACIÓN OK */}
      {successPopup && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full p-5 sm:p-6 text-center space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="w-14 h-14 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <div>
              <h3 className="text-lg sm:text-xl font-black text-slate-800">¡Todo OK! Respuestas Guardadas</h3>
              <p className="text-xs text-slate-500 mt-1">
                El Control de Limpieza de la unidad fue registrado correctamente en la base de datos.
              </p>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-left text-xs space-y-1.5">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Unidad:</span>
                <span className="font-black text-slate-800">{successPopup.unidad}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Colaborador:</span>
                <span className="font-bold text-slate-800 text-right truncate">{successPopup.colaborador}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Grupo / Turno:</span>
                <span className="font-bold text-blue-700 text-right">{successPopup.grupo} — {successPopup.turno}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Fecha y Hora:</span>
                <span className="font-mono font-bold text-slate-700">{successPopup.fecha} {successPopup.hora} hs</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSuccessPopup(null)}
              className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-sm transition-colors cursor-pointer"
            >
              Aceptar y Continuar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}