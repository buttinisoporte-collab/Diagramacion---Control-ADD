import React, { useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { Lock, User } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export default function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const { data, error: fetchError } = await supabase
        .from('usuarios')
        .select('*')
        .eq('usuario', username.trim())
        .eq('contrasena', password)
        .eq('estado', 'Activo')
        .maybeSingle();

      if (fetchError || !data) {
        setError('Usuario o contraseña incorrectos.');
      } else {
        // Verificar si el rol se encuentra deshabilitado
        if (data.rol !== 'Administrador') {
          let roleStatus = 'Activo';
          const { data: roleRow } = await supabase
            .from('roles_sistema')
            .select('estado')
            .eq('nombre', data.rol)
            .maybeSingle();
          if (roleRow) {
            roleStatus = roleRow.estado;
          } else {
            try {
              const localRoles = JSON.parse(localStorage.getItem('app_roles_sistema') || '[]');
              const foundLocal = localRoles.find((r: any) => r.nombre === data.rol);
              if (foundLocal) roleStatus = foundLocal.estado;
            } catch (e) {}
          }
          if (roleStatus === 'Inactivo') {
            setError(`El rol "${data.rol}" se encuentra deshabilitado. Contacte al Administrador.`);
            setLoading(false);
            return;
          }
        }
        await login(data);
        navigate('/');
      }
    } catch (err: any) {
      setError(err.message || 'Error de conexión');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex-1 flex items-center justify-center bg-slate-900">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-xl p-8 mx-4">
        <div className="text-center mb-8">
          <div className="w-16 h-16 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <Lock className="w-8 h-8 text-blue-600" />
          </div>
          <h1 className="text-2xl font-bold text-slate-800">Iniciar Sesión</h1>
          <p className="text-sm text-slate-500 mt-2">Ingrese sus credenciales para continuar</p>
        </div>

        <form onSubmit={handleLogin} className="space-y-5">
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-600 px-4 py-3 rounded-lg text-sm font-medium">
              {error}
            </div>
          )}

          <div>
            <label className="block text-sm font-bold text-slate-700 mb-1">Usuario</label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <User className="h-5 w-5 text-slate-400" />
              </div>
              <input
                type="text"
                required
                className="w-full pl-10 pr-3 py-2 border border-slate-300 rounded-lg focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                placeholder="Nombre de usuario"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-bold text-slate-700 mb-1">Contraseña</label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <Lock className="h-5 w-5 text-slate-400" />
              </div>
              <input
                type="password"
                required
                className="w-full pl-10 pr-3 py-2 border border-slate-300 rounded-lg focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-blue-600 text-white font-bold py-2.5 rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 flex items-center justify-center shadow-md shadow-blue-600/20"
          >
            {loading ? 'Verificando...' : 'Ingresar'}
          </button>
        </form>
      </div>
    </div>
  );
}
