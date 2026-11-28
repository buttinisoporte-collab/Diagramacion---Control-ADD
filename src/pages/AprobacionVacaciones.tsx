import React, { useState, useEffect } from 'react';
import Header from '../components/Header';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { 
  Users, 
  CheckCircle, 
  XCircle, 
  Edit3, 
  AlertTriangle, 
  Clock, 
  Calendar,
  Sun,
  Snowflake,
  ShieldAlert,
  ShieldCheck,
  MessageSquare,
  X,
  Save,
  Trash2
} from 'lucide-react';

interface Solicitud {
  id: string;
  legajo: string;
  apellido_nombre: string;
  sector: string;
  fecha_inicio: string;
  fecha_fin: string;
  cantidad_dias: number;
  estado: string;
  es_verano: boolean;
  es_invierno: boolean;
  requiere_excepcion: boolean;
  logs_aprobacion: any[];
  created_at: string;
}

interface CupoConfig {
  sector: string;
  cupo_maximo: number;
}

interface ModalAutorizarState {
  isOpen: boolean;
  sol: Solicitud | null;
  veranoConsecutivo: boolean;
  registroPrevioVerano: Solicitud | null;
  excedeCupo: boolean;
  simultaneos: number;
  maxCupo: number;
  menor7Dias: boolean;
}

export default function AprobacionVacaciones() {
  const { user } = useAuth();
  
  const [solicitudes, setSolicitudes] = useState<Solicitud[]>([]);
  const [cupos, setCupos] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [miSectorUsuario, setMiSectorUsuario] = useState<string>('');
  const [sectorFiltro, setSectorFiltro] = useState<string>('Todos');
  const [sectoresDisponibles, setSectoresDisponibles] = useState<string[]>([]);
  
  // Estado para Modal de Modificación de Fechas
  const [modalModificar, setModalModificar] = useState<{isOpen: boolean, sol: Solicitud | null}>({ isOpen: false, sol: null });
  const [nuevaInicio, setNuevaInicio] = useState('');
  const [nuevaFin, setNuevaFin] = useState('');

  // Estado para Modal de Autorización Expresa (Verano consecutivo / Excepciones / Cupo)
  const [modalAutorizar, setModalAutorizar] = useState<ModalAutorizarState>({
    isOpen: false,
    sol: null,
    veranoConsecutivo: false,
    registroPrevioVerano: null,
    excedeCupo: false,
    simultaneos: 0,
    maxCupo: 1,
    menor7Dias: false
  });
  const [autorizacionExpresa, setAutorizacionExpresa] = useState(false);
  const [observacionAutorizacion, setObservacionAutorizacion] = useState('');

  const [mensaje, setMensaje] = useState<{type: 'success' | 'error', text: string} | null>(null);

  useEffect(() => {
    cargarDatos();
  }, [user]);

  const formatFecha = (fechaStr: string | null | undefined): string => {
    if (!fechaStr) return '-';
    const parts = fechaStr.split('T')[0].split('-');
    if (parts.length !== 3) return fechaStr;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  };

  // Devuelve el año de inicio de la temporada estival (Dic-Feb). Ej: Dic 2025, Ene 2026, Feb 2026 => 2025 (Verano 2025/2026)
  const getTemporadasVerano = (inicio: string, fin: string): number[] => {
    if (!inicio || !fin) return [];
    const start = new Date(inicio + 'T12:00:00');
    const end = new Date(fin + 'T12:00:00');
    if (isNaN(start.getTime()) || isNaN(end.getTime()) || end < start) return [];

    const temporadas = new Set<number>();
    const cursor = new Date(start);
    while (cursor <= end) {
      const m = cursor.getMonth() + 1;
      const y = cursor.getFullYear();
      if (m === 12) temporadas.add(y);
      else if (m === 1 || m === 2) temporadas.add(y - 1);
      cursor.setDate(cursor.getDate() + 1);
    }
    return Array.from(temporadas);
  };

  const cargarDatos = async () => {
    if (!user || !supabase) return;
    setLoading(true);

    try {
      // 1. Obtener el sector del usuario logueado para filtrar (si no es Admin/RRHH)
      let miSector = '';
      if (user.rol !== 'Administrador' && user.rol !== 'Administrativo') {
        const { data: colabData } = await supabase
          .from('vw_personal_completo')
          .select('sector')
          .eq('apellido_nombre', user.nombre_apellido)
          .limit(1)
          .maybeSingle();
        
        if (colabData) {
          miSector = colabData.sector;
          setMiSectorUsuario(miSector);
          setSectorFiltro(miSector);
        }
      } else {
        setMiSectorUsuario('');
      }

      // 2. Cargar configuración de cupos
      const { data: configData } = await supabase.from('vacaciones_configuracion').select('*');
      const cuposMap: Record<string, number> = {};
      const sectores: string[] = [];
      if (configData) {
        configData.forEach((c: CupoConfig) => {
          cuposMap[c.sector] = c.cupo_maximo;
          sectores.push(c.sector);
        });
      }
      setCupos(cuposMap);
      setSectoresDisponibles(sectores);

      // 3. Cargar todas las solicitudes (para validar correctamente historial de verano aunque haya cambio de sector)
      const { data: solData, error } = await supabase
        .from('vacaciones_solicitudes')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;
      setSolicitudes(solData || []);
    } catch (err) {
      console.error("Error al cargar datos:", err);
    } finally {
      setLoading(false);
    }
  };

  const verificarVeranoConsecutivo = (sol: Solicitud): { bloqueado: boolean; registroPrevio: Solicitud | null } => {
    const tempsActual = getTemporadasVerano(sol.fecha_inicio, sol.fecha_fin);
    if (tempsActual.length === 0 && !sol.es_verano) {
      return { bloqueado: false, registroPrevio: null };
    }

    const registroPrevio = solicitudes.find(s => {
      if (s.legajo !== sol.legajo || s.id === sol.id) return false;
      if (!['Aprobado_Sector', 'Aprobado_Empleado', 'Impreso', 'Archivado', 'Liquidado'].includes(s.estado)) return false;

      const tempsPrev = getTemporadasVerano(s.fecha_inicio, s.fecha_fin);
      return tempsActual.some(tAct => tempsPrev.includes(tAct - 1));
    }) || null;

    return { bloqueado: Boolean(registroPrevio), registroPrevio };
  };

  const calcularAusenciasSimultaneas = (sector: string, inicio: string, fin: string, currentId: string) => {
    const start = new Date(inicio + 'T12:00:00').getTime();
    const end = new Date(fin + 'T12:00:00').getTime();
    
    const superpuestas = solicitudes.filter(s => 
      s.sector === sector && 
      s.id !== currentId &&
      ['Aprobado_Sector', 'Aprobado_Empleado', 'Impreso', 'Archivado', 'Liquidado'].includes(s.estado) &&
      (new Date(s.fecha_inicio + 'T12:00:00').getTime() <= end && new Date(s.fecha_fin + 'T12:00:00').getTime() >= start)
    );

    return superpuestas.length;
  };

  const procesarAccion = async (
    sol: Solicitud, 
    accion: 'Aprobado_Sector' | 'Rechazado' | 'Cancelado', 
    justificacion: string = '',
    extraLogFields: Record<string, any> = {}
  ) => {
    try {
      const logs = sol.logs_aprobacion || [];
      let labelAccion = '';
      if (accion === 'Aprobado_Sector') {
        labelAccion = extraLogFields.autorizo_verano_consecutivo || extraLogFields.autorizo_menor_7_dias || extraLogFields.autorizo_exceso_cupo
          ? 'Autorización Expresa Jefatura'
          : 'Aprobación Jefatura';
      }
      else if (accion === 'Rechazado') labelAccion = 'Rechazo';
      else labelAccion = 'Eliminación / Cancelación por Jefatura';

      const nuevoLog = {
        fecha: new Date().toISOString(),
        usuario: user?.nombre_apellido || 'Jefatura',
        accion: labelAccion,
        detalle: justificacion || 'Sin observaciones',
        ...extraLogFields
      };

      if (supabase) {
        const { error } = await supabase
          .from('vacaciones_solicitudes')
          .update({ 
            estado: accion,
            logs_aprobacion: [...logs, nuevoLog],
            updated_at: new Date().toISOString()
          })
          .eq('id', sol.id);

        if (error) throw error;
      }
      
      setMensaje({ type: 'success', text: `Solicitud procesada y pasada a estado: ${accion.replace('_', ' ')}.` });
      cargarDatos();
    } catch (error) {
      console.error(error);
      setMensaje({ type: 'error', text: 'Error al procesar la solicitud.' });
    }
  };

  const handleAprobar = (sol: Solicitud) => {
    const simultaneos = calcularAusenciasSimultaneas(sol.sector, sol.fecha_inicio, sol.fecha_fin, sol.id);
    const maxCupo = cupos[sol.sector] || 1;
    const excedeCupo = simultaneos >= maxCupo;
    const menor7Dias = sol.requiere_excepcion || sol.cantidad_dias < 7;
    const { bloqueado: veranoConsecutivo, registroPrevio } = verificarVeranoConsecutivo(sol);

    // Si hay cualquier restricción (Verano consecutivo, <7 días o cupo excedido), abrimos modal obligatorio de autorización expresa
    if (veranoConsecutivo || excedeCupo || menor7Dias) {
      setAutorizacionExpresa(false);
      setObservacionAutorizacion('');
      setModalAutorizar({
        isOpen: true,
        sol,
        veranoConsecutivo,
        registroPrevioVerano: registroPrevio,
        excedeCupo,
        simultaneos,
        maxCupo,
        menor7Dias
      });
      return;
    }

    procesarAccion(sol, 'Aprobado_Sector', 'Aprobación estándar de Jefatura.');
  };

  const handleConfirmarAutorizacionExpresa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalAutorizar.sol) return;
    if (!autorizacionExpresa) {
      alert('Debe marcar la casilla de autorización expresa para descartar las limitaciones.');
      return;
    }
    if (!observacionAutorizacion.trim()) {
      alert('Debe ingresar una observación obligatoria explicando el motivo de la autorización.');
      return;
    }

    const reglas: string[] = [];
    if (modalAutorizar.veranoConsecutivo) reglas.push('VERANO CONSECUTIVO');
    if (modalAutorizar.menor7Dias) reglas.push('PERÍODO MENOR A 7 DÍAS');
    if (modalAutorizar.excedeCupo) reglas.push('EXCESO DE CUPO OPERATIVO');

    const obsLimpia = observacionAutorizacion.trim();
    const detalleCompleto = `Regla(s) destrabada(s): ${reglas.join(', ')}. Observación Jefatura: ${obsLimpia}`;

    await procesarAccion(
      modalAutorizar.sol,
      'Aprobado_Sector',
      detalleCompleto,
      {
        autorizo_verano_consecutivo: modalAutorizar.veranoConsecutivo,
        autorizo_menor_7_dias: modalAutorizar.menor7Dias,
        autorizo_exceso_cupo: modalAutorizar.excedeCupo,
        observacion: obsLimpia
      }
    );

    setModalAutorizar(prev => ({ ...prev, isOpen: false, sol: null }));
  };

  const handleRechazar = (sol: Solicitud) => {
    const isAlreadyApproved = sol.estado === 'Aprobado_Sector' || sol.estado === 'Aprobado_Empleado';
    const msg = isAlreadyApproved 
      ? "La solicitud ya estaba aprobada. Indique el motivo por el cual la cancela/elimina:"
      : "Indique el motivo del rechazo:";
      
    const just = window.prompt(msg);
    if (just === null) return;
    
    procesarAccion(sol, 'Rechazado', just);
  };

  const handleGuardarModificacion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalModificar.sol) return;

    const sol = modalModificar.sol;
    
    const start = new Date(nuevaInicio + 'T12:00:00');
    const end = new Date(nuevaFin + 'T12:00:00');
    const diffTime = end.getTime() - start.getTime();
    if (diffTime < 0) {
      alert("La fecha de fin debe ser posterior a la de inicio.");
      return;
    }
    const nuevosDias = Math.round(diffTime / (1000 * 60 * 60 * 24)) + 1;
    
    const tempsVerano = getTemporadasVerano(nuevaInicio, nuevaFin);
    const esVerano = tempsVerano.length > 0;

    let esInvierno = false;
    const cursor = new Date(start);
    while (cursor <= end) {
      if (cursor.getMonth() + 1 === 7) {
        esInvierno = true;
        break;
      }
      cursor.setDate(cursor.getDate() + 1);
    }

    const requiereExcepcion = nuevosDias < 7;

    try {
      const logs = sol.logs_aprobacion || [];
      const isReopening = sol.estado === 'Aprobado_Sector' || sol.estado === 'Aprobado_Empleado';
      
      const nuevoLog = {
        fecha: new Date().toISOString(),
        usuario: user?.nombre_apellido,
        accion: isReopening ? 'Reapertura y Modificación' : 'Modificación Fechas',
        detalle: `Jefatura propone nuevas fechas: ${formatFecha(nuevaInicio)} al ${formatFecha(nuevaFin)} (${nuevosDias} días). Pendiente de aceptación por colaborador.`
      };

      if (supabase) {
        const { error } = await supabase
          .from('vacaciones_solicitudes')
          .update({ 
            fecha_inicio: nuevaInicio,
            fecha_fin: nuevaFin,
            cantidad_dias: nuevosDias,
            es_verano: esVerano,
            es_invierno: esInvierno,
            requiere_excepcion: requiereExcepcion,
            estado: 'Modificado',
            logs_aprobacion: [...logs, nuevoLog],
            updated_at: new Date().toISOString()
          })
          .eq('id', sol.id);

        if (error) throw error;
      }
      
      setMensaje({ type: 'success', text: `Fechas modificadas. El trámite volvió al colaborador para su aceptación.` });
      setModalModificar({ isOpen: false, sol: null });
      cargarDatos();
    } catch (error) {
      console.error(error);
      alert('Error al modificar las fechas.');
    }
  };

  const solicitudesFiltradas = solicitudes.filter(s => {
    if (miSectorUsuario) return s.sector === miSectorUsuario;
    return sectorFiltro === 'Todos' || s.sector === sectorFiltro;
  });

  return (
    <div className="flex-1 bg-slate-50 flex flex-col h-full overflow-hidden">
      <Header 
        title="Aprobación de Jefaturas" 
        subtitle="Gestión de Vacaciones del Equipo"
      />

      <div className="flex-1 overflow-y-auto p-4 md:p-6 lg:p-8">
        <div className="max-w-7xl mx-auto space-y-6">
          
          {/* Alertas Globales */}
          {mensaje && (
            <div className={`p-4 rounded-xl shadow-sm font-bold flex items-center gap-2 ${
              mensaje.type === 'success' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-red-50 text-red-700 border border-red-200'
            }`}>
              {mensaje.type === 'success' ? <CheckCircle className="w-5 h-5" /> : <AlertTriangle className="w-5 h-5" />}
              {mensaje.text}
            </div>
          )}

          {/* Panel Superior y Filtros */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 bg-blue-100 rounded-full flex items-center justify-center text-blue-600">
                <Users className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-800">Solicitudes del Equipo</h2>
                <p className="text-xs text-slate-500">Gestione aprobaciones, alternancia estival, modificaciones y cancelaciones</p>
              </div>
            </div>

            {(user?.rol === 'Administrador' || user?.rol === 'Administrativo') && (
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wide">Filtrar Sector:</span>
                <select
                  value={sectorFiltro}
                  onChange={(e) => setSectorFiltro(e.target.value)}
                  className="bg-slate-50 border border-slate-200 text-slate-800 text-sm rounded-lg px-3 py-1.5 font-bold focus:outline-none focus:border-blue-500"
                >
                  <option value="Todos">Todos los Sectores</option>
                  {sectoresDisponibles.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            )}
          </div>

          {/* Tabla de Solicitudes */}
          <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden min-h-[400px]">
            <div className="overflow-x-auto">
              {loading ? (
                <div className="p-12 text-center text-slate-400 font-bold animate-pulse">Cargando solicitudes...</div>
              ) : solicitudesFiltradas.length === 0 ? (
                <div className="p-12 text-center text-slate-400">
                  <Calendar className="w-12 h-12 mx-auto mb-3 text-slate-300" />
                  <p className="text-sm font-semibold">No hay solicitudes en su sector.</p>
                </div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] font-bold border-b border-slate-100">
                    <tr>
                      <th className="px-4 py-3">Colaborador</th>
                      <th className="px-4 py-3">Período Solicitado</th>
                      <th className="px-4 py-3 text-center">Días</th>
                      <th className="px-4 py-3">Alertas y Reglas</th>
                      <th className="px-4 py-3">Estado</th>
                      <th className="px-4 py-3 text-center min-w-[140px]">Acciones Jefatura</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {solicitudesFiltradas.map(sol => {
                      const superpuestos = calcularAusenciasSimultaneas(sol.sector, sol.fecha_inicio, sol.fecha_fin, sol.id);
                      const maxCupo = cupos[sol.sector] || 1;
                      const alertaCupo = superpuestos >= maxCupo;

                      const { bloqueado: veranoConsecutivo, registroPrevio } = verificarVeranoConsecutivo(sol);
                      const logAutorizacion = (sol.logs_aprobacion || []).slice().reverse().find(l => l.observacion || l.autorizo_verano_consecutivo);

                      const isPending = sol.estado === 'Solicitado' || sol.estado === 'Modificado';
                      const isReadOnly = ['Impreso', 'Archivado', 'Liquidado', 'Rechazado', 'Cancelado'].includes(sol.estado);

                      return (
                        <tr key={sol.id} className="hover:bg-slate-50 transition-colors">
                          <td className="px-4 py-3">
                            <span className="font-bold text-slate-800 block">{sol.apellido_nombre}</span>
                            <span className="text-[10px] text-slate-400 font-mono block">Leg: {sol.legajo} | {sol.sector}</span>
                          </td>
                          <td className="px-4 py-3 font-semibold text-slate-700">
                            {formatFecha(sol.fecha_inicio)} al {formatFecha(sol.fecha_fin)}
                          </td>
                          <td className="px-4 py-3 text-center">
                            <span className={`font-black text-sm ${sol.requiere_excepcion ? 'text-red-600' : 'text-slate-800'}`}>
                              {sol.cantidad_dias}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-col gap-1 items-start">
                              {(sol.es_verano || getTemporadasVerano(sol.fecha_inicio, sol.fecha_fin).length > 0) && (
                                <span className="text-orange-600 flex items-center gap-1 font-bold text-[10px] bg-orange-50 px-1.5 py-0.5 rounded border border-orange-100"><Sun className="w-3 h-3"/> Verano</span>
                              )}
                              {veranoConsecutivo && (
                                <span
                                  className="text-red-700 flex items-center gap-1 font-bold text-[10px] bg-red-50 px-1.5 py-0.5 rounded border border-red-200"
                                  title={registroPrevio ? `Ya gozó verano del ${formatFecha(registroPrevio.fecha_inicio)} al ${formatFecha(registroPrevio.fecha_fin)}` : 'Ya gozó verano en el período anterior'}
                                >
                                  <ShieldAlert className="w-3 h-3 flex-shrink-0"/> Verano Consecutivo (Requiere Autorización)
                                </span>
                              )}
                              {sol.es_invierno && (
                                <span className="text-cyan-600 flex items-center gap-1 font-bold text-[10px] bg-cyan-50 px-1.5 py-0.5 rounded border border-cyan-100"><Snowflake className="w-3 h-3"/> Invierno</span>
                              )}
                              {sol.requiere_excepcion && (
                                <span className="text-red-600 flex items-center gap-1 font-bold text-[10px] bg-red-50 px-1.5 py-0.5 rounded border border-red-100" title="Menos de 7 días. Requiere justificación."><ShieldAlert className="w-3 h-3"/> Excepción &lt; 7d</span>
                              )}
                              {alertaCupo && isPending && (
                                <span className="text-amber-700 flex items-center gap-1 font-bold text-[10px] bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200" title={`Cupo del sector excedido. Ya hay ${superpuestos} aprobados.`}><AlertTriangle className="w-3 h-3"/> Alerta Cupo ({superpuestos}/{maxCupo})</span>
                              )}
                              {logAutorizacion?.observacion && (
                                <span className="text-[10px] text-emerald-800 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded max-w-[260px]" title={logAutorizacion.observacion}>
                                  <strong className="font-bold">Obs. Autorización:</strong> {logAutorizacion.observacion}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              sol.estado === 'Solicitado' ? 'bg-amber-100 text-amber-800' :
                              sol.estado === 'Modificado' ? 'bg-purple-100 text-purple-800' :
                              sol.estado === 'Aprobado_Sector' || sol.estado === 'Aprobado_Empleado' ? 'bg-blue-100 text-blue-800' :
                              sol.estado === 'Impreso' || sol.estado === 'Archivado' || sol.estado === 'Liquidado' ? 'bg-emerald-100 text-emerald-800' :
                              'bg-red-100 text-red-800'
                            }`}>
                              {sol.estado.replace('_', ' ')}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-center">
                            {isReadOnly ? (
                              <span className={`flex items-center justify-center gap-1 text-[10px] font-bold ${
                                sol.estado === 'Rechazado' || sol.estado === 'Cancelado' ? 'text-red-500' : 'text-emerald-600'
                              }`}>
                                {sol.estado === 'Rechazado' || sol.estado === 'Cancelado' ? (
                                  <><XCircle className="w-3 h-3" /> Rechazado</>
                                ) : (
                                  <><CheckCircle className="w-3 h-3" /> En RRHH</>
                                )}
                              </span>
                            ) : (
                              <div className="flex items-center justify-center gap-1.5">
                                {sol.estado === 'Solicitado' && (
                                  <button
                                    onClick={() => handleAprobar(sol)}
                                    className="p-1.5 bg-emerald-50 text-emerald-600 hover:bg-emerald-100 hover:text-emerald-700 rounded-lg transition-colors"
                                    title={veranoConsecutivo ? "Revisar restricción de verano y autorizar" : "Aprobar Solicitud"}
                                  >
                                    <CheckCircle className="w-4 h-4" />
                                  </button>
                                )}
                                <button
                                  onClick={() => {
                                    setNuevaInicio(sol.fecha_inicio);
                                    setNuevaFin(sol.fecha_fin);
                                    setModalModificar({ isOpen: true, sol });
                                  }}
                                  className="p-1.5 bg-blue-50 text-blue-600 hover:bg-blue-100 hover:text-blue-700 rounded-lg transition-colors"
                                  title={sol.estado.startsWith('Aprobado') ? "Reabrir y proponer otras fechas" : "Proponer otras fechas"}
                                >
                                  <Edit3 className="w-4 h-4" />
                                </button>
                                <button
                                  onClick={() => handleRechazar(sol)}
                                  className="p-1.5 bg-red-50 text-red-600 hover:bg-red-100 hover:text-red-700 rounded-lg transition-colors"
                                  title={sol.estado.startsWith('Aprobado') ? "Cancelar Solicitud Aprobada" : "Rechazar Solicitud"}
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Modal Autorización Expresa de Jefatura */}
      {modalAutorizar.isOpen && modalAutorizar.sol && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-red-100 bg-red-50 flex justify-between items-center">
              <h3 className="font-bold text-red-800 flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-red-600" /> Autorización Expresa Requerida
              </h3>
              <button 
                onClick={() => setModalAutorizar(prev => ({ ...prev, isOpen: false, sol: null }))}
                className="text-red-400 hover:text-red-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmarAutorizacionExpresa} className="p-5 space-y-4">
              <div className="text-xs text-slate-700">
                <p>Colaborador: <strong className="text-slate-900">{modalAutorizar.sol.apellido_nombre}</strong> ({modalAutorizar.sol.sector})</p>
                <p>Período solicitado: <strong>{formatFecha(modalAutorizar.sol.fecha_inicio)} al {formatFecha(modalAutorizar.sol.fecha_fin)}</strong> ({modalAutorizar.sol.cantidad_dias} días)</p>
              </div>

              <div className="space-y-2">
                {modalAutorizar.veranoConsecutivo && (
                  <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-xs text-red-800 space-y-1">
                    <div className="font-black flex items-center gap-1.5">
                      <Sun className="w-4 h-4 text-orange-600" /> Regla de Alternancia: Verano Consecutivo
                    </div>
                    <p>
                      Este colaborador ya registra vacaciones en el verano anterior
                      {modalAutorizar.registroPrevioVerano && (
                        <> (<strong>{formatFecha(modalAutorizar.registroPrevioVerano.fecha_inicio)} al {formatFecha(modalAutorizar.registroPrevioVerano.fecha_fin)}</strong>)</>
                      )}.
                      Por normativa, no puede volver a tomar verano en el próximo período, salvo <strong>autorización expresa del Jefe de Sector</strong>.
                    </p>
                  </div>
                )}

                {modalAutorizar.menor7Dias && (
                  <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-800">
                    <span className="font-bold block">Excepción de Fraccionamiento (&lt; 7 días):</span>
                    El período solicitado es menor al mínimo legal de 7 días corridos.
                  </div>
                )}

                {modalAutorizar.excedeCupo && (
                  <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-800">
                    <span className="font-bold block">Exceso de Cupo Operativo:</span>
                    Ya hay {modalAutorizar.simultaneos} persona(s) aprobada(s) en esas fechas (Cupo máximo configurado: {modalAutorizar.maxCupo}).
                  </div>
                )}
              </div>

              <label className="flex items-start gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autorizacionExpresa}
                  onChange={(e) => setAutorizacionExpresa(e.target.checked)}
                  className="mt-0.5 w-4 h-4 text-emerald-600 rounded focus:ring-emerald-500"
                  required
                />
                <span className="text-xs font-bold text-slate-800 leading-snug">
                  Autorizo expresamente descartar las limitaciones señaladas para este período vacacional bajo mi responsabilidad como Jefe de Sector.
                </span>
              </label>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5 text-blue-600" /> Observación / Justificación (Obligatoria para RRHH) *
                </label>
                <textarea
                  rows={3}
                  required
                  value={observacionAutorizacion}
                  onChange={(e) => setObservacionAutorizacion(e.target.value)}
                  placeholder="Explique por qué se destraba esta limitación. Esta observación se informará en Capital Humano (RRHH Vacaciones)..."
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
                <button 
                  type="button"
                  onClick={() => setModalAutorizar(prev => ({ ...prev, isOpen: false, sol: null }))}
                  className="px-4 py-2 bg-white border border-slate-200 text-slate-700 font-bold text-xs rounded-lg hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button 
                  type="submit"
                  disabled={!autorizacionExpresa || !observacionAutorizacion.trim()}
                  className="px-4 py-2 bg-emerald-600 text-white font-bold text-xs rounded-lg hover:bg-emerald-700 flex items-center gap-2 shadow-sm disabled:opacity-50"
                >
                  <ShieldCheck className="w-4 h-4" /> Autorizar y Aprobar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Proponer Nuevas Fechas */}
      {modalModificar.isOpen && modalModificar.sol && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 bg-slate-50 flex justify-between items-center">
              <h3 className="font-bold text-slate-800 flex items-center gap-2">
                <Edit3 className="w-4 h-4 text-blue-600" /> Proponer Nuevas Fechas
              </h3>
              <button 
                onClick={() => setModalModificar({ isOpen: false, sol: null })}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <form onSubmit={handleGuardarModificacion} className="p-5 space-y-4">
              <div className="bg-blue-50 border border-blue-100 text-blue-800 p-3 rounded-lg text-xs leading-relaxed">
                {modalModificar.sol.estado.startsWith('Aprobado') ? (
                  <>Va a <strong>reabrir</strong> una solicitud que ya estaba aprobada para <strong>{modalModificar.sol.apellido_nombre}</strong>. El estado pasará a "Modificado" y el colaborador deberá volver a aceptarla.</>
                ) : (
                  <>Vas a proponer nuevas fechas para <strong>{modalModificar.sol.apellido_nombre}</strong>. El estado pasará a "Modificado" y el colaborador deberá aceptarlas desde su panel.</>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Nueva Fecha de Inicio</label>
                <input 
                  type="date" 
                  required
                  value={nuevaInicio}
                  onChange={(e) => setNuevaInicio(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-500" 
                />
              </div>
              
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Nueva Fecha de Fin</label>
                <input 
                  type="date" 
                  required
                  value={nuevaFin}
                  min={nuevaInicio}
                  onChange={(e) => setNuevaFin(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-500" 
                />
              </div>

              <div className="pt-2 flex justify-end gap-2 border-t border-slate-100 mt-4">
                <button 
                  type="button"
                  onClick={() => setModalModificar({ isOpen: false, sol: null })}
                  className="px-4 py-2 bg-white border border-slate-200 text-slate-700 font-bold text-xs rounded-lg hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button 
                  type="submit"
                  className="px-4 py-2 bg-blue-600 text-white font-bold text-xs rounded-lg hover:bg-blue-700 flex items-center gap-2 shadow-sm"
                >
                  <Save className="w-4 h-4" /> Enviar Propuesta
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}