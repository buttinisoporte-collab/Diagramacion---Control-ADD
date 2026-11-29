import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { normalizeName } from '../lib/utils';
import { CalendarCheck, Clock, LogOut, ShieldAlert } from 'lucide-react';

function getLocalDateStr(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function LavaderoAccessGuard({
  pantalla,
  children
}: {
  pantalla: string;
  children: React.ReactNode;
}) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [checking, setChecking] = useState(true);
  const [allowed, setAllowed] = useState(false);
  const [infoTurnos, setInfoTurnos] = useState<string[]>([]);

  useEffect(() => {
    let mounted = true;

    async function validateLavaderoAccess() {
      // 1. Mis Vacaciones siempre habilitada para todo el personal activo
      if (!user || pantalla === 'Mis Vacaciones') {
        if (mounted) {
          setAllowed(true);
          setChecking(false);
        }
        return;
      }

      // 2. Roles directivos / administrativos no sufren restricción de turno operativo de Lavadero
      if (['Administrador', 'Administrativo', 'Jefatura', 'Planific-Mantenimiento'].includes(user.rol)) {
        if (mounted) {
          setAllowed(true);
          setChecking(false);
        }
        return;
      }

      setChecking(true);
      try {
        const userNorm = normalizeName(user.nombre_apellido);
        let esPersonalLavadero = user.rol.toLowerCase() === 'lavadero' || (user.area || '').toLowerCase().includes('lavadero');
        let legajoUsuario = '';

        if (supabase) {
          const { data: mantList } = await supabase
            .from('nomina_mantenimiento')
            .select('id_mecanico, legajo, apellido_nombre, area');

          if (mantList) {
            const matched = mantList.find((m: any) => normalizeName(m.apellido_nombre || '') === userNorm);
            if (matched) {
              legajoUsuario = matched.legajo || '';
              if (String(matched.area || '').toLowerCase().includes('lavadero')) {
                esPersonalLavadero = true;
              }
            }
          }
        }

        // Si NO pertenece al área de Lavadero, no aplica este bloqueo
        if (!esPersonalLavadero) {
          if (mounted) {
            setAllowed(true);
            setChecking(false);
          }
          return;
        }

        // 3. Verificar diagramación de AYER y HOY (para soportar turno Noche 22:00 a 06:00 tras las 00:00)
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

        // Respaldo local si no vino de DB
        if (rows.length === 0) {
          try {
            const localAll = JSON.parse(localStorage.getItem('app_diagramacion_lavadero') || '[]');
            if (Array.isArray(localAll)) {
              rows = localAll.filter((r: any) => r.fecha === yesterdayStr || r.fecha === todayStr);
            }
          } catch {}
        }

        let activoAhora = false;
        const encontrados: string[] = [];

        rows.forEach((row: any) => {
          if (!row.turno || !row.hora_inicio || !row.hora_fin || !Array.isArray(row.personal)) return;

          const estaAsignado = row.personal.some((p: any) => {
            const matchNom = normalizeName(p.apellido_nombre || '') === userNorm;
            const matchLeg = legajoUsuario && p.legajo && String(p.legajo) === String(legajoUsuario);
            return matchNom || matchLeg;
          });

          if (!estaAsignado) return;

          const [sy, sm, sd] = String(row.fecha).split('-').map(Number);
          const [sh, smin] = String(row.hora_inicio).split(':').map(Number);
          const [eh, emin] = String(row.hora_fin).split(':').map(Number);

          const startDt = new Date(sy, sm - 1, sd, sh, smin, 0, 0);
          const endDt = new Date(sy, sm - 1, sd, eh, emin, 59, 999);
          const cruzaMedianoche = Boolean(row.cruza_medianoche) || (eh * 60 + emin) <= (sh * 60 + smin);
          if (cruzaMedianoche) {
            endDt.setDate(endDt.getDate() + 1);
          }

          encontrados.push(
            `${row.grupo} — Turno ${row.turno} (${String(row.hora_inicio).substring(0, 5)} a ${String(row.hora_fin).substring(0, 5)}${cruzaMedianoche ? ' del día sig.' : ''}) [${row.fecha.split('-').reverse().join('/')}]`
          );

          if (now >= startDt && now <= endDt) {
            activoAhora = true;
          }
        });

        if (mounted) {
          setInfoTurnos(encontrados);
          setAllowed(activoAhora);
          setChecking(false);
        }
      } catch (err) {
        console.error('Error validando turno de Lavadero:', err);
        if (mounted) {
          setAllowed(false);
          setChecking(false);
        }
      }
    }

    validateLavaderoAccess();
    return () => {
      mounted = false;
    };
  }, [user, pantalla]);

  if (checking) {
    return (
      <div className="flex-1 flex items-center justify-center bg-slate-50">
        <p className="text-slate-500 font-bold text-sm animate-pulse">Verificando turno diagramado en Lavadero...</p>
      </div>
    );
  }

  if (!allowed) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-slate-50 p-4">
        <div className="bg-white p-6 md:p-8 rounded-xl shadow-lg text-center max-w-md w-full border border-slate-200 space-y-5">
          <div className="w-14 h-14 bg-amber-100 text-amber-600 rounded-full flex items-center justify-center mx-auto">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-800 mb-2">Acceso Fuera de Turno Diagramado</h2>
            <p className="text-slate-600 text-sm leading-relaxed">
              Las pantallas y reportes operativos solo están habilitados durante la fecha y horario exacto de su turno diagramado en <strong>Lavadero</strong>.
            </p>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-left text-xs space-y-1.5">
            <div className="font-bold text-slate-700 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-blue-600" /> Turnos asignados (Ayer / Hoy):
            </div>
            {infoTurnos.length === 0 ? (
              <p className="text-slate-500 italic">No registra diagramación en Lavadero para hoy.</p>
            ) : (
              <ul className="space-y-1 text-slate-600 font-medium">
                {infoTurnos.map((t, i) => (
                  <li key={i}>• {t}</li>
                ))}
              </ul>
            )}
          </div>

          <div className="space-y-2.5 pt-2">
            <button
              onClick={() => navigate('/mis-vacaciones')}
              className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg transition-colors flex items-center justify-center gap-2 text-sm cursor-pointer"
            >
              <CalendarCheck className="w-4 h-4" />
              Ir a Mis Vacaciones (Siempre disponible)
            </button>

            <button
              onClick={logout}
              className="w-full py-2.5 bg-red-50 text-red-600 font-bold rounded-lg border border-red-200 hover:bg-red-100 transition-colors flex items-center justify-center gap-2 text-sm cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Salir del sistema
            </button>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}