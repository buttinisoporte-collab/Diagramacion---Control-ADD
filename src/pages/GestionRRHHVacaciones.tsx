import React, { useState, useEffect } from 'react';
import Header from '../components/Header';
import { supabase } from '../lib/supabase';
import { 
  Printer, 
  UploadCloud, 
  CheckCircle2, 
  AlertTriangle, 
  History,
  FileText,
  Archive,
  RefreshCw,
  MessageSquare,
  ShieldCheck,
  X
} from 'lucide-react';

export default function GestionRRHHVacaciones() {
  const [solicitudes, setSolicitudes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [imprimirData, setImprimirData] = useState<any>(null);
  
  const [modalArchivar, setModalArchivar] = useState<{isOpen: boolean, sol: any}>({isOpen: false, sol: null});
  const [archivoEscaneado, setArchivoEscaneado] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [modalLogs, setModalLogs] = useState<{isOpen: boolean, sol: any | null}>({isOpen: false, sol: null});

  useEffect(() => {
    cargarDatos();
  }, []);

  const cargarDatos = async () => {
    setLoading(true);
    if (!supabase) return;

    try {
      const { data, error } = await supabase
        .from('vacaciones_solicitudes')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;
      setSolicitudes(data || []);
    } catch (err) {
      console.error("Error al cargar solicitudes para RRHH", err);
    } finally {
      setLoading(false);
    }
  };

  const formatFecha = (fechaStr: string | null | undefined): string => {
    if (!fechaStr) return '-';
    const parts = fechaStr.split('T')[0].split('-');
    if (parts.length !== 3) return fechaStr;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  };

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

  const obtenerInfoAlternancia = (sol: any): { tieneAlerta: boolean; registroPrevio: any | null } => {
    const tempsActual = getTemporadasVerano(sol.fecha_inicio, sol.fecha_fin);
    if (tempsActual.length === 0 && !sol.es_verano) {
      return { tieneAlerta: false, registroPrevio: null };
    }

    const registroPrevio = solicitudes.find(s => {
      if (s.legajo !== sol.legajo || s.id === sol.id) return false;
      if (!['Aprobado_Sector', 'Aprobado_Empleado', 'Impreso', 'Archivado', 'Liquidado'].includes(s.estado)) return false;
      const tempsPrev = getTemporadasVerano(s.fecha_inicio, s.fecha_fin);
      return tempsActual.some(tAct => tempsPrev.includes(tAct - 1));
    }) || null;

    return { tieneAlerta: Boolean(registroPrevio), registroPrevio };
  };

  const obtenerAutorizacionesJefatura = (sol: any) => {
    const logs: any[] = Array.isArray(sol.logs_aprobacion) ? sol.logs_aprobacion : [];
    const logsConAutorizacion = logs.filter(l =>
      l.autorizo_verano_consecutivo ||
      l.autorizo_menor_7_dias ||
      l.autorizo_exceso_cupo ||
      Boolean(l.observacion) ||
      (typeof l.detalle === 'string' && l.detalle !== 'Sin observaciones' && l.accion?.includes('Autorización'))
    );

    const ultimoLogVerano = [...logs].reverse().find(l => l.autorizo_verano_consecutivo || l.observacion);
    return {
      autorizadoVerano: Boolean(logs.some(l => l.autorizo_verano_consecutivo)),
      observacionPrincipal: ultimoLogVerano?.observacion || ultimoLogVerano?.detalle || null,
      usuarioAutorizo: ultimoLogVerano?.usuario || null,
      fechaAutorizo: ultimoLogVerano?.fecha || null,
      todosLosLogs: logs,
      tieneLogsRelevantes: logsConAutorizacion.length > 0
    };
  };

  const handleImprimir = async (sol: any) => {
    setImprimirData(sol);
    
    setTimeout(() => {
      window.print();
    }, 500);

    if (sol.estado === 'Aprobado_Sector' || sol.estado === 'Aprobado_Empleado') {
      try {
        if (supabase) {
          await supabase.from('vacaciones_solicitudes').update({ estado: 'Impreso' }).eq('id', sol.id);
        }
        cargarDatos();
      } catch (e) {
        console.error("Error actualizando estado a Impreso", e);
      }
    }
  };

  const handleArchivarClick = (sol: any) => {
    setArchivoEscaneado(null);
    setModalArchivar({ isOpen: true, sol });
  };

  const ejecutarArchivar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalArchivar.sol || !archivoEscaneado) return;

    setIsUploading(true);
    try {
      let archivoUrl = 'fisico_archivado_localmente';

      if (supabase) {
        const fileExt = archivoEscaneado.name.split('.').pop();
        const fileName = `vacaciones_${modalArchivar.sol.legajo}_${Date.now()}.${fileExt}`;
        
        const { data: uploadData, error: uploadError } = await supabase.storage
          .from('documentos_rrhh')
          .upload(fileName, archivoEscaneado);
          
        if (uploadError) {
          console.warn('Advertencia de Storage (Asegúrate de crear el bucket "documentos_rrhh"):', uploadError.message);
          archivoUrl = 'Sin_Bucket_Configurado_En_Supabase';
        } else if (uploadData) {
          const { data: publicUrlData } = supabase.storage
            .from('documentos_rrhh')
            .getPublicUrl(fileName);
          archivoUrl = publicUrlData.publicUrl;
        }

        await supabase
          .from('vacaciones_solicitudes')
          .update({ 
            estado: 'Archivado', 
            archivo_adjunto_url: archivoUrl,
            updated_at: new Date().toISOString()
          })
          .eq('id', modalArchivar.sol.id);
      }

      alert('Trámite archivado correctamente con su documento adjunto.');
      setModalArchivar({ isOpen: false, sol: null });
      cargarDatos();
    } catch (e) {
      console.error("Error archivando", e);
      alert('Hubo un error al archivar el trámite.');
    } finally {
      setIsUploading(false);
    }
  };

  const solicitudesRRHH = solicitudes.filter(s => 
    ['Aprobado_Sector', 'Aprobado_Empleado', 'Impreso', 'Archivado'].includes(s.estado)
  );

  return (
    <div className="flex-1 bg-slate-50 flex flex-col h-full overflow-hidden relative">
      <Header title="Capital Humano" subtitle="Gestión de Formularios y Archivo de Vacaciones" />

      {/* VISTA PRINCIPAL (Oculta al imprimir) */}
      <div className="flex-1 overflow-y-auto p-4 md:p-6 lg:p-8 print:hidden">
        <div className="max-w-7xl mx-auto space-y-6">
          
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                <FileText className="w-5 h-5 text-blue-600" /> Emisión de Formularios Oficiales
              </h2>
              <p className="text-xs text-slate-500 mt-1">Imprima las planillas aprobadas para la firma de puño y letra y archívelas en el legajo.</p>
            </div>
            <button onClick={cargarDatos} className="p-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg transition-colors">
              <RefreshCw className={`w-5 h-5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              {loading ? (
                <div className="p-12 text-center text-slate-400 font-bold animate-pulse">Cargando datos...</div>
              ) : solicitudesRRHH.length === 0 ? (
                <div className="p-12 text-center text-slate-400">No hay solicitudes pendientes de gestión en Capital Humano.</div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] font-bold border-b border-slate-100">
                    <tr>
                      <th className="px-4 py-3">Colaborador</th>
                      <th className="px-4 py-3">Período Aprobado</th>
                      <th className="px-4 py-3 text-center">Días</th>
                      <th className="px-4 py-3">Control Alternancia</th>
                      <th className="px-4 py-3">Estado Trámite</th>
                      <th className="px-4 py-3 text-center">Acciones RRHH</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {solicitudesRRHH.map(sol => {
                      const { tieneAlerta: alertaAlternancia, registroPrevio } = obtenerInfoAlternancia(sol);
                      const infoJefe = obtenerAutorizacionesJefatura(sol);
                      const esPeriodoVerano = sol.es_verano || getTemporadasVerano(sol.fecha_inicio, sol.fecha_fin).length > 0;

                      return (
                        <tr key={sol.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3">
                            <span className="font-bold text-slate-800 block">{sol.apellido_nombre}</span>
                            <span className="text-[10px] text-slate-400 font-mono block">Leg: {sol.legajo} | {sol.sector}</span>
                          </td>
                          <td className="px-4 py-3 font-semibold text-slate-700">
                            {formatFecha(sol.fecha_inicio)} al {formatFecha(sol.fecha_fin)}
                          </td>
                          <td className="px-4 py-3 text-center font-black text-slate-800">
                            {sol.cantidad_dias}
                          </td>
                          <td className="px-4 py-3 max-w-xs">
                            <div className="flex flex-col gap-1.5 items-start">
                              {alertaAlternancia ? (
                                <>
                                  {infoJefe.autorizadoVerano || infoJefe.observacionPrincipal ? (
                                    <span className="inline-flex items-center gap-1 text-[10px] bg-amber-50 text-amber-800 font-bold px-2 py-0.5 rounded border border-amber-300">
                                      <ShieldCheck className="w-3 h-3 text-emerald-600" /> Verano Consecutivo — Destrabado por Jefatura
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 text-[10px] bg-red-50 text-red-700 font-bold px-2 py-0.5 rounded border border-red-200" title="Tuvo vacaciones de verano en el período anterior. Regla de alternancia incumplida.">
                                      <AlertTriangle className="w-3 h-3" /> Verano Consecutivo (Sin obs. Jefe)
                                    </span>
                                  )}

                                  {infoJefe.observacionPrincipal && (
                                    <div className="bg-slate-50 border border-slate-200 rounded p-2 text-[10px] text-slate-700 w-full">
                                      <span className="font-bold text-slate-900 block">
                                        Obs. {infoJefe.usuarioAutorizo || 'Jefe de Sector'}:
                                      </span>
                                      <span className="italic">"{infoJefe.observacionPrincipal}"</span>
                                    </div>
                                  )}
                                </>
                              ) : esPeriodoVerano ? (
                                <span className="inline-flex items-center gap-1 text-[10px] bg-emerald-50 text-emerald-700 font-bold px-2 py-0.5 rounded border border-emerald-200">
                                  <CheckCircle2 className="w-3 h-3" /> Alternancia OK
                                </span>
                              ) : (
                                <span className="text-slate-400 text-[10px]">No aplica (Fuera de Temp.)</span>
                              )}

                              {(infoJefe.todosLosLogs.length > 0 || registroPrevio) && (
                                <button
                                  type="button"
                                  onClick={() => setModalLogs({ isOpen: true, sol })}
                                  className="inline-flex items-center gap-1 text-[10px] font-bold text-blue-600 hover:text-blue-800 hover:underline cursor-pointer"
                                >
                                  <MessageSquare className="w-3 h-3" /> Ver historial / observaciones ({infoJefe.todosLosLogs.length})
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              sol.estado === 'Impreso' ? 'bg-amber-100 text-amber-800' :
                              sol.estado === 'Archivado' ? 'bg-emerald-100 text-emerald-800' :
                              'bg-blue-100 text-blue-800'
                            }`}>
                              {sol.estado.replace('_', ' ')}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-center">
                            <div className="flex items-center justify-center gap-2">
                              <button
                                onClick={() => handleImprimir(sol)}
                                className="px-3 py-1.5 bg-blue-50 text-blue-700 hover:bg-blue-600 hover:text-white rounded-lg text-[10px] font-bold transition-colors flex items-center gap-1"
                                title="Imprimir Planilla Oficial"
                              >
                                <Printer className="w-3.5 h-3.5" /> Planilla
                              </button>
                              
                              <button
                                onClick={() => handleArchivarClick(sol)}
                                disabled={sol.estado === 'Archivado'}
                                className={`px-3 py-1.5 rounded-lg text-[10px] font-bold flex items-center gap-1 transition-colors ${
                                  sol.estado === 'Archivado' 
                                    ? 'bg-slate-100 text-slate-400 cursor-not-allowed' 
                                    : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-600 hover:text-white border border-emerald-200'
                                }`}
                                title="Confirmar recepción física firmada"
                              >
                                <Archive className="w-3.5 h-3.5" /> Archivar
                              </button>
                            </div>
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

      {/* MODAL ARCHIVAR CON ADJUNTO */}
      {modalArchivar.isOpen && modalArchivar.sol && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 print:hidden">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 bg-slate-50 flex justify-between items-center">
              <h3 className="font-bold text-slate-800 flex items-center gap-2">
                <Archive className="w-5 h-5 text-emerald-600" /> Archivar Planilla Firmada
              </h3>
              <button onClick={() => setModalArchivar({isOpen: false, sol: null})} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={ejecutarArchivar} className="p-5 space-y-4">
              <div className="bg-emerald-50 border border-emerald-100 p-3 rounded-lg text-xs text-emerald-800">
                Se archivará la solicitud de <strong>{modalArchivar.sol.apellido_nombre}</strong>. Por favor, adjunte el documento físico escaneado (PDF o Imagen) debidamente firmado por ambas partes.
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-2">Documento Escaneado *</label>
                <input 
                  type="file" 
                  accept="application/pdf, image/jpeg, image/png"
                  onChange={(e) => setArchivoEscaneado(e.target.files ? e.target.files[0] : null)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none file:mr-4 file:py-1 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-bold file:bg-emerald-50 file:text-emerald-700 hover:file:bg-emerald-100 cursor-pointer"
                  required
                />
              </div>
              <div className="pt-2 flex justify-end gap-2 border-t border-slate-100 mt-4">
                <button 
                  type="button"
                  onClick={() => setModalArchivar({isOpen: false, sol: null})}
                  className="px-4 py-2 bg-white border border-slate-200 text-slate-700 font-bold text-xs rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button 
                  type="submit"
                  disabled={isUploading || !archivoEscaneado}
                  className="px-4 py-2 bg-emerald-600 text-white font-bold text-xs rounded-lg hover:bg-emerald-700 flex items-center gap-2 disabled:opacity-50 shadow-sm transition-colors cursor-pointer"
                >
                  <UploadCloud className="w-4 h-4" /> {isUploading ? 'Subiendo...' : 'Subir y Archivar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL REVISIÓN DE OBSERVACIONES Y LOGS DE JEFATURA */}
      {modalLogs.isOpen && modalLogs.sol && (() => {
        const { tieneAlerta, registroPrevio } = obtenerInfoAlternancia(modalLogs.sol);
        const infoJefe = obtenerAutorizacionesJefatura(modalLogs.sol);
        return (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 print:hidden">
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-xl overflow-hidden flex flex-col max-h-[85vh]">
              <div className="px-5 py-4 border-b border-slate-100 bg-slate-50 flex justify-between items-center">
                <div>
                  <h3 className="font-bold text-slate-800 flex items-center gap-2">
                    <History className="w-5 h-5 text-blue-600" /> Observaciones de Jefatura y Auditoría
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {modalLogs.sol.apellido_nombre} — Legajo {modalLogs.sol.legajo} ({modalLogs.sol.sector})
                  </p>
                </div>
                <button onClick={() => setModalLogs({ isOpen: false, sol: null })} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 overflow-y-auto space-y-4 text-xs">
                {tieneAlerta && registroPrevio && (
                  <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-amber-900">
                    <span className="font-bold block mb-1">Motivo de Alerta de Alternancia:</span>
                    El colaborador registró vacaciones en el verano anterior del{' '}
                    <strong>{formatFecha(registroPrevio.fecha_inicio)} al {formatFecha(registroPrevio.fecha_fin)}</strong>{' '}
                    (Estado: {registroPrevio.estado.replace('_', ' ')}).
                  </div>
                )}

                {infoJefe.observacionPrincipal && (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3.5 text-emerald-900 space-y-1">
                    <span className="font-black uppercase text-[10px] text-emerald-700 block">
                      Observación de Jefatura para destrabar limitación
                    </span>
                    <p className="text-sm font-semibold italic">"{infoJefe.observacionPrincipal}"</p>
                    {infoJefe.usuarioAutorizo && (
                      <p className="text-[10px] text-emerald-700 pt-1">
                        Autorizado por: <strong>{infoJefe.usuarioAutorizo}</strong>
                        {infoJefe.fechaAutorizo ? ` el ${new Date(infoJefe.fechaAutorizo).toLocaleString('es-AR')}` : ''}
                      </p>
                    )}
                  </div>
                )}

                <div>
                  <h4 className="font-bold text-slate-700 uppercase text-[10px] mb-2">Historial completo de movimientos</h4>
                  {infoJefe.todosLosLogs.length === 0 ? (
                    <p className="text-slate-400 italic">No hay logs registrados para esta solicitud.</p>
                  ) : (
                    <div className="space-y-2">
                      {infoJefe.todosLosLogs.map((log: any, idx: number) => (
                        <div key={idx} className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1">
                          <div className="flex justify-between items-center">
                            <span className="font-bold text-slate-800">{log.accion || 'Acción'}</span>
                            <span className="text-[10px] text-slate-400">
                              {log.fecha ? new Date(log.fecha).toLocaleString('es-AR') : ''}
                            </span>
                          </div>
                          <p className="text-slate-600">{log.observacion || log.detalle}</p>
                          <p className="text-[10px] text-slate-500">Usuario: <strong>{log.usuario || '-'}</strong></p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="px-5 py-3 border-t border-slate-100 bg-slate-50 flex justify-end">
                <button
                  type="button"
                  onClick={() => setModalLogs({ isOpen: false, sol: null })}
                  className="px-4 py-2 bg-slate-800 text-white font-bold text-xs rounded-lg hover:bg-slate-700 cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ZONA DE IMPRESIÓN (Visible solo al imprimir, estilo formal para legajo) */}
      <div id="zona-impresion" className="hidden print:flex absolute left-0 top-0 bg-white text-black w-full h-full z-[99999] m-0 p-0">
        <style>{`
          @media print {
            @page { size: A4 portrait; margin: 12mm; }
            body * { visibility: hidden; }
            #zona-impresion, #zona-impresion * { visibility: visible; }
            #zona-impresion {
              position: absolute;
              left: 0;
              top: 0;
              width: 100vw;
              height: 100vh;
              background-color: white !important;
              padding: 0 !important;
              margin: 0 !important;
            }
          }
        `}</style>

        {imprimirData && (
          <div className="border-2 border-black p-6 sm:p-10 flex flex-col w-full h-full box-border justify-between">
            <div>
              <div className="flex items-start justify-between border-b-2 border-black pb-4 mb-6">
                <div>
                  <h1 className="text-3xl font-black italic tracking-tighter">A. Buttini</h1>
                  <p className="text-[10px] font-bold uppercase tracking-widest mt-1">Empresa e Hijos S.R.L.</p>
                </div>
                <div className="text-right">
                  <h2 className="text-xl font-bold uppercase">Planilla Anual de Vacaciones</h2>
                  <p className="text-sm font-medium mt-1">Cód: I-xxxxx Rev.0</p>
                </div>
              </div>

              <p className="text-sm mb-6 text-justify">
                En cumplimiento con la legislación laboral vigente y el instructivo organizacional de vacaciones, se extiende el presente documento para formalizar el período de descanso anual remunerado.
              </p>

              <div className="border border-black p-5 mb-6 space-y-4">
                <h3 className="font-bold border-b border-black pb-2 uppercase text-sm">1. Datos del Colaborador</h3>
                <div className="grid grid-cols-2 gap-4 text-sm mt-3">
                  <div><span className="font-bold">Nombre y Apellido:</span> {imprimirData.apellido_nombre}</div>
                  <div><span className="font-bold">Legajo N°:</span> {imprimirData.legajo}</div>
                  <div><span className="font-bold">Sector:</span> {imprimirData.sector}</div>
                  <div><span className="font-bold">Fecha de Emisión:</span> {new Date().toLocaleDateString('es-AR')}</div>
                </div>
              </div>

              <div className="border border-black p-5 mb-6 space-y-4">
                <h3 className="font-bold border-b border-black pb-2 uppercase text-sm">2. Detalle del Período Asignado</h3>
                <div className="grid grid-cols-2 gap-4 text-sm mt-3">
                  <div><span className="font-bold">Fecha de Inicio:</span> {formatFecha(imprimirData.fecha_inicio)}</div>
                  <div><span className="font-bold">Fecha de Finalización:</span> {formatFecha(imprimirData.fecha_fin)}</div>
                  <div><span className="font-bold">Días Otorgados:</span> {imprimirData.cantidad_dias} días corridos</div>
                  <div><span className="font-bold">ID Transacción:</span> {imprimirData.id.split('-')[0]}</div>
                </div>
                {(() => {
                  const infoJefe = obtenerAutorizacionesJefatura(imprimirData);
                  if (!infoJefe.observacionPrincipal) return null;
                  return (
                    <div className="border-t border-black pt-3 text-xs">
                      <span className="font-bold">Autorización / Observación de Jefatura ({infoJefe.usuarioAutorizo || 'Responsable'}): </span>
                      <span>{infoJefe.observacionPrincipal}</span>
                    </div>
                  );
                })()}
              </div>

              <div className="text-sm text-justify">
                <p>
                  Por la presente declaro mi conformidad expresa con las fechas de vacaciones arriba detalladas, las cuales han sido coordinadas con la Jefatura de Sector garantizando la continuidad operativa y respetando los lineamientos de alternancia y fraccionamiento definidos por la empresa.
                </p>
              </div>
            </div>

            <div className="mt-auto pb-4">
              <div className="grid grid-cols-2 gap-16 px-8 mb-8">
                <div className="text-center border-t border-black pt-2">
                  <p className="font-bold text-sm">Firma del Colaborador</p>
                  <p className="text-xs mt-1">Aclaración y DNI</p>
                </div>
                <div className="text-center border-t border-black pt-2">
                  <p className="font-bold text-sm">Firma Responsable de Sector</p>
                  <p className="text-xs mt-1">Aprobación Operativa</p>
                </div>
              </div>

              <div className="text-center border-t border-gray-400 pt-4">
                <p className="text-xs text-gray-600">Este documento debe ser archivado de manera física en el legajo del personal por el departamento de Capital Humano tras recolectar las firmas correspondientes.</p>
              </div>
            </div>
          </div>
        )}
      </div>

    </div>
  );
}